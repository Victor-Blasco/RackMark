import { t, tMeasureLabel } from '../i18n';
import { MEASURE_BOUNDS, inMeasureBounds } from '../lib/db';
import { isValidIsoDate, parseDecimal } from '../lib/seed';
import { BASIC_MEASURE_KEYS, MEASURE_FIELDS, type Measure, type NumericMeasureKey } from '../types';
import { inRange, r1, resolveRange, todayIso, type State } from '../ui/shared';
import {
  PERIM,
  PERIM_ALL_KEYS,
  PERIM_GROUPS,
  buildCompChartConfig,
  buildPerimChartConfig,
  getPerimGroups,
  getPerimLabel,
  getPerimOptions,
} from './bodyChartConfigs';

export {
  PERIM,
  PERIM_ALL_KEYS,
  PERIM_GROUPS,
  buildCompChartConfig,
  buildPerimChartConfig,
  getPerimGroups,
  getPerimLabel,
  getPerimOptions,
};

const FIELD_BY_KEY = new Map(MEASURE_FIELDS.map((f) => [f.key, f]));

function buildLastKnownMap(measures: Measure[]): Partial<Record<NumericMeasureKey, number>> {
  const found: Partial<Record<NumericMeasureKey, number>> = {};
  for (let i = measures.length - 1; i >= 0; i--) {
    const m = measures[i];
    for (const { key } of MEASURE_FIELDS) {
      if (found[key] === undefined && typeof m[key] === 'number') {
        found[key] = m[key];
      }
    }
  }
  return found;
}

function buildCompVerdict(comp: Measure[], mode: 'weight' | 'muscle'): string | undefined {
  const mainKey = mode === 'muscle' ? 'muscle' : 'weight';
  const mainLabel = mode === 'muscle' ? t('body.verdictMuscle') : t('body.verdictWeight');
  const mainPts = comp.filter((m) => m[mainKey] != null);
  const bfPts = comp.filter((m) => m.bf != null);
  if (mainPts.length === 0 && bfPts.length === 0) return undefined;
  if (mainPts.length <= 1 && bfPts.length <= 1) {
    const first = mainPts[0]?.[mainKey];
    return first != null ? t('body.verdictSingle', { val: r1(first), metric: mainLabel }) : t('body.verdictSingleSub');
  }
  const parts: string[] = [];
  if (mainPts.length >= 2) {
    const dMain = Math.round(((mainPts[mainPts.length - 1][mainKey] ?? 0) - (mainPts[0][mainKey] ?? 0)) * 10) / 10;
    parts.push(
      dMain === 0
        ? t('body.verdictStable', { metric: mainLabel })
        : t('body.verdictMainDelta', { sign: dMain > 0 ? '+' : '−', val: r1(Math.abs(dMain)), metric: mainLabel }),
    );
  }
  if (bfPts.length >= 2) {
    const dBf = Math.round(((bfPts[bfPts.length - 1].bf ?? 0) - (bfPts[0].bf ?? 0)) * 10) / 10;
    if (dBf !== 0) parts.push(t('body.verdictBfDelta', { sign: dBf > 0 ? '+' : '−', val: r1(Math.abs(dBf)) }));
  }
  return t('body.verdictPeriod', { parts: parts.join(' · ') });
}

/**
 * Calcula los datos base, tabla inversa y formulario derivado para `<BodyView />`.
 *
 * @param state - Estado global de la aplicación.
 * @returns Modelo de vista para composición corporal, perímetros, formulario e historial.
 */
