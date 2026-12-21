import { describe, expect, it } from 'vitest';
import { buildMonthGrid, monthList } from '../src/store/adherenceCalendar';
import { buildAdherenceSessions } from '../src/store/adherenceSessions';
import { makeTestState } from './helpers/makeState';

describe('buildAdherenceSessions', () => {
  it('ordena descendente por fecha, pone fuerza antes de cardio el mismo día y genera filtros Libre/cardio', () => {
    const state = makeTestState({
      cardio: [
        { id: 'c-same-day', ts: 1000, date: '2026-11-20', type: 1002, durMin: 30, distKm: 5, avgHr: 150, kcal: 300 },
        { id: 'c-out', ts: 2000, date: '2026-09-01', type: 1001, durMin: 20, distKm: 2, avgHr: 105, kcal: 90 },
      ],
    });
    state.analysis = {
      ...state.analysis,
      sessions: [
        { id: 's-old', date: '2026-11-18', day: null, exercises: ['Curl'], sets: 3, tonnageKg: 300 },
        { id: 's-same-day', date: '2026-11-20', day: 'Push', exercises: ['Press'], sets: 4, tonnageKg: 2560 },
      ],
    };

    const res = buildAdherenceSessions(
      state,
      { key: 'Custom', label: 'Custom', from: '2026-11-01', to: '2026-11-30' },
      ['Push', 'Pull'],
    );

    expect(res.recentSessions.map((x) => `${x.kind}:${x.id}`)).toEqual([
      'strength:s-same-day',
      'cardio:c-same-day',
      'strength:s-old',
    ]);
    expect(res.sessionFilters.map((f) => f.id)).toEqual(['all', 'Push', 'Pull', 'Libre', 'cardio']);
  });
});

describe('monthList', () => {
  it('acota el rango a un máximo de 120 meses', () => {
    const list = monthList('2010-01', '2026-12');
    expect(list).toHaveLength(120);
    expect(list[0]).toBe('2017-01');
    expect(list[119]).toBe('2026-12');
  });

  it('devuelve un solo mes cuando las fechas están invertidas', () => {
    expect(monthList('2026-12', '2026-01')).toEqual(['2026-12']);
  });
});

describe('buildMonthGrid', () => {
  it('maneja febrero bisiesto 2028-02 correctamente', () => {
    const grid = buildMonthGrid('2028-02', '2028-02-29', { key: 'Todo', label: 'Todo', from: null, to: null }, {});
    const inMonth = grid.filter((d) => d.inMonth);

    expect(inMonth).toHaveLength(29);
    expect(grid).toHaveLength(35);
    expect(grid[0].iso).toBe('2028-01-31');
    expect(grid[1].iso).toBe('2028-02-01');
    expect(grid.find((d) => d.iso === '2028-02-29')?.isToday).toBe(true);
  });

  it('alinea de lunes a domingo un mes que empieza en domingo (2026-11)', () => {
    const grid = buildMonthGrid('2026-11', '2026-11-15', { key: 'Todo', label: 'Todo', from: null, to: null }, {});
    const inMonth = grid.filter((d) => d.inMonth);

    expect(inMonth).toHaveLength(30);
    expect(grid).toHaveLength(42);
    expect(grid[0].iso).toBe('2026-10-26');
    expect(grid[6].iso).toBe('2026-11-01');
    expect(grid[41].iso).toBe('2026-12-06');
  });
});
