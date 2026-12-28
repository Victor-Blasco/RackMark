import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { resolveAiQuota } from '../src/lib/aiQuota';
import { analyze, isoWeekStart, weeklyVolume } from '../src/lib/analysis';
import {
  AVATAR_CHANGE_EVENT,
  clearCustomAvatar,
  readCustomAvatar,
  saveCustomAvatar,
} from '../src/ui/avatarStorage';
import { parseBackup, sanitizeSettings } from '../src/lib/db';
import { parseEsDate, parseMeasuresCsv } from '../src/lib/measures';
import { importSamsungFiles, parseStepsCsv, parseVitalityCsv } from '../src/lib/samsung';
import { isValidIsoDate } from '../src/lib/seed';
import { stripUndefined } from '../src/lib/sync';
import { fmtDate, short } from '../src/ui/shared';
import { stubLocalStorage } from './helpers/storage';

describe('security hardening', () => {
  it('elimina claves peligrosas de prototipo, undefined anidados y valores no finitos en stripUndefined', () => {
    const raw = JSON.parse('{"ok":1,"__proto__":{"polluted":true},"bad":null}');
    raw.nanVal = Number.NaN;
    raw.undefVal = undefined;
    raw.nested = { x: 'ok', y: undefined };
    raw.arr = [{ k: 1, z: undefined }];
    raw.constructor = { evil: true };
    const clean = stripUndefined(raw) as Record<string, unknown>;
    expect(Object.hasOwn(clean, '__proto__')).toBe(false);
    expect(Object.hasOwn(clean, 'constructor')).toBe(false);
    expect(Object.hasOwn(clean, 'nanVal')).toBe(false);
    expect(Object.hasOwn(clean, 'undefVal')).toBe(false);
    expect(clean.nested).toEqual({ x: 'ok' });
    expect(clean.arr).toEqual([{ k: 1 }]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(clean.ok).toBe(1);
  });

  it('valida backups JSON rechazando esquemas inválidos y sanea registros corruptos', () => {
    expect(() => parseBackup('not json')).toThrow();
    expect(() => parseBackup('null')).toThrow();
    expect(() => parseBackup('{"version":2}')).toThrow();

    const maliciousJson = JSON.stringify({
      version: 1,
      exportedAt: '2026-11-13T10:00:00Z',
      strength: [
        {
          id: 'ok-1',
          sessionId: 's-1',
          ts: 1700000000000,
          date: '2026-11-13',
          ref: 'name:Press',
          sets: [{ w: 80, r: 8 }, { w: 'bad', r: 5 }],
        },
        { id: 123, date: '<img src=x onerror=alert(1)>', sets: [] },
      ],
      cardio: [],
      measures: [
        { date: '2026-11-13', weight: 75.5, bf: 'hack' },
        { date: 'invalid-date', weight: 99 },
      ],
      wellbeing: [{ date: '2026-11-13', steps: 9000, sleepMin: null }],
      settings: {
        profile: { sex: 'Hombre', age: 'abc', height: 178 },
        notes: JSON.parse('{"Press":"codos","__proto__":{"x":1}}'),
      },
    });

    const parsed = parseBackup(maliciousJson);
    expect(parsed.strength).toHaveLength(1);
    expect(parsed.strength[0].sets).toEqual([{ w: 80, r: 8 }]);
    expect(parsed.measures).toEqual([{ date: '2026-11-13', weight: 75.5 }]);
    expect(parsed.wellbeing).toEqual([{ date: '2026-11-13', steps: 9000 }]);
    expect(parsed.settings.profile.age).toBeUndefined();
    expect(parsed.settings.profile.height).toBe(178);
    expect(Object.hasOwn(parsed.settings.notes, '__proto__')).toBe(false);
  });

  it('ignora edad y altura no numéricas en parseMeasuresCsv sin generar NaN', () => {
    const csv = [
      'Fecha,Peso (kg),Sexo,Hombre',
      '13/11/2026,75.2,Edad,no-es-numero',
      '14/11/2026,75.0,Altura,abc',
    ].join('\n');
    const res = parseMeasuresCsv(csv);
    expect(res.profile.sex).toBe('Hombre');
    expect(res.profile.age).toBeUndefined();
    expect(res.profile.height).toBeUndefined();
  });

  it('escapa texto potencialmente malicioso en fmtDate y short', () => {
    expect(fmtDate('<img/onerror=1>')).not.toContain('<');
    expect(short('<svg/onload=1>')).not.toContain('<');
  });

  it('rechaza archivos de importación Samsung excesivamente grandes', async () => {
    const bigData = new Uint8Array(60 * 1024 * 1024);
    const fakeFile = new File([bigData], 'export.zip', { type: 'application/zip' });
    await expect(importSamsungFiles([fakeFile])).rejects.toThrow(/demasiado grande/i);

    const bombPayload = new Uint8Array(105 * 1024 * 1024);
    const zipped = zipSync({ 'com.samsung.shealth.exercise.2026.csv': bombPayload });
    expect(zipped.byteLength).toBeLessThan(1024 * 1024);
    await expect(
      importSamsungFiles([new File([new Uint8Array(zipped)], 'bomb.zip', { type: 'application/zip' })]),
    ).rejects.toThrow(/demasiado grande al descomprimir/i);
  });

  it('descarta fechas fuera de rango e imposibles en parseStepsCsv y parseVitalityCsv', () => {
    const stepsCsv = [
      'com.samsung.shealth.tracker.pedometer_day_summary,1,1',
      'day_time,step_count,time_offset',
      '99999999999999,8000,UTC+0000',
      '2026-02-31,7000,UTC+0000',
      '1763942400,9000,UTC+0000',
    ].join('\n');
    const vitalityCsv = [
      'com.samsung.shealth.vitality_score,1,1',
      'day_time,total_score,shr_value,time_offset',
      '99999999999999,80,52,UTC+0000',
      '2026-13-01,80,52,UTC+0000',
      '2026-11-24,82,50,UTC+0000',
    ].join('\n');
    const steps = parseStepsCsv(stepsCsv);
    const vitality = parseVitalityCsv(vitalityCsv);
    expect([...steps.keys()]).toEqual(['2025-11-24']);
    expect([...vitality.keys()]).toEqual(['2026-11-24']);
  });

  it('rechaza fechas imposibles en isValidIsoDate y parseEsDate', () => {
    expect(isValidIsoDate('')).toBe(false);
    expect(isValidIsoDate('2026-99-99')).toBe(false);
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(parseEsDate('31/02/2026')).toBeNull();
  });

  it('descarta filas sin series válidas o con fechas imposibles en parseBackup', () => {
    const badBackup = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-16T10:00:00Z',
        strength: [
          { id: 'empty-sets', sessionId: 's1', ts: 1, date: '2026-11-16', ref: 'name:Press', sets: [] },
          { id: 'bad-sets', sessionId: 's2', ts: 1, date: '2026-11-16', ref: 'name:Press', sets: [{ w: 'x', r: 8 }] },
          { id: 'bad-date', sessionId: 's3', ts: 1, date: '2026-02-31', ref: 'name:Press', sets: [{ w: 80, r: 8 }] },
        ],
        cardio: [{ id: 'c-bad', ts: 1, date: '2026-99-99', type: 1001, durMin: 20, distKm: 3, avgHr: 140, kcal: 200 }],
        measures: [{ date: '2026-02-30', weight: 75 }],
        wellbeing: [{ date: '2026-13-01', steps: 8000 }],
        settings: {},
      }),
    );
    expect(badBackup.strength).toEqual([]);
    expect(badBackup.cardio).toEqual([]);
    expect(badBackup.measures).toEqual([]);
    expect(badBackup.wellbeing).toEqual([]);
  });

  it('sanea límites de ajustes, IA, hiddenExercises, theme y routineMeta.freq en sanitizeSettings y parseBackup', () => {
    const s = sanitizeSettings({
      profile: { sex: 'x'.repeat(100) },
      phases: Array.from({ length: 120 }, (_, i) => ({ name: `Fase ${i}`, start: '2026-11-16' })),
      ai: {
        date: '2026-11-16',
        summary: 'a'.repeat(21000),
        overview: { overallStatus: 'Ok', highlights: 'bad-not-array', sections: null },
        byExercise: {},
      },
    });
    expect((s.profile.sex ?? '').length).toBeLessThanOrEqual(64);
    expect(s.phases.length).toBeLessThanOrEqual(100);
    expect((s.ai?.summary ?? '').length).toBeLessThanOrEqual(20000);
    expect(s.ai?.overview?.highlights).toEqual([]);
    expect(s.ai?.overview?.sections).toEqual([]);

    const hiddenSanitized = sanitizeSettings({
      hiddenExercises: ['Press de banca', '  press de banca  ', '', 123, ...Array.from({ length: 520 }, (_, i) => `Ex ${i}`)],
    });
    expect(hiddenSanitized.hiddenExercises).toBeDefined();
    expect(hiddenSanitized.hiddenExercises!.length).toBeLessThanOrEqual(500);
    expect(hiddenSanitized.hiddenExercises![0]).toBe('press de banca');
    expect(hiddenSanitized.hiddenExercises!.filter((x) => x === 'press de banca')).toHaveLength(1);

    expect(sanitizeSettings({ theme: 'light' }).theme).toBe('light');
    expect(sanitizeSettings({ theme: 'system' }).theme).toBe('system');
    expect(sanitizeSettings({ theme: 'neon-invalid' }).theme).toBe('system');

    expect(sanitizeSettings({ language: 'es' }).language).toBe('es');
    expect(sanitizeSettings({ language: 'en' }).language).toBe('en');
    expect(sanitizeSettings({ language: 'system' }).language).toBe('system');
    expect(sanitizeSettings({ language: 'fr-invalid' }).language).toBe('system');

    const freqSanitized = sanitizeSettings({
      routineMeta: {
        Push: { color: '#A855F7', freq: 2 },
        Pull: { freq: 0 },
        BadNeg: { freq: -1 },
        BadHigh: { freq: 99 },
        BadStr: { freq: 'bad' },
      },
    });
    expect(freqSanitized.routineMeta?.Push).toEqual({ color: '#A855F7', freq: 2 });
    expect(freqSanitized.routineMeta?.Pull).toEqual({ freq: 0 });
    expect(freqSanitized.routineMeta?.BadNeg).toBeUndefined();
    expect(freqSanitized.routineMeta?.BadHigh).toBeUndefined();
    expect(freqSanitized.routineMeta?.BadStr).toBeUndefined();

    const backupWithFreq = parseBackup(
      JSON.stringify({
        version: 1,
        strength: [],
        cardio: [],
        measures: [],
        settings: {
          routineMeta: { Pull: { freq: 2 }, Bad: { freq: 99 } },
        },
      }),
    );
    expect(backupWithFreq.settings.routineMeta?.Pull?.freq).toBe(2);
    expect(backupWithFreq.settings.routineMeta?.Bad).toBeUndefined();
  });

  it('tolera filas corruptas en isoWeekStart, weeklyVolume y analyze sin lanzar error', () => {
    const s = sanitizeSettings({});
    const corruptedRows = [
      { id: 'r1', sessionId: 's1', ts: 1, date: '', ref: 'name:Press de banca', sets: [{ w: 60, r: 10 }] },
      { id: 'r2', sessionId: 's2', ts: 1, date: '2026-11-16', ref: 'name:Press de banca', sets: [] },
    ];
    expect(() => isoWeekStart('')).not.toThrow();
    expect(() => weeklyVolume(corruptedRows, s)).not.toThrow();
    const a = analyze(corruptedRows, s);
    expect(a.exercises.size).toBe(0);
  });

  it('calcula correctamente el cupo diario de informes IA en UTC y reinicia al cambiar de día', () => {
    const today = new Date('2026-11-25T12:00:00Z');
    const yesterday = new Date('2026-11-24T23:59:00Z');

    expect(resolveAiQuota(undefined, today)).toEqual({
      used: 0,
      limit: 3,
      remaining: 3,
      dayUtc: '2026-11-25',
    });
    expect(resolveAiQuota({ count: 2, updatedAt: today }, today)).toEqual({
      used: 2,
      limit: 3,
      remaining: 1,
      dayUtc: '2026-11-25',
    });
    expect(resolveAiQuota({ count: 3, updatedAt: { toDate: () => today } }, today)).toEqual({
      used: 3,
      limit: 3,
      remaining: 0,
      dayUtc: '2026-11-25',
    });
    expect(resolveAiQuota({ count: 3, updatedAt: yesterday }, today)).toEqual({
      used: 0,
      limit: 3,
      remaining: 3,
      dayUtc: '2026-11-25',
    });
    expect(resolveAiQuota({ count: 99, updatedAt: today.getTime() }, today).used).toBe(3);
    expect(resolveAiQuota({ count: -2, updatedAt: today.getTime() }, today).used).toBe(0);
  });
});

