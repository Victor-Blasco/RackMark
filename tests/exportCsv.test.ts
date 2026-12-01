import { describe, expect, it } from 'vitest';
import { exportStrengthCsv } from '../src/lib/exportCsv';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import type { StrengthRow } from '../src/types';

describe('exportStrengthCsv', () => {
  it('genera BOM UTF-8, cabecera estándar, orden cronológico, nombres resueltos y escapado seguro', () => {
    const settings = {
      ...structuredClone(DEFAULT_SETTINGS),
      customNames: { c1: 'Curl bíceps, barra Z' },
      aliases: { 'Press plano': 'Press de banca' },
    };
    const rows: StrengthRow[] = [
      {
        id: 'r2',
        sessionId: 's2',
        ts: 2000,
        date: '2026-11-28',
        day: 'Pull',
        ref: 'c1',
        durMin: 12.34,
        avgHr: 128.6,
        note: '=SUM(A1:A2) con "comillas"',
        sets: [
          { w: 30, r: 12, kind: 'S', rir: 2, restSec: 90 },
          { w: 25, r: 10, kind: 'D' },
        ],
      },
      {
        id: 'r1',
        sessionId: 's1',
        ts: 1000,
        date: '2026-11-25',
        day: 'Push',
        ref: 'name:Press plano',
        sets: [{ w: 80, r: 8 }],
      },
    ];

    const csv = exportStrengthCsv(rows, settings);
    expect(csv.startsWith('\uFEFF')).toBe(true);

    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Fecha,Rutina,Ejercicio,Serie,Tipo,Peso (kg),Reps,RIR,Descanso (s),Duración (min),FC media,Nota');
    expect(lines[1]).toBe('2026-11-25,Push,Press de banca,1,S,80,8,,,,,');
    expect(lines[2]).toBe('2026-11-28,Pull,"Curl bíceps, barra Z",1,S,30,12,2,90,12.3,129,"\'=SUM(A1:A2) con ""comillas"""');
    expect(lines[3]).toBe('2026-11-28,Pull,"Curl bíceps, barra Z",2,D,25,10,,,12.3,129,"\'=SUM(A1:A2) con ""comillas"""');
  });

  it('devuelve solo BOM y cabecera si no hay entrenamientos', () => {
    const csv = exportStrengthCsv([], structuredClone(DEFAULT_SETTINGS));
    expect(csv).toBe('\uFEFFFecha,Rutina,Ejercicio,Serie,Tipo,Peso (kg),Reps,RIR,Descanso (s),Duración (min),FC media,Nota');
  });
});
