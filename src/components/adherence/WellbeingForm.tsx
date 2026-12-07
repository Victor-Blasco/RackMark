import { useEffect, useState } from 'preact/hooks';
import { parseDecimal } from '../../lib/seed';
import { diffSleepMinutes, HHMM_RE } from '../../lib/wellbeing';
import type { DailyWellbeing } from '../../types';
import { todayIso } from '../../ui/shared';
import { Icon } from '../common/Icon';

interface WellbeingFormProps {
  /** Fecha inicial opcional al abrir desde un día concreto del calendario. */
  initialDate?: string;
  /** Registros diarios existentes para precargar el formulario al cambiar de fecha. */
  wellbeing: DailyWellbeing[];
  /** Guarda o fusiona el registro diario de sueño y pasos. */
  onSave: (entry: DailyWellbeing) => Promise<boolean>;
  /** Elimina el registro de la fecha seleccionada previa confirmación. */
  onDelete: (date: string) => Promise<boolean>;
  /** Cierra el modal sin guardar cambios. */
  onCancel: () => void;
}

const INP_CLS = 'inp min-h-[44px] text-base sm:text-sm';

/**
 * Formulario modal para registrar sueño, horarios, pasos y biometría opcional.
 */
export function WellbeingForm({ initialDate, wellbeing, onSave, onDelete, onCancel }: WellbeingFormProps) {
  const [date, setDate] = useState(() => initialDate || todayIso());
  const existing = wellbeing.find((w) => w.date === date);
  const [bedTime, setBedTime] = useState(() => existing?.bedTime ?? '');
  const [wakeTime, setWakeTime] = useState(() => existing?.wakeTime ?? '');
  const [hoursRaw, setHoursRaw] = useState(() =>
    existing?.sleepMin != null ? String(Math.round((existing.sleepMin / 60) * 10) / 10) : '',
  );
  const [stepsRaw, setStepsRaw] = useState(() => (existing?.steps != null ? String(existing.steps) : ''));
  const [hrvRaw, setHrvRaw] = useState(() => (existing?.hrv != null ? String(existing.hrv) : ''));
  const [rhrRaw, setRhrRaw] = useState(() => (existing?.rhr != null ? String(existing.rhr) : ''));
  const [extraOpen, setExtraOpen] = useState(() => Boolean(existing?.hrv != null || existing?.rhr != null));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDate(initialDate || todayIso());
  }, [initialDate]);

  useEffect(() => {
    const row = wellbeing.find((w) => w.date === date);
    setBedTime(row?.bedTime ?? '');
    setWakeTime(row?.wakeTime ?? '');
    setHoursRaw(row?.sleepMin != null ? String(Math.round((row.sleepMin / 60) * 10) / 10) : '');
    setStepsRaw(row?.steps != null ? String(row.steps) : '');
    setHrvRaw(row?.hrv != null ? String(row.hrv) : '');
    setRhrRaw(row?.rhr != null ? String(row.rhr) : '');
    setExtraOpen(Boolean(row?.hrv != null || row?.rhr != null));
    setError(null);
  }, [date, wellbeing]);

  const updateTimes = (nextBed: string, nextWake: string) => {
    setBedTime(nextBed);
    setWakeTime(nextWake);
    setError(null);
    const diff = diffSleepMinutes(nextBed, nextWake);
    if (diff != null) {
      setHoursRaw(String(Math.round((diff / 60) * 10) / 10));
    }
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    const hours = parseDecimal(hoursRaw);
    if (hoursRaw.trim() !== '' && (hours == null || hours <= 0 || hours > 24)) {
      setError('Las horas de sueño deben estar entre 0,1 y 24 h.');
      return;
    }
    const stepsNum = parseDecimal(stepsRaw);
    if (stepsRaw.trim() !== '' && (stepsNum == null || stepsNum <= 0 || stepsNum > 200000)) {
      setError('Los pasos diarios deben estar entre 1 y 200.000.');
      return;
    }
    const hrvNum = parseDecimal(hrvRaw);
    if (hrvRaw.trim() !== '' && (hrvNum == null || hrvNum <= 0 || hrvNum > 300)) {
      setExtraOpen(true);
      setError('El HRV debe estar entre 1 y 300 ms.');
      return;
    }
    const rhrNum = parseDecimal(rhrRaw);
    if (rhrRaw.trim() !== '' && (rhrNum == null || rhrNum < 25 || rhrNum > 220)) {
      setExtraOpen(true);
      setError('Las pulsaciones en reposo deben estar entre 25 y 220 lpm.');
      return;
    }

    setError(null);
    const sleepMin = hours != null ? Math.round(hours * 60) : undefined;
    const steps = stepsNum != null ? Math.round(stepsNum) : undefined;
    const hrv = hrvNum != null ? Math.round(hrvNum) : undefined;
    const rhr = rhrNum != null ? Math.round(rhrNum) : undefined;

    const ok = await onSave({
      date,
      ...(sleepMin != null ? { sleepMin } : {}),
      ...(HHMM_RE.test(bedTime) ? { bedTime } : {}),
      ...(HHMM_RE.test(wakeTime) ? { wakeTime } : {}),
      ...(steps != null ? { steps } : {}),
      ...(hrv != null ? { hrv } : {}),
      ...(rhr != null ? { rhr } : {}),
    });
    if (ok) onCancel();
  };

  return (
    <form id="f-wellbeing" class="flex min-h-0 flex-1 flex-col" onSubmit={(e) => void handleSubmit(e)}>
      <div class="flex shrink-0 items-start justify-between gap-2 border-b border-white/10 p-4 sm:p-5">
        <div class="min-w-0">
          <h2 id="wellbeingModalTitle" class="text-base font-extrabold text-white">
            {existing ? 'Editar sueño y pasos' : 'Registrar sueño y pasos'}
          </h2>
          <p class="text-xs text-gray-400">Si indicas acostarte y despertarte, las horas de sueño se calculan solas.</p>
        </div>
        <button type="button" aria-label="Cerrar modal" class="icon-btn shrink-0" onClick={onCancel}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
        {error && (
          <p role="alert" class="rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2 text-xs font-medium text-rose-200">
            {error}
          </p>
        )}

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div class="col-span-2 sm:col-span-1">
            <label class="lbl" for="wb-date">Fecha</label>
            <input id="wb-date" type="date" class={INP_CLS} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          </div>
          <div>
            <label class="lbl" for="wb-bed">Acostarse</label>
            <input
              id="wb-bed"
              type="time"
              class={INP_CLS}
              value={bedTime}
              onInput={(e) => updateTimes(e.currentTarget.value, wakeTime)}
            />
          </div>
          <div>
            <label class="lbl" for="wb-wake">Despertarse</label>
            <input
              id="wb-wake"
              type="time"
              class={INP_CLS}
              value={wakeTime}
              onInput={(e) => updateTimes(bedTime, e.currentTarget.value)}
            />
          </div>
          <div>
            <label class="lbl" for="wb-hours">Sueño (h)</label>
            <input
              id="wb-hours"
              type="text"
              inputMode="decimal"
              placeholder="Ej. 7,5"
              class={`${INP_CLS} tabular-nums`}
              value={hoursRaw}
              onInput={(e) => {
                setHoursRaw(e.currentTarget.value);
                if (error) setError(null);
              }}
            />
          </div>
          <div>
            <label class="lbl" for="wb-steps">Pasos</label>
            <input
              id="wb-steps"
              type="text"
              inputMode="numeric"
              placeholder="Ej. 9200"
              class={`${INP_CLS} tabular-nums`}
              value={stepsRaw}
              onInput={(e) => {
                setStepsRaw(e.currentTarget.value);
                if (error) setError(null);
              }}
            />
          </div>
        </div>

        <div>
          <button
            type="button"
            aria-expanded={extraOpen ? 'true' : 'false'}
            aria-controls="wb-extra-fields"
            class="btn-sm min-h-[44px] sm:min-h-[36px]"
            onClick={() => setExtraOpen((v) => !v)}
          >
            {extraOpen ? '− Ocultar datos de reloj' : '+ Datos de reloj (HRV / pulsaciones)'}
          </button>
        </div>

        {extraOpen && (
          <div id="wb-extra-fields" class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
            <p class="col-span-2 text-xs text-gray-400">
              Datos opcionales que suelen medir los relojes inteligentes o pulseras de actividad.
            </p>
            <div>
              <label class="lbl" for="wb-hrv">Recuperación · HRV (ms)</label>
              <input
                id="wb-hrv"
                type="text"
                inputMode="numeric"
                placeholder="Ej. 62"
                class={`${INP_CLS} tabular-nums`}
                value={hrvRaw}
                onInput={(e) => {
                  setHrvRaw(e.currentTarget.value);
                  if (error) setError(null);
                }}
              />
            </div>
            <div>
              <label class="lbl" for="wb-rhr">Pulsaciones en reposo (lpm)</label>
              <input
                id="wb-rhr"
                type="text"
                inputMode="numeric"
                placeholder="Ej. 52"
                class={`${INP_CLS} tabular-nums`}
                value={rhrRaw}
                onInput={(e) => {
                  setRhrRaw(e.currentTarget.value);
                  if (error) setError(null);
                }}
              />
            </div>
          </div>
        )}
      </div>

      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3 sm:px-5">
        <div>
          {existing && (
            <button
              type="button"
              class="btn btn-danger min-h-[44px]"
              onClick={() => void onDelete(date).then((ok) => { if (ok) onCancel(); })}
            >
              <Icon name="trash" className="h-4 w-4" /> Borrar día
            </button>
          )}
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class="btn min-h-[44px]" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" class="btn-primary min-h-[44px]">
            <Icon name="save" className="h-4 w-4" /> Guardar día
          </button>
        </div>
      </div>
    </form>
  );
}
