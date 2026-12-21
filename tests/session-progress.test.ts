import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAll, putMany, wipeAll } from '../src/lib/db';
import { epley, type ExSession } from '../src/lib/analysis';
import { clearSyncMeta, loadSyncMeta } from '../src/lib/syncMeta';
import type { StrengthRow } from '../src/types';
import { makeTestState } from './helpers/makeState';
import { compareExerciseProgress, formatSessionDelta } from '../src/store/sessionProgress';
import { persistCompletedSession } from '../src/store/sessionPersistence';

function stubLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
}

function makePrevSession(date: string, sets: { w: number; r: number }[]): ExSession {
  const top = Math.max(...sets.map((s) => s.w));
  return {
    date,
    sets,
    top,
    repsAtTop: Math.max(...sets.filter((s) => s.w === top).map((s) => s.r)),
    volume: sets.reduce((sum, s) => sum + s.w * s.r, 0),
    e1rm: Math.round(Math.max(...sets.map((s) => epley(s.w, s.r))) * 10) / 10,
  };
}

describe('compareExerciseProgress', () => {
  it('maneja vacío y primera vez (Nuevo)', () => {
    expect(compareExerciseProgress([], [], 'external')).toEqual({
      deltaLabel: '—',
      tone: 'flat',
      isPr: false,
    });
    expect(compareExerciseProgress([{ w: 80, r: 8 }], [], 'external')).toMatchObject({
      deltaLabel: 'Nuevo',
      tone: 'new',
      isPr: false,
    });
  });

  it('desempata por volumen cuando coinciden peso máximo y reps totales', () => {
    const prev = [makePrevSession('2026-11-01', [{ w: 80, r: 8 }, { w: 60, r: 8 }])];
    const cur = [{ w: 80, r: 8 }, { w: 70, r: 8 }];

    expect(compareExerciseProgress(cur, prev, 'external')).toMatchObject({
      deltaLabel: '+80 kg vol.',
      tone: 'up',
      isPr: false,
    });
  });

  it('aplica tolerancia estricta de +0,05 kg para marcar PR', () => {
    const prev = [makePrevSession('2026-11-01', [{ w: 80, r: 1 }])];

    // Nota: 80.05 redondearía bestE1rm a 80.1 y dispararía PR por e1RM; 80.04 mantiene ambos dentro de la tolerancia.
    expect(compareExerciseProgress([{ w: 80.04, r: 1 }], prev, 'external').isPr).toBe(false);
    expect(compareExerciseProgress([{ w: 80.1, r: 1 }], prev, 'external')).toMatchObject({
      deltaLabel: '+0,1 kg',
      tone: 'up',
      isPr: true,
    });
  });

  it('distingue peso corporal, lastrado y asistido en metadatos y PR', () => {
    const bwPrev = [makePrevSession('2026-11-01', [{ w: 0, r: 8 }])];
    const bwCur = compareExerciseProgress([{ w: 0, r: 10 }], bwPrev, 'external');
    expect(bwCur).toEqual({ deltaLabel: '+2 reps', tone: 'up', isPr: true, maxReps: 10 });

    const weightedCur = compareExerciseProgress([{ w: 15, r: 6 }], [], 'weighted');
    expect(weightedCur).toEqual({ deltaLabel: 'Nuevo', tone: 'new', isPr: false, e1rm: 18 });

    const assistedCur = compareExerciseProgress([{ w: 0, r: 8 }], bwPrev, 'assisted');
    expect(assistedCur).toMatchObject({ deltaLabel: '= igual', tone: 'flat', e1rm: 0 });
    expect(assistedCur.maxReps).toBeUndefined();
  });
});

