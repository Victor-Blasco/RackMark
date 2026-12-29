import { describe, expect, it } from 'vitest';
import { analyze } from '../src/lib/analysis';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import {
  buildWearSnapshot,
  serializeWearSnapshot,
  WEAR_SNAPSHOT_MAX_BYTES,
} from '../src/lib/wearSnapshot';
import type { Settings, StrengthRow } from '../src/types';

function makeSettings(): Settings {
  return {
    ...structuredClone(DEFAULT_SETTINGS),
    profile: { daysPerWeek: 4 },
    routines: {
      Push: [
        { name: 'Press horizontal en máquina', sets: 3, reps: 10, restSec: 150 },
        { name: 'Remo con mancuerna', sets: 3, reps: 12, restSec: 90 },
      ],
      Pull: [
        { name: 'Jalones al pecho', sets: 3, reps: 10, restSec: 120 },
      ],
      Pierna: [
        { name: 'Plancha', sets: 3, reps: 45, restSec: 60 },
      ],
    },
    weightSteps: {
      'press horizontal en maquina': 5,
    },
    exerciseTraits: {
      'remo con mancuerna': { unilateral: true },
      plancha: { tracking: 'time' },
    },
    notes: {
      'Press horizontal en máquina': 'Mantener escápulas retraídas.',
    },
  };
}

function makeRows(): StrengthRow[] {
  return [
    {
      id: 's1-press',
      sessionId: 'sess-1',
      ts: Date.parse('2026-12-24T10:00:00Z'),
      date: '2026-12-24',
      day: 'Push',
      ref: 'name:Press horizontal en máquina',
      durMin: 20,
      avgHr: 120,
      maxHr: 145,
      sets: [
        { w: 50, r: 10 },
        { w: 50, r: 10 },
        { w: 50, r: 9 },
      ],
    },
    {
      id: 's2-pull',
      sessionId: 'sess-2',
      ts: Date.parse('2026-12-28T10:00:00Z'),
      date: '2026-12-28',
      day: 'Pull',
      ref: 'name:Jalones al pecho',
      durMin: 40,
      avgHr: 118,
      maxHr: 154,
      sets: [
        { w: 60, r: 10 },
        { w: 60, r: 10 },
      ],
    },
  ];
}

describe('wearSnapshot', () => {
  it('construye resumen semanal, rutina sugerida, historial, traits y paso de peso', () => {
    const settings = makeSettings();
    const rows = makeRows();
    const analysis = analyze(rows, settings);

    // 2026-12-29 es martes (semana lunes 2026-12-28 .. domingo 2027-01-03)
    const snap = buildWearSnapshot({ settings, analysis }, '2026-12-29', 1700000000000);

    expect(snap.schemaVersion).toBe(1);
    expect(snap.suggestedRoutine).toBe('Pierna');
    expect(snap.weeklySummary.targetDays).toBe(4);
    expect(snap.weeklySummary.completedDays).toBe(1);
    expect(snap.weeklySummary.weekDaysMask[0]).toBe(true); // lunes 28 dic
    expect(snap.weeklySummary.weekDaysMask[1]).toBe(false); // martes 29 dic
    expect(snap.weeklySummary.todayWeekday).toBe(1);
    expect(snap.weeklySummary.lastSession?.day).toBe('Pull');

    const push = snap.routines.find((r) => r.name === 'Push');
    expect(push).toBeDefined();
    const press = push!.exercises[0];
    expect(press.weightStep).toBe(5);
    expect(press.unilateral).toBe(false);
    expect(press.tracking).toBe('reps');
    expect(press.restSec).toBe(150);
    expect(press.fixedNote).toBe('Mantener escápulas retraídas.');
    expect(press.lastSets).toHaveLength(3);
    expect(press.history).toHaveLength(1);
    expect(press.history[0].summary).toBe('50×10, 10, 9');

    const row = push!.exercises[1];
    expect(row.unilateral).toBe(true);

    const leg = snap.routines.find((r) => r.name === 'Pierna');
    expect(leg?.exercises[0].tracking).toBe('time');
    expect(snap.catalog.length).toBeGreaterThan(0);
    expect(snap.catalog.length).toBeLessThanOrEqual(150);
  });

  it('produce hash determinista independiente de generatedAt y cambia al mutar contenido', () => {
    const settings = makeSettings();
    const rows = makeRows();
    const analysis = analyze(rows, settings);

    const a = serializeWearSnapshot(buildWearSnapshot({ settings, analysis }, '2026-12-29', 1000));
    const b = serializeWearSnapshot(buildWearSnapshot({ settings, analysis }, '2026-12-29', 9999));
    expect(a.hash).toBe(b.hash);

    const modifiedSettings: Settings = {
      ...settings,
      notes: { ...settings.notes, 'Press horizontal en máquina': 'Pausa de 1 segundo abajo.' },
    };
    const c = serializeWearSnapshot(
      buildWearSnapshot({ settings: modifiedSettings, analysis: analyze(rows, modifiedSettings) }, '2026-12-29', 9999),
    );
    expect(c.hash).not.toBe(a.hash);
  });

  it('respeta el límite seguro de 60 KB incluso con historiales y rutinas enormes', () => {
    const routines: Settings['routines'] = {};
    const notes: Settings['notes'] = {};
    const rows: StrengthRow[] = [];

    for (let r = 0; r < 10; r++) {
      const list = [];
      for (let e = 0; e < 20; e++) {
        const name = `Ejercicio Largo de Prueba ${r}-${e}`;
        list.push({ name, sets: 4, reps: 10, restSec: 120 });
        notes[name] = 'Nota biomecánica detallada para ocupar espacio en el snapshot. '.repeat(3);
        for (let d = 0; d < 12; d++) {
          const day = String((d % 28) + 1).padStart(2, '0');
          rows.push({
            id: `r${r}-e${e}-d${d}`,
            sessionId: `sess-${r}-${d}`,
            ts: Date.parse(`2026-11-${day}T10:00:00Z`) + e * 1000,
            date: `2026-11-${day}`,
            ref: `name:${name}`,
            sets: [
              { w: 60 + d, r: 10, rir: 2 },
              { w: 60 + d, r: 10, rir: 1 },
              { w: 60 + d, r: 9, rir: 0 },
              { w: 50 + d, r: 12, kind: 'D' },
            ],
          });
        }
      }
      routines[`Rutina ${r}`] = list;
    }

    const settings: Settings = { ...structuredClone(DEFAULT_SETTINGS), routines, notes };
    const snap = buildWearSnapshot({ settings, analysis: analyze(rows, settings) }, '2026-12-29', 1700000000000);
    const serialized = serializeWearSnapshot(snap);

    expect(serialized.bytes).toBeLessThanOrEqual(WEAR_SNAPSHOT_MAX_BYTES);
    expect(() => JSON.parse(serialized.json)).not.toThrow();
  });
});