describe('avatarStorage security', () => {
  let store: Map<string, string>;
  let dispatchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = stubLocalStorage();
    dispatchSpy = vi.fn();
    vi.stubGlobal('window', { dispatchEvent: dispatchSpy });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rechaza data:image/svg+xml y javascript: tanto al guardar como al leer', () => {
    const svgUrl = 'data:image/svg+xml;base64,PHN2Zy8+';
    const jsUrl = 'javascript:alert(1)';

    expect(() => saveCustomAvatar('u1', svgUrl)).toThrow(/no compatible/i);
    expect(() => saveCustomAvatar('u1', jsUrl)).toThrow(/no compatible/i);

    store.set('rackmark.avatar.u1', svgUrl);
    expect(readCustomAvatar('u1')).toBeNull();

    store.set('rackmark.avatar.u1', jsUrl);
    expect(readCustomAvatar('u1')).toBeNull();
  });

  it('acepta data URLs base64 de PNG, JPEG y WebP, las lee y las elimina notificando cambios', () => {
    const validUrls = [
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'data:image/webp;base64,UklGRh4AAABXRUJQ',
    ];

    for (const url of validUrls) {
      dispatchSpy.mockClear();
      saveCustomAvatar('u1', url);
      expect(readCustomAvatar('u1')).toBe(url);
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      const evt = dispatchSpy.mock.calls[0][0] as CustomEvent<{ uid: string }>;
      expect(evt.type).toBe(AVATAR_CHANGE_EVENT);
      expect(evt.detail).toEqual({ uid: 'u1' });
    }

    dispatchSpy.mockClear();
    clearCustomAvatar('u1');
    expect(readCustomAvatar('u1')).toBeNull();
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
  });

  it('sanea weightSteps en sanitizeSettings conservando pasos válidos y descartando valores o claves peligrosas', () => {
    const raw = JSON.parse(
      '{"weightSteps":{"Curl martillo":2,"Jalón al pecho":5,"Invalido":3,"Negativo":-1,"Texto":"2","__proto__":{"polluted":true}}}',
    );
    const clean = sanitizeSettings(raw);
    expect(clean.weightSteps).toEqual({
      'curl martillo': 2,
      'jalon al pecho': 5,
    });
    expect(Object.hasOwn(clean.weightSteps ?? {}, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