describe('formatSessionDelta', () => {
  it('formatea sets, kg y reps con y sin includePct', () => {
    expect(formatSessionDelta(12, 10, 'sets')).toEqual({ label: '+2 vs ant.', tone: 'up' });
    expect(formatSessionDelta(9, 10, 'sets')).toEqual({ label: '−1 vs ant.', tone: 'down' });

    expect(formatSessionDelta(1100, 1000, 'kg', false)).toEqual({ label: '+10% vs ant.', tone: 'up' });
    expect(formatSessionDelta(1100, 1000, 'kg', true)).toEqual({ label: '+100 kg (+10%)', tone: 'up' });

    expect(formatSessionDelta(50, 40, 'reps', false)).toEqual({ label: '+10 reps vs ant.', tone: 'up' });
    expect(formatSessionDelta(30, 40, 'reps', true)).toEqual({ label: '−10 reps (−25%)', tone: 'down' });
  });

  it('devuelve empate en diferencia 0 y undefined cuando no hay base', () => {
    expect(formatSessionDelta(100, 100, 'kg')).toEqual({ label: '= vs ant.', tone: 'flat' });
    expect(formatSessionDelta(10, undefined, 'sets')).toBeUndefined();
    expect(formatSessionDelta(0, 0, 'kg')).toBeUndefined();
  });
});

describe('persistCompletedSession', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rechaza fecha inválida o sesión sin series completadas sin escribir en IDB', async () => {
    const state = makeTestState();
    const toasts: string[] = [];

    const badDate = await persistCompletedSession(
      state,
      { sessionId: 's1', day: 'Push', date: '2026-99-99', exercises: [] },
      (m) => { toasts.push(m); },
    );
    expect(badDate).toBe(0);
    expect(toasts.at(-1)).toContain('fecha válida');

    const noDone = await persistCompletedSession(
      state,
      {
        sessionId: 's1',
        day: 'Push',
        date: '2026-11-20',
        exercises: [{ name: 'Press', done: false, note: '', sets: [{ w: 80, r: 8, done: false }, { w: 80, r: 0, done: true }] }],
      },
      (m) => { toasts.push(m); },
    );
    expect(noDone).toBe(0);
    expect(toasts.at(-1)).toContain('al menos una serie completada');
    expect(await getAll('strength')).toEqual([]);
  });

  it('replaceExisting reemplaza manual-YYYY-MM-DD de la misma rutina sin borrar otra rutina', async () => {
    const legacyPush: StrengthRow = {
      id: 'manual-2026-11-20-push',
      sessionId: 'manual-2026-11-20',
      ts: 1000,
      date: '2026-11-20',
      ref: 'name:Press viejo',
      sets: [{ w: 70, r: 10 }],
      day: 'Push',
    };
    const sameDayPull: StrengthRow = {
      id: 'manual-2026-11-20-pull',
      sessionId: 'manual-2026-11-20',
      ts: 2000,
      date: '2026-11-20',
      ref: 'name:Dominadas',
      sets: [{ w: 0, r: 10 }],
      day: 'Pull',
    };
    await putMany('strength', [legacyPush, sameDayPull]);
    const state = makeTestState({ strength: [legacyPush, sameDayPull] });

    const saved = await persistCompletedSession(
      state,
      {
        sessionId: 'new-push-session',
        day: 'Push',
        date: '2026-11-20',
        replaceExisting: true,
        exercises: [{ name: 'Press de banca', done: true, note: '', sets: [{ w: 80, r: 8, done: true }] }],
      },
      () => {},
    );

    expect(saved).toBe(1);
    const rows = await getAll<StrengthRow>('strength');
    expect(rows.map((r) => r.id).sort()).toEqual(['manual-2026-11-20-pull', 'new-push-session-press de banca']);
    expect(loadSyncMeta().deleted.strength_2026?.['manual-2026-11-20-push']).toBeGreaterThan(0);
    expect(loadSyncMeta().deleted.strength_2026?.['manual-2026-11-20-pull']).toBeUndefined();
  });

  it('genera IDs válidos para nombres no latinos y añade sufijo -2 en ejercicios duplicados', async () => {
    const state = makeTestState();

    const saved = await persistCompletedSession(
      state,
      {
        sessionId: 'sess-x',
        day: 'Libre',
        date: '2026-11-22',
        exercises: [
          { name: '卧推', done: true, note: '', sets: [{ w: 60, r: 8, done: true }] },
          { name: '卧推', done: true, note: '', sets: [{ w: 65, r: 6, done: true }] },
        ],
      },
      () => {},
    );

    expect(saved).toBe(2);
    const rows = await getAll<StrengthRow>('strength');
    expect(rows).toHaveLength(2);
    expect(rows[0].id).toMatch(/^sess-x-.+/);
    expect(rows[1].id).toBe(`${rows[0].id}-2`);
  });
});
