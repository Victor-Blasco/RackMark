import { afterEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { buildPayload } from '../src/lib/ai';
import { analyze } from '../src/lib/analysis';
import { sanitizeDataRecord } from '../src/lib/db';
import { MEASURES_CSV_TEMPLATE, parseEsDate, parseMeasuresCsv } from '../src/lib/measures';
import {
  importSamsungFiles,
  importSamsungInWorker,
  parseCustomExerciseCsv,
  parseExerciseCsv,
  parseSleepCsv,
  parseStepsCsv,
  parseVitalityCsv,
} from '../src/lib/samsung';
import { DEFAULT_SETTINGS, todayIso } from '../src/lib/seed';
import { diffSleepMinutes, summarizeWellbeingStats } from '../src/lib/wellbeing';
import type { CardioRow, DailyWellbeing, StrengthRow } from '../src/types';
import { makePplSettings } from './helpers/makeState';

describe('parseo de CSV de medidas y cruce de ejercicios Samsung', () => {
  it('parsea medidas', () => {
    const meCsv = [
      'Fecha,Peso (kg),% Grasa (%),Cintura (cm),Columna 1,Sexo,Hombre',
      '10/11/2026,71.0,15.2,82.0,inicio,Edad,25',
      '2026-11-11,70.4,14.8,81.5,defi,Altura,167',
    ].join('\n');
    expect(parseEsDate('2026-11-11')).toBe('2026-11-11');
    expect(parseEsDate('10/11/2026')).toBe('2026-11-10');
    expect(parseEsDate('2026-02-31')).toBeNull();
    expect(parseMeasuresCsv(MEASURES_CSV_TEMPLATE).measures).toHaveLength(1);
    const r = parseMeasuresCsv(meCsv);
    expect(r.measures.length).toBe(2);
    const last = r.measures[r.measures.length - 1];
    expect(last.date).toBe('2026-11-11');
    expect(last.weight).toBe(70.4);
    expect(last.bf).toBe(14.8);
    expect(last.waist).toBe(81.5);
    expect(r.profile.height).toBe(167);
    expect(r.measures.some((m) => /defi/.test(m.note ?? ''))).toBe(true);
  });

  it('tolera BOM UTF-8 y comas decimales en parseMeasuresCsv', () => {
    const csv = `\uFEFF${[
      'Fecha,Peso (kg),% Grasa (%),Cintura (cm)',
      '10/11/2026,"70,4","14,8%","81,5"',
    ].join('\n')}`;
    const res = parseMeasuresCsv(csv);
    expect(res.measures).toEqual([
      { date: '2026-11-10', weight: 70.4, bf: 14.8, waist: 81.5 },
    ]);
  });

  it('parsea ejercicios y cruza nombres', () => {
    const ceCsv = [
      'com.samsung.shealth.exercise.custom_exercise,1,3',
      'custom_type,custom_id,custom_name',
      '0,m7i86bn9_2u6,Curl de bíceps Martillo',
    ].join('\n');
    const exCsv = [
      'com.samsung.shealth.exercise,7013005,12',
      'com.samsung.health.exercise.datauuid,com.samsung.health.exercise.start_time,com.samsung.health.exercise.time_offset,com.samsung.health.exercise.exercise_type,com.samsung.health.exercise.duration,com.samsung.health.exercise.distance,com.samsung.health.exercise.mean_heart_rate,com.samsung.health.exercise.calorie,routine_datauuid,custom_id,subset_data',
      'ex-jal-1,2026-11-09 17:00:00.000,UTC+0100,10018,600000,0,120,80,r1,,"[{""reps"":8,""weight"":90},{""reps"":8,""weight"":90}]"',
      'ex-mart-1,2026-11-09 17:20:00.000,UTC+0100,0,480000,0,115,60,r1,m7i86bn9_2u6,"[{""reps"":11,""weight"":16},{""reps"":10,""weight"":16},{""reps"":9,""weight"":16}]"',
      'ex-card-1,2026-11-09 18:00:00.000,UTC+0100,1001,1200000,3200,145,210,,,""',
    ].join('\n');

    const names = parseCustomExerciseCsv(ceCsv);
    expect(names.m7i86bn9_2u6).toBe('Curl de bíceps Martillo');
    const { strength, cardio } = parseExerciseCsv(exCsv);
    expect(strength.length).toBeGreaterThan(1);
    expect(cardio.length).toBeGreaterThan(0);
    const s = { ...structuredClone(DEFAULT_SETTINGS), customNames: names };
    const a = analyze(strength, s);
    const jal = a.exercises.get('Jalones al pecho')!;
    expect(jal.last!.date).toBe('2026-11-09');
    expect(jal.last!.top).toBe(90);
    const mart = a.exercises.get('Curl de bíceps Martillo')!;
    expect(mart.last!.sets.map((x) => x.r)).toEqual([11, 10, 9]);
  });
});

describe('sesiones manuales', () => {
  it('integra filas manuales con historial, notas y ejercicios extra por día', () => {
    const s = makePplSettings();
    const rows: StrengthRow[] = [
      {
        id: 'samsung-1',
        sessionId: 'sess-1',
        ts: Date.parse('2026-11-01T12:00:00Z'),
        date: '2026-11-01',
        ref: 'type:10018',
        sets: [{ w: 85, r: 9 }, { w: 85, r: 8 }],
      },
      {
        id: 'manual-2026-11-13-jalones-al-pecho',
        sessionId: 'manual-2026-11-13',
        ts: Date.parse('2026-11-13T12:00:00Z'),
        date: '2026-11-13',
        ref: 'name:Jalones al pecho',
        sets: [{ w: 90, r: 10 }, { w: 90, r: 10 }],
        note: 'RIR 1, buena retracción escapular',
        day: 'Pull',
      },
      {
        id: 'manual-2026-11-13-face-pull',
        sessionId: 'manual-2026-11-13',
        ts: Date.parse('2026-11-13T12:00:00Z'),
        date: '2026-11-13',
        ref: 'name:Face Pull',
        sets: [{ w: 25, r: 15 }, { w: 25, r: 14 }],
        note: 'Pausa 1s atrás',
        day: 'Pull',
      },
    ];

    const a = analyze(rows, s);
    expect(a.unmapped).toEqual([]);

    const jal = a.exercises.get('Jalones al pecho')!;
    expect(jal.n).toBe(2);
    expect(jal.last!.date).toBe('2026-11-13');
    expect(jal.last!.note).toBe('RIR 1, buena retracción escapular');

    const fp = a.exercises.get('Face Pull')!;
    expect(fp.last!.note).toBe('Pausa 1s atrás');
    expect(a.byDay.Pull.some((e) => e.name === 'Face Pull')).toBe(true);

    const lastSess = a.sessions[a.sessions.length - 1];
    expect(lastSess.day).toBe('Pull');
    expect(lastSess.exercises).toContain('Face Pull');
  });
});

describe('parsers Samsung Health individuales, ZIP real y buildPayload', () => {
  it('parseExerciseCsv extrae pulso, duración, kcal y aplica offset negativo con cruce de día', () => {
    const exCsv = [
      'com.samsung.shealth.exercise,7013005,18',
      'com.samsung.health.exercise.datauuid,com.samsung.health.exercise.start_time,com.samsung.health.exercise.time_offset,com.samsung.health.exercise.exercise_type,com.samsung.health.exercise.duration,com.samsung.health.exercise.mean_heart_rate,com.samsung.health.exercise.max_heart_rate,com.samsung.health.exercise.min_heart_rate,com.samsung.health.exercise.calorie,routine_datauuid,custom_id,subset_data',
      'ex-1,2026-11-10 17:00:00.000,UTC+0100,10001,600000,128.4,149.0,102.0,95.6,rout-1,,"[{""reps"":10,""weight"":80},{""reps"":9,""weight"":80}]"',
      'ex-neg,2026-11-10 02:30:00.000,UTC-0500,10011,300000,120,140,95,55,rout-neg,,"[{""reps"":8,""weight"":60}]"',
    ].join('\n');

    const { strength } = parseExerciseCsv(exCsv);
    expect(strength).toHaveLength(2);
    expect(strength[0]).toMatchObject({ date: '2026-11-10', durMin: 10, avgHr: 128, maxHr: 149, minHr: 102, kcal: 96 });
    expect(strength[1]).toMatchObject({ id: 'ex-neg', date: '2026-11-09' });
  });

  it('parseExerciseCsv descarta subset_data corrupto o no-array y vo2_max inválido', () => {
    const exCsv = [
      'com.samsung.shealth.exercise,7013005,12',
      'com.samsung.health.exercise.datauuid,com.samsung.health.exercise.start_time,com.samsung.health.exercise.time_offset,com.samsung.health.exercise.exercise_type,com.samsung.health.exercise.duration,com.samsung.health.exercise.distance,com.samsung.health.exercise.mean_heart_rate,com.samsung.health.exercise.calorie,com.samsung.health.exercise.vo2_max,routine_datauuid,custom_id,subset_data',
      'ex-corrupt,2026-11-11 09:50:00.000,UTC+0100,10001,600000,0,120,80,,r1,,"{not-json}"',
      'ex-bad-1,2026-11-11 10:00:00.000,UTC+0100,10001,600000,0,120,80,,r1,,"{}"',
      'ex-bad-2,2026-11-11 10:15:00.000,UTC+0100,10001,600000,0,120,80,,r1,,"null"',
      'ex-card-vo2,2026-11-11 11:00:00.000,UTC+0100,1001,1200000,3000,145,200,-1,,,""',
    ].join('\n');
    const parsedEx = parseExerciseCsv(exCsv);
    expect(parsedEx.strength).toHaveLength(0);
    expect(parsedEx.cardio).toHaveLength(1);
    expect(parsedEx.cardio[0].vo2).toBeUndefined();
  });

  it('parseSleepCsv conserva el sueño principal, aplica UTC-0500, descarta >1440 min y usa fallback endTs - startTs', () => {
    const sleepCsv = [
      'com.samsung.shealth.sleep,7013005,12',
      'com.samsung.health.sleep.start_time,com.samsung.health.sleep.end_time,com.samsung.health.sleep.time_offset,sleep_duration,sleep_score,efficiency,total_rem_duration,factor_01,physical_recovery,mental_recovery',
      '2026-11-10 15:00:00.000,2026-11-10 15:30:00.000,UTC+0100,30,40,80,5,0,50,50',
      '2026-11-10 00:30:00.000,2026-11-10 08:30:00.000,UTC+0100,462,90,95,104,38,93,93',
      '2026-11-10 00:00:00.000,2026-11-11 02:00:00.000,UTC+0100,1500,70,80,10,10,60,60',
      '2026-11-12 03:30:00.000,2026-11-12 10:30:00.000,UTC-0500,,82,91,80,45,88,84',
      '2026-11-14 02:00:00.000,2026-11-14 03:30:00.000,UTC-0500,90,50,75,15,10,60,55',
    ].join('\n');
    const sleepMap = parseSleepCsv(sleepCsv);
    expect(sleepMap.get('2026-11-10')).toMatchObject({
      date: '2026-11-10',
      sleepMin: 462,
      bedTime: '01:30',
      wakeTime: '09:30',
      sleepScore: 90,
      sleepEff: 95,
      remMin: 104,
      deepMin: 38,
      physRec: 93,
      mentalRec: 93,
    });
    expect(sleepMap.has('2026-11-12') && sleepMap.get('2026-11-12')!.sleepMin).toBe(420);
    expect(sleepMap.get('2026-11-12')).toMatchObject({ bedTime: '22:30', wakeTime: '05:30' });
    expect(sleepMap.has('2026-11-11')).toBe(false);
    expect(sleepMap.get('2026-11-13')).toMatchObject({ bedTime: '21:00', wakeTime: '22:30', sleepMin: 90 });
  });

  it('parseStepsCsv deduplica por día conservando el máximo', () => {
    const stepsCsv = [
      'com.samsung.shealth.tracker.pedometer_day_summary,7013005,8',
      'day_time,step_count,distance,active_time,calorie',
      '2026-11-10 00:00:00.000,4800,3723.0,2952000,211.1',
      '2026-11-10 00:00:00.000,9117,7338.0,5315914,388.6',
    ].join('\n');
    const stepsMap = parseStepsCsv(stepsCsv);
    expect(stepsMap.get('2026-11-10')).toMatchObject({
      date: '2026-11-10',
      steps: 9117,
      stepKm: 7.3,
      activeMin: 89,
      stepKcal: 389,
    });
  });

  it('parseVitalityCsv parsea fechas string y epoch ms', () => {
    const vitCsv = [
      'com.samsung.shealth.vitality_score,7013005,4',
      'day_time,total_score,shr_value,shrv_value',
      '2026-11-10 00:00:00.000,87.3,55.0,100.0',
    ].join('\n');
    expect(parseVitalityCsv(vitCsv).get('2026-11-10')).toMatchObject({
      date: '2026-11-10',
      energyScore: 87,
      rhr: 55,
      hrv: 100,
    });

    const epochMs = String(Date.parse('2026-11-11T00:00:00Z'));
    const vitEpochCsv = [
      'com.samsung.shealth.vitality_score,7013005,4',
      'day_time,total_score,shr_value,shrv_value',
      `${epochMs},82.4,54,78`,
    ].join('\n');
    expect(parseVitalityCsv(vitEpochCsv).get('2026-11-11')).toMatchObject({
      energyScore: 82,
      rhr: 54,
      hrv: 78,
    });
  });

  it('importSamsungFiles conserva máximos al fusionar fuentes de pasos', async () => {
    const epochMs = String(Date.parse('2026-11-11T00:00:00Z'));
    const f1 = {
      name: 'com.samsung.shealth.tracker.pedometer_day_summary.1.csv',
      size: 200,
      text: async () => [
        'com.samsung.shealth.tracker.pedometer_day_summary,7013005,5',
        'day_time,step_count,distance,active_time,calorie',
        `${epochMs},11500,8200,3600000,410`,
      ].join('\n'),
    } as File;
    const f2 = {
      name: 'com.samsung.shealth.step_daily_trend.2.csv',
      size: 200,
      text: async () => [
        'com.samsung.shealth.step_daily_trend,7013005,4',
        'day_time,count,distance,calorie',
        '2026-11-11 00:00:00.000,4200,3100,150',
      ].join('\n'),
    } as File;
    const merged = await importSamsungFiles([f1, f2]);
    expect(merged.wellbeing).toHaveLength(1);
    expect(merged.wellbeing[0]).toMatchObject({ date: '2026-11-11', steps: 11500, stepKm: 8.2, stepKcal: 410 });
  });

  it('importSamsungFiles descomprime un ZIP real con carpetas anidadas y los 5 CSV combinados', async () => {
    const zipBytes = zipSync({
      'samsunghealth/nested/com.samsung.shealth.exercise.custom_exercise.1.csv': strToU8(
        [
          'com.samsung.shealth.exercise.custom_exercise,1,3',
          'custom_type,custom_id,custom_name',
          '0,cid_1,Press inclinado máquina',
        ].join('\n'),
      ),
      'samsunghealth/nested/com.samsung.shealth.exercise.1.csv': strToU8(
        [
          'com.samsung.shealth.exercise,7013005,12',
          'com.samsung.health.exercise.datauuid,com.samsung.health.exercise.start_time,com.samsung.health.exercise.time_offset,com.samsung.health.exercise.exercise_type,com.samsung.health.exercise.duration,com.samsung.health.exercise.distance,com.samsung.health.exercise.mean_heart_rate,com.samsung.health.exercise.calorie,routine_datauuid,custom_id,subset_data',
          'ex-z1,2026-11-15 18:00:00.000,UTC+0100,0,600000,0,122,90,rz1,cid_1,"[{""reps"":10,""weight"":70}]"',
          'ex-zc1,2026-11-15 18:30:00.000,UTC+0100,1001,1200000,3500,148,220,,,""',
        ].join('\n'),
      ),
      'samsunghealth/wellbeing/com.samsung.shealth.sleep.1.csv': strToU8(
        [
          'com.samsung.shealth.sleep,7013005,12',
          'com.samsung.health.sleep.start_time,com.samsung.health.sleep.end_time,com.samsung.health.sleep.time_offset,sleep_duration,sleep_score',
          '2026-11-15 00:00:00.000,2026-11-15 07:30:00.000,UTC+0100,450,86',
        ].join('\n'),
      ),
      'samsunghealth/wellbeing/com.samsung.shealth.tracker.pedometer_day_summary.1.csv': strToU8(
        [
          'com.samsung.shealth.tracker.pedometer_day_summary,7013005,5',
          'day_time,step_count,distance,active_time,calorie',
          '2026-11-15 00:00:00.000,10400,7900,4200000,390',
        ].join('\n'),
      ),
      'samsunghealth/wellbeing/com.samsung.shealth.vitality_score.1.csv': strToU8(
        [
          'com.samsung.shealth.vitality_score,7013005,4',
          'day_time,total_score,shr_value,shrv_value',
          '2026-11-15 00:00:00.000,88,52,79',
        ].join('\n'),
      ),
      'samsunghealth/ignored/notes.txt': strToU8('ignorar'),
    });

    const zipFile = new File([new Uint8Array(zipBytes)], 'samsung-export.zip', { type: 'application/zip' });
    const imported = await importSamsungFiles([zipFile]);
    expect(imported.customNames).toEqual({ cid_1: 'Press inclinado máquina' });
    expect(imported.strength).toHaveLength(1);
    expect(imported.strength[0]).toMatchObject({ id: 'ex-z1', ref: 'cid_1', date: '2026-11-15' });
    expect(imported.cardio).toHaveLength(1);
    expect(imported.cardio[0]).toMatchObject({ id: 'ex-zc1', type: 1001, distKm: 3.5 });
    expect(imported.wellbeing).toEqual([
      {
        date: '2026-11-15',
        sleepMin: 450,
        bedTime: '01:00',
        wakeTime: '08:30',
        sleepScore: 86,
        steps: 10400,
        stepKm: 7.9,
        activeMin: 70,
        stepKcal: 390,
        energyScore: 88,
        rhr: 52,
        hrv: 79,
      },
    ]);
  });

  it('buildPayload integra FC media de fuerza, resumen cardio y recuperación de 7 días', () => {
    const s = structuredClone(DEFAULT_SETTINGS);
    const today = todayIso();
    const rows: StrengthRow[] = [{
      id: 'ex-1', sessionId: 'rout-1', ts: Date.now(), date: today,
      ref: 'name:Jalones al pecho', sets: [{ w: 80, r: 10 }], avgHr: 128, maxHr: 149, durMin: 10, kcal: 96, day: 'Pull',
    }];
    const cardio: CardioRow[] = [{ id: 'c-1', ts: Date.now(), date: today, type: 1001, durMin: 25, distKm: 4.2, avgHr: 145, kcal: 240, vo2: 48 }];
    const wellbeing: DailyWellbeing[] = [{ date: today, sleepMin: 462, steps: 9117, rhr: 55, hrv: 100 }];
    const a = analyze(rows, s);
    const payload = buildPayload(a, [], s, cardio, wellbeing);

    expect((payload.ejercicios as Record<string, { fc_media_historica?: number }>)['Jalones al pecho'].fc_media_historica).toBe(128);
    expect(payload).not.toHaveProperty('sesiones_fuerza_recientes');
    expect(payload.cardio_reciente.resumen_8_sem).toMatchObject({ sesiones: 1, km_totales: 4.2, vo2_max_reciente: 48 });
    expect(payload.recuperacion_y_actividad.ultimos_7_dias).toMatchObject({ pasos_media: 9117, fc_reposo_media: 55, hrv_media_ms: 100 });
  });

  it('calcula duración nocturna, medias/regularidad de horarios y sanea bedTime/wakeTime', () => {
    expect(diffSleepMinutes('23:30', '07:15')).toBe(465);
    expect(diffSleepMinutes('00:30', '07:30')).toBe(420);
    expect(diffSleepMinutes('bad', '07:30')).toBeUndefined();

    const stats = summarizeWellbeingStats([
      { date: '2026-11-28', sleepMin: 480, bedTime: '23:30', wakeTime: '07:30', steps: 9500, hrv: 64 },
      { date: '2026-11-29', sleepMin: 420, bedTime: '00:30', wakeTime: '07:30', steps: 7500, rhr: 52 },
    ]);
    expect(stats.avgSleepHours).toBe(7.5);
    expect(stats.nightsAtLeast7h).toBe(2);
    expect(stats.avgBedTime).toBe('00:00');
    expect(stats.avgWakeTime).toBe('07:30');
    expect(stats.bedRegularityMin).toBe(30);
    expect(stats.avgSteps).toBe(8500);
    expect(stats.daysAtLeast8k).toBe(1);
    expect(stats.avgHrv).toBe(64);
    expect(stats.avgRhr).toBe(52);

    const clean = sanitizeDataRecord('wellbeing', {
      date: '2026-11-28',
      sleepMin: 450,
      bedTime: '23:45',
      wakeTime: '99:99',
      steps: 8200,
    }) as DailyWellbeing;
    expect(clean.bedTime).toBe('23:45');
    expect(clean.wakeTime).toBeUndefined();
  });
});

describe('importSamsungInWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const sampleCsvFile = () =>
    new File(
      [
        [
          'com.samsung.shealth.vitality_score,7013005,4',
          'day_time,total_score,shr_value,shrv_value',
          '2026-11-15 00:00:00.000,85,54,70',
        ].join('\n'),
      ],
      'com.samsung.shealth.vitality_score.1.csv',
      { type: 'text/csv' },
    );

  it('resuelve con el resultado del Worker cuando responde ok: true', async () => {
    const terminated = vi.fn();
    const expected = { strength: [], cardio: [], customNames: { a: 'Test' }, wellbeing: [] };
    class FakeWorker {
      onmessage: ((ev: { data: { ok: true; res: typeof expected } }) => void) | null = null;
      onerror: ((ev: { message?: string }) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage() {
        this.onmessage?.({ data: { ok: true, res: expected } });
      }
      terminate() {
        terminated();
      }
    }
    vi.stubGlobal('Worker', FakeWorker);

    await expect(importSamsungInWorker([sampleCsvFile()])).resolves.toEqual(expected);
    expect(terminated).toHaveBeenCalledTimes(1);
  });

  it('rechaza cuando el Worker responde ok: false', async () => {
    const terminated = vi.fn();
    class FakeWorker {
      onmessage: ((ev: { data: { ok: false; error: string } }) => void) | null = null;
      onerror: ((ev: { message?: string }) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage() {
        this.onmessage?.({ data: { ok: false, error: 'ZIP corrupto' } });
      }
      terminate() {
        terminated();
      }
    }
    vi.stubGlobal('Worker', FakeWorker);

    await expect(importSamsungInWorker([sampleCsvFile()])).rejects.toThrow('ZIP corrupto');
    expect(terminated).toHaveBeenCalledTimes(1);
  });

  it('rechaza y termina el Worker ante onerror', async () => {
    const terminated = vi.fn();
    class FakeWorker {
      onmessage: ((ev: unknown) => void) | null = null;
      onerror: ((ev: { message?: string }) => void) | null = null;
      onmessageerror: (() => void) | null = null;
      postMessage() {
        this.onerror?.({ message: 'Fallo en worker' });
      }
      terminate() {
        terminated();
      }
    }
    vi.stubGlobal('Worker', FakeWorker);

    await expect(importSamsungInWorker([sampleCsvFile()])).rejects.toThrow('Fallo en worker');
    expect(terminated).toHaveBeenCalledTimes(1);
  });

  it('hace fallback a importSamsungFiles cuando Worker no existe o falla al construirse', async () => {
    vi.stubGlobal('Worker', undefined);
    const resUndefined = await importSamsungInWorker([sampleCsvFile()]);
    expect(resUndefined.wellbeing).toEqual([{ date: '2026-11-15', energyScore: 85, rhr: 54, hrv: 70 }]);

    class ThrowingWorker {
      constructor() {
        throw new Error('CSP blocked');
      }
    }
    vi.stubGlobal('Worker', ThrowingWorker);
    const resThrown = await importSamsungInWorker([sampleCsvFile()]);
    expect(resThrown.wellbeing).toEqual([{ date: '2026-11-15', energyScore: 85, rhr: 54, hrv: 70 }]);
  });
});
