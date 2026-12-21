import { describe, expect, it } from 'vitest';
import {
  analyze,
  describeStatus,
  epley,
  judge,
  resolveName,
  type ExSession,
  type ExStats,
} from '../src/lib/analysis';
import type { RoutineEx, StrengthRow } from '../src/types';
import { makePplSettings } from './helpers/makeState';

function makeExSession(date: string, w: number, reps: number[], extra: Partial<ExSession> = {}): ExSession {
  const sets = reps.map((r) => ({ w, r }));
  const top = w;
  const repsAtTop = Math.max(...reps);
  const volume = sets.reduce((sum, s) => sum + s.w * s.r, 0);
  const e1rm = Math.round(Math.max(...sets.map((s) => epley(s.w, s.r))) * 10) / 10;
  return { date, sets, top, repsAtTop, volume, e1rm, ...extra };
}

function makeExStats(overrides: Partial<ExStats>): ExStats {
  return {
    name: 'Press de banca',
    day: 'Push',
    sessions: [],
    n: 0,
    maxWeight: 0,
    maxE1rm: 0,
    status: 'Consolidando',
    statusColor: 'amberGold',
    prescription: '',
    ...overrides,
  };
}

describe('analysis: judge', () => {
  const target: RoutineEx = { name: 'Press de banca', sets: 3, reps: 8, repsMax: 12 };

  it('detecta Estancado con carga externa tras 4 sesiones al mismo peso sin subir reps', () => {
    const sessions = [
      makeExSession('2026-10-01', 80, [9, 8, 8]),
      makeExSession('2026-10-08', 80, [9, 8, 8]),
      makeExSession('2026-10-15', 80, [9, 8, 8]),
      makeExSession('2026-10-22', 80, [8, 8, 7]),
    ];

    const verdict = judge(sessions, target);
    expect(verdict.status).toBe('Estancado');
    expect(verdict.statusColor).toBe('coralRed');
    expect(verdict.prescription).toContain('75 kg');
  });

  it('detecta Estancado con peso corporal (top === 0) tras 4 sesiones sin subir reps', () => {
    const bwTarget: RoutineEx = { name: 'Dominadas', sets: 3, reps: 8, repsMax: 12 };
    const sessions = [
      makeExSession('2026-10-01', 0, [9, 8, 7]),
      makeExSession('2026-10-08', 0, [9, 7, 7]),
      makeExSession('2026-10-15', 0, [9, 8, 7]),
      makeExSession('2026-10-22', 0, [8, 8, 6]),
    ];

    const verdict = judge(sessions, bwTarget);
    expect(verdict.status).toBe('Estancado');
    expect(verdict.statusColor).toBe('coralRed');
    expect(verdict.prescription).toContain('peso corporal');
  });

  it('recomienda Ajustar carga (reps bajas) cuando la media queda >3 reps bajo el objetivo', () => {
    const sessions = [makeExSession('2026-10-22', 90, [4, 4, 4])];
    const verdict = judge(sessions, { name: 'Press de banca', sets: 3, reps: 10, repsMax: 12 });

    expect(verdict.status).toBe('Ajustar carga (reps bajas)');
    expect(verdict.statusColor).toBe('coralRed');
    expect(verdict.prescription).toContain('85 kg');
  });

  it('detecta Cambio de carga cuando el peso sale del margen 60%–160%', () => {
    const sessions = [
      makeExSession('2026-10-01', 50, [10, 10, 10]),
      makeExSession('2026-10-08', 100, [8, 8, 8]),
    ];
    const verdict = judge(sessions, target);

    expect(verdict.status).toBe('Cambio de carga');
    expect(verdict.statusColor).toBe('amberGold');
  });

  it('detecta Récord de fuerza estimada con 3+ sesiones comparables y nuevo e1RM', () => {
    const sessions = [
      makeExSession('2026-10-01', 80, [8, 8, 7]),
      makeExSession('2026-10-08', 80, [9, 8, 7]),
      makeExSession('2026-10-15', 80, [10, 8, 8]),
    ];
    const verdict = judge(sessions, target);

    expect(verdict.status).toBe('Récord de fuerza estimada');
    expect(verdict.statusColor).toBe('electricBlue');
  });
});