export function buildBodyViewModel(state: State) {
  const ms = state.measures;
  const bounds = resolveRange(state, 'body', 'Todo');
  const hasFilter = Boolean(bounds.from || bounds.to);
  const msInRange = hasFilter ? ms.filter((m) => inRange(m.date, bounds)) : ms;
  const measuresDesc = msInRange.toReversed();
  const today = todayIso();
  const activeDate = state.measureDate ?? today;
  const currentEntry = ms.find((m) => m.date === activeDate);
  const comp = msInRange.filter((m) => m.weight != null || m.bf != null || m.muscle != null);
  const hasCompWeight = comp.some((m) => m.weight != null);
  const hasCompMuscle = comp.some((m) => m.muscle != null);
  const hasCompBf = comp.some((m) => m.bf != null);
  const activeCompMode: 'weight' | 'muscle' = state.bodyMetric === 'muscle' && hasCompMuscle ? 'muscle' : 'weight';
  const compVerdict = buildCompVerdict(comp, activeCompMode);

  const rawPk = PERIM[state.perimeter] ?? PERIM.arms;
  const pk = {
    ...rawPk,
    label: getPerimLabel(state.perimeter in PERIM ? state.perimeter : 'arms'),
  };
  const defaultPerimeter = Object.entries(PERIM).find(([, def]) =>
    msInRange.some((m) => def.keys.some((k) => m[k] != null)),
  )?.[0] ?? 'arms';
  const basicFields = MEASURE_FIELDS.filter((f) => BASIC_MEASURE_KEYS.includes(f.key));
  const hasAnyPerim = ms.some((m) => PERIM_ALL_KEYS.some((k) => m[k] != null));
  const hasAnyPerimChart = ms.some((m) => Object.values(PERIM).some((def) => def.keys.some((k) => m[k] != null)));
  const hasPerimsInCurrent = Boolean(currentEntry && PERIM_ALL_KEYS.some((k) => currentEntry[k] != null));
  const perimOpen = state.measurePerimOpen ?? hasPerimsInCurrent;
  const perimGroups = getPerimGroups().map((g) => ({
    title: g.title,
    fields: g.keys.map((k) => FIELD_BY_KEY.get(k)!),
  }));

  const visibleCols = MEASURE_FIELDS.filter((f) => msInRange.some((m) => m[f.key] != null));
  const tableCols = visibleCols.length ? visibleCols : basicFields;
  const lastKnownByKey = buildLastKnownMap(ms);

  const getFieldInputMeta = (key: NumericMeasureKey): { value: string; placeholder: string; lastLabel?: string } => {
    const draftVal = state.measureDraft?.[key];
    const entryVal = currentEntry?.[key];
    const value = draftVal ?? (entryVal != null ? String(entryVal) : '');
    const lastKnown = lastKnownByKey[key];
    return {
      value,
      placeholder: '—',
      ...(lastKnown != null ? { lastLabel: t('body.lastFieldRef', { val: r1(lastKnown) }) } : {}),
    };
  };

  return {
    ms,
    bounds,
    hasFilter,
    msInRange,
    measuresDesc,
    today,
    activeDate,
    currentEntry,
    compCount: comp.length,
    hasCompWeight,
    hasCompMuscle,
    hasCompBf,
    activeCompMode,
    compVerdict,
    hasAnyPerim,
    hasAnyPerimChart,
    defaultPerimeter,
    pk,
    basicFields,
    perimOpen,
    perimGroups,
    tableCols,
    noteValue: state.measureDraft?.note ?? currentEntry?.note ?? '',
    getFieldInputMeta,
  };
}

/**
 * Extrae y valida un registro `Measure` a partir de un `FormData` preservando campos ocultos previos.
 *
 * @param fd - Datos enviados desde el formulario de medidas corporales.
 * @param existingByDate - Buscador del registro previo por fecha para conservar campos no editados.
 * @returns Fecha validada y objeto `Measure`, o mensaje de error en caso de validación fallida.
 */
export function parseMeasureFormData(
  fd: FormData,
  existingByDate: (date: string) => Measure | undefined,
): { date: string; measure: Measure } | { error: string } {
  const date = String(fd.get('date') ?? '').trim();
  if (!isValidIsoDate(date)) return { error: t('body.errInvalidDate') };
  const existing = existingByDate(date);
  const measure: Measure = { date };
  let metricCount = 0;
  for (const { key, unit } of MEASURE_FIELDS) {
    if (fd.has(key)) {
      const val = parseDecimal(String(fd.get(key) ?? ''));
      if (val != null) {
        if (!inMeasureBounds(key, val)) {
          const [min, max] = MEASURE_BOUNDS[key];
          return { error: t('body.errRange', { label: tMeasureLabel(key), min, max, unit }) };
        }
        measure[key] = val;
        metricCount++;
      }
    } else if (typeof existing?.[key] === 'number' && inMeasureBounds(key, existing[key])) {
      measure[key] = existing[key];
      metricCount++;
    }
  }
  if (!metricCount) return { error: t('body.errNoNumeric') };
  const note = fd.has('note') ? String(fd.get('note') ?? '').trim() : (existing?.note ?? '');
  if (note) measure.note = note;
  return { date, measure };
}
