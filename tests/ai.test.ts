import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { MockAIError, mockGenerateContent, mockGetGenerativeModel, mockGetAI } = vi.hoisted(() => {
  class MockAIError extends Error {
    code: string;
    constructor(code: string, message = code) {
      super(message);
      this.code = code;
      this.name = 'AIError';
    }
  }
  const mockGenerateContent = vi.fn();
  const mockGetGenerativeModel = vi.fn((_ai: unknown, _cfg: unknown) => ({ generateContent: mockGenerateContent }));
  const mockGetAI = vi.fn(() => ({}));
  return { MockAIError, mockGenerateContent, mockGetGenerativeModel, mockGetAI };
});

vi.mock('firebase/ai', () => ({
  AIError: MockAIError,
  GoogleAIBackend: class GoogleAIBackend {},
  ThinkingLevel: { LOW: 'LOW' },
  Schema: {
    object: (cfg: unknown) => cfg,
    string: (cfg: unknown) => cfg,
    array: (cfg: unknown) => cfg,
    enumString: (cfg: unknown) => cfg,
  },
  getAI: () => mockGetAI(),
  getGenerativeModel: (ai: unknown, cfg: unknown) => mockGetGenerativeModel(ai, cfg),
}));

vi.mock('../src/lib/firebase', () => ({
  app: {},
  ensureAppCheck: vi.fn(),
}));

import { AI_MODEL_TIMEOUT_MS, generateAnalysisFromPayload } from '../src/lib/ai';

function validPayloadJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    summary: 'Fuerza en ascenso y recuperación estable.',
    overview: {
      overallStatus: 'Progresando en rango',
      highlights: ['PR en banca', 'Cintura estable', 'Dormir 7,5 h'],
      sections: [
        { title: 'Composición', verdict: 'good', text: 'Tendencia estable.' },
      ],
    },
    byExercise: [
      { name: 'Press de banca', status: 'Subiendo', prescription: 'Mantén 80 kg.' },
    ],
    ...overrides,
  });
}

describe('generateAnalysisFromPayload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('limpia fences ```json, normaliza verdict desconocido y filtra entradas vacías', async () => {
    const fenced = `\`\`\`json\n${validPayloadJson({
      overview: {
        overallStatus: '  En curso  ',
        highlights: ['PR en banca', '   ', '', 'Sueño sólido'],
        sections: [
          { title: 'A', verdict: 'good', text: 'Avance claro.' },
          { title: 'B', verdict: 'unexpected-value', text: 'Sin tendencia.' },
          { title: 'C', verdict: 'warning', text: '' },
          null,
        ],
      },
      byExercise: [
        { name: 'Press de banca', status: 'PR', prescription: 'Sube a 82,5 kg.', biomech: '  ' },
        { name: '', status: 'PR', prescription: 'Sin nombre.' },
        { name: 'Remo', status: '  ', prescription: 'Sin estado.' },
        { name: 'Sentadilla', status: 'Bien', prescription: '   ' },
        { name: 'Peso muerto', status: 'Ok', prescription: '120×5', biomech: ' Cadera neutra ' },
      ],
    })}\n\`\`\``;

    mockGenerateContent.mockResolvedValueOnce({ response: { text: () => fenced } });

    const res = await generateAnalysisFromPayload({ fase: 'Mantenimiento' }, 'technical');

    expect(res.tone).toBe('technical');
    expect(res.summary).toBe('Fuerza en ascenso y recuperación estable.');
    expect(res.overview?.overallStatus).toBe('En curso');
    expect(res.overview?.highlights).toEqual(['PR en banca', 'Sueño sólido']);
    expect(res.overview?.sections).toEqual([
      { title: 'A', verdict: 'good', text: 'Avance claro.' },
      { title: 'B', verdict: 'neutral', text: 'Sin tendencia.' },
    ]);
    expect(res.byExercise).toEqual({
      'Press de banca': { status: 'PR', prescription: 'Sube a 82,5 kg.' },
      'Peso muerto': { status: 'Ok', prescription: '120×5', biomech: 'Cadera neutra' },
    });
    expect(mockGetGenerativeModel).toHaveBeenCalledTimes(1);
  });

  it('hace fallback al siguiente modelo ante JSON inválido o error transitorio', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({ response: { text: () => 'no es json válido' } })
      .mockRejectedValueOnce(new MockAIError('fetch-error', '503 temporal'))
      .mockResolvedValueOnce({ response: { text: () => validPayloadJson() } });

    const res = await generateAnalysisFromPayload({ fase: 'Volumen' }, 'simple');

    expect(res.tone).toBe('simple');
    expect(res.summary).toBe('Fuerza en ascenso y recuperación estable.');
    expect(mockGetGenerativeModel).toHaveBeenCalledTimes(3);
  });

  it('corta inmediatamente cuando el error es api-not-enabled sin probar más modelos', async () => {
    mockGenerateContent.mockRejectedValueOnce(new MockAIError('api-not-enabled', 'API desactivada'));

    await expect(generateAnalysisFromPayload({}, 'technical')).rejects.toThrow(
      'El servicio de Coach IA no está disponible en este momento. Inténtalo más tarde.',
    );
    expect(mockGetGenerativeModel).toHaveBeenCalledTimes(1);
  });

  it('falla tras agotar todos los modelos configurados', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Fallo de red'));

    await expect(generateAnalysisFromPayload({}, 'technical')).rejects.toThrow(
      'No se pudo generar el análisis en este momento. Comprueba tu conexión e inténtalo de nuevo.',
    );
    expect(mockGetGenerativeModel).toHaveBeenCalledTimes(6);
  });

  it('aborta por timeout con AI_MODEL_TIMEOUT_MS y pasa al siguiente modelo', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];

    mockGenerateContent
      .mockImplementationOnce((_prompt: string, opts: { signal: AbortSignal }) => {
        signals.push(opts.signal);
        return new Promise(() => {});
      })
      .mockResolvedValueOnce({ response: { text: () => validPayloadJson() } });

    const promise = generateAnalysisFromPayload({ fase: 'Definición' }, 'technical');
    await vi.advanceTimersByTimeAsync(AI_MODEL_TIMEOUT_MS);

    const res = await promise;
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(true);
    expect(mockGetGenerativeModel).toHaveBeenCalledTimes(2);
    expect(res.summary).toBe('Fuerza en ascenso y recuperación estable.');
  });
});