describe('analysis: describeStatus', () => {
  const target: RoutineEx = { name: 'Press de banca', sets: 3, reps: 8, repsMax: 12 };

  it('explica Récord de fuerza estimada con e1RM en lugar del fallback Consolidando', () => {
    const last = makeExSession('2026-10-15', 80, [10, 8, 8]);
    const stats = makeExStats({
      target,
      last,
      status: 'Récord de fuerza estimada',
      statusColor: 'electricBlue',
    });

    const desc = describeStatus(stats);
    expect(desc).toContain('e1RM');
    expect(desc).toContain(String(last.e1rm));
    expect(desc).not.toContain('aún faltan repeticiones');
  });

  it('explica Estancado, Ajustar carga y Cambio de carga correctamente', () => {
    const stalledLoad = describeStatus(
      makeExStats({ target, last: makeExSession('2026-10-15', 80, [8, 8, 8]), status: 'Estancado' }),
    );
    expect(stalledLoad).toContain('4 sesiones comparables');
    expect(stalledLoad).toContain('80 kg');

    const stalledBw = describeStatus(
      makeExStats({ target, last: makeExSession('2026-10-15', 0, [8, 8, 8]), status: 'Estancado' }),
    );
    expect(stalledBw).toContain('peso corporal');

    const adjust = describeStatus(
      makeExStats({
        target: { name: 'Press de banca', sets: 3, reps: 10 },
        last: makeExSession('2026-10-15', 90, [5, 5, 5]),
        status: 'Ajustar carga (reps bajas)',
      }),
    );
    expect(adjust).toContain('más de 3 reps por debajo');

    const jump = describeStatus(
      makeExStats({ target, last: makeExSession('2026-10-15', 100, [8, 8, 8]), status: 'Cambio de carga' }),
    );
    expect(jump).toContain('60%–160%');
  });

  it('antepone prefijo de Coach IA solo cuando aiStatus difiere del estado local', () => {
    const stats = makeExStats({
      target,
      last: makeExSession('2026-10-15', 80, [9, 8, 8]),
      status: 'Consolidando',
    });

    expect(describeStatus(stats, 'Retención en déficit')).toContain(
      'Estado del Coach IA («Retención en déficit»). Regla local (Consolidando):',
    );
    expect(describeStatus(stats, 'Consolidando')).toMatch(/^Regla aplicada \(Consolidando\): /);
  });
});

describe('analysis: resolveName y analyze', () => {
  it('corta ciclos en aliases y formatea códigos type:9999 no catalogados', () => {
    const settings = makePplSettings({
      aliases: { A: 'B', B: 'A' },
    });

    expect(resolveName('name:A', settings)).toBe('A');
    expect(resolveName('type:9999', settings)).toBe('Samsung #9999');
  });

  it('toma telemetría donante de filas duplicadas del mismo día cuando la primera no la tiene', () => {
    const settings = makePplSettings();
    const rows: StrengthRow[] = [
      {
        id: 'manual-1',
        sessionId: 'sess-1',
        ts: 1000,
        date: '2026-11-10',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }],
      },
      {
        id: 'sam-dup-1',
        sessionId: 'sess-2',
        ts: 2000,
        date: '2026-11-10',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }],
        avgHr: 132,
        durMin: 12,
        kcal: 95,
      },
    ];

    const res = analyze(rows, settings);
    const ex = res.exercises.get('Press de banca');
    expect(ex?.sessions).toHaveLength(1);
    expect(ex?.sessions[0].sets).toHaveLength(2);
    expect(ex?.sessions[0].avgHr).toBe(132);
    expect(ex?.sessions[0].durMin).toBe(12);
    expect(ex?.sessions[0].kcal).toBe(95);
  });
});
