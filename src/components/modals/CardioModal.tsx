import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { getCardioTypeOptions } from '../../lib/cardioTypes';
import { parseDecimal } from '../../lib/seed';
import type { CardioRow } from '../../types';
import { todayIso } from '../../ui/shared';
import { DateInput } from '../common/DateInput';
import { Icon } from '../common/Icon';
import { ListboxSelect } from '../common/ListboxSelect';
import { ModalShell } from '../common/ModalShell';

interface CardioModalProps {
  /** Sesión de cardio existente al editar, o `undefined` al crear. */
  existing?: CardioRow;
  /** Fecha inicial opcional cuando se abre desde un día concreto del calendario. */
  initialDate?: string;
  /** Guarda la sesión; devuelve texto de error si falla la validación. */
  onSave: (payload: {
    id?: string;
    date: string;
    type: number;
    durMin: number;
    distKm: number;
    avgHr: number;
    kcal: number;
  }) => Promise<string | undefined>;
  /** Elimina la sesión existente previa confirmación. */
  onDelete?: (id: string) => Promise<boolean>;
  /** Cierra el modal sin guardar cambios. */
  onClose: () => void;
}

/**
 * Modal ligero para registrar, editar o eliminar una sesión manual de cardio.
 */
export function CardioModal({ existing, initialDate, onSave, onDelete, onClose }: CardioModalProps) {
  const [date, setDate] = useState(existing?.date ?? initialDate ?? todayIso());
  const [type, setType] = useState(String(existing?.type ?? 1002));
  const [durMin, setDurMin] = useState(existing ? String(existing.durMin) : '');
  const [distKm, setDistKm] = useState(existing && existing.distKm > 0 ? String(existing.distKm) : '');
  const [avgHr, setAvgHr] = useState(existing && existing.avgHr > 0 ? String(existing.avgHr) : '');
  const [kcal, setKcal] = useState(existing && existing.kcal > 0 ? String(existing.kcal) : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDate(existing?.date ?? initialDate ?? todayIso());
    setType(String(existing?.type ?? 1002));
    setDurMin(existing ? String(existing.durMin) : '');
    setDistKm(existing && existing.distKm > 0 ? String(existing.distKm) : '');
    setAvgHr(existing && existing.avgHr > 0 ? String(existing.avgHr) : '');
    setKcal(existing && existing.kcal > 0 ? String(existing.kcal) : '');
    setError(null);
  }, [existing?.id, initialDate]);

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    if (busy) return;
    const parsedDur = parseDecimal(durMin) ?? 0;
    const parsedDist = distKm.trim() ? (parseDecimal(distKm) ?? Number.NaN) : 0;
    const parsedHr = avgHr.trim() ? (parseDecimal(avgHr) ?? Number.NaN) : 0;
    const parsedKcal = kcal.trim() ? (parseDecimal(kcal) ?? Number.NaN) : 0;
    setBusy(true);
    setError(null);
    void onSave({
      ...(existing ? { id: existing.id } : {}),
      date,
      type: Number.parseInt(type, 10) || 0,
      durMin: parsedDur,
      distKm: parsedDist,
      avgHr: parsedHr,
      kcal: parsedKcal,
    })
      .then((err) => {
        if (err) setError(err);
      })
      .catch(() => setError(t('cardio.errSave')))
      .finally(() => setBusy(false));
  };

  const handleDelete = () => {
    if (!existing || !onDelete || busy) return;
    setBusy(true);
    setError(null);
    void onDelete(existing.id)
      .catch(() => setError(t('cardio.errSave')))
      .finally(() => setBusy(false));
  };

  return (
    <ModalShell
      id="cardio-modal"
      labelledBy="cardioModalTitle"
      panelClass="max-w-md border-white/10"
      onClose={onClose}
    >
      <form class="p-5 space-y-4" onSubmit={handleSubmit}>
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 id="cardioModalTitle" class="text-base font-extrabold text-white">
              {existing ? t('cardio.modalEditTitle') : t('cardio.modalNewTitle')}
            </h2>
            <p class="text-xs text-gray-400">{t('cardio.modalSub')}</p>
          </div>
          <button type="button" aria-label={t('modal.closeAria')} class="icon-btn" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p id="cardio-error" role="alert" class="rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2 text-xs font-medium text-rose-200">
            {error}
          </p>
        )}

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label for="cardio-date" class="lbl">{t('cardio.fieldDate')}</label>
            <DateInput
              id="cardio-date"
              name="date"
              value={date}
              inputClassName="min-h-[44px] sm:min-h-[38px] text-base sm:text-sm"
              onChange={(val) => { setDate(val); setError(null); }}
            />
          </div>
          <div>
            <span class="lbl">{t('cardio.fieldType')}</span>
            <ListboxSelect
              ariaLabel={t('cardio.fieldType')}
              className="w-full"
              value={type}
              options={getCardioTypeOptions()}
              onChange={(val) => { setType(val); setError(null); }}
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="lbl">{t('cardio.fieldDuration')}</span>
            <input
              name="durMin"
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              required
              autoComplete="off"
              placeholder="30"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'cardio-error' : undefined}
              class="inp min-h-[44px] sm:min-h-[38px] text-base sm:text-sm tabular-nums"
              value={durMin}
              onInput={(e) => { setDurMin(e.currentTarget.value); setError(null); }}
            />
          </label>
          <label class="block">
            <span class="lbl">{t('cardio.fieldDistance')}</span>
            <input
              name="distKm"
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              autoComplete="off"
              placeholder="5.0"
              class="inp min-h-[44px] sm:min-h-[38px] text-base sm:text-sm tabular-nums"
              value={distKm}
              onInput={(e) => { setDistKm(e.currentTarget.value); setError(null); }}
            />
          </label>
          <label class="block">
            <span class="lbl">{t('cardio.fieldAvgHr')}</span>
            <input
              name="avgHr"
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              autoComplete="off"
              placeholder="145"
              class="inp min-h-[44px] sm:min-h-[38px] text-base sm:text-sm tabular-nums"
              value={avgHr}
              onInput={(e) => { setAvgHr(e.currentTarget.value); setError(null); }}
            />
          </label>
          <label class="block">
            <span class="lbl">{t('cardio.fieldKcal')}</span>
            <input
              name="kcal"
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              autoComplete="off"
              placeholder="320"
              class="inp min-h-[44px] sm:min-h-[38px] text-base sm:text-sm tabular-nums"
              value={kcal}
              onInput={(e) => { setKcal(e.currentTarget.value); setError(null); }}
            />
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          {existing && onDelete ? (
            <button
              type="button"
              class="btn-sm btn-danger min-h-[44px] sm:min-h-[38px]"
              disabled={busy}
              onClick={handleDelete}
            >
              <Icon name="trash" className="h-3.5 w-3.5" /> {t('common.delete')}
            </button>
          ) : (
            <span />
          )}
          <div class="flex items-center gap-2">
            <button type="button" class="btn min-h-[44px] sm:min-h-[38px]" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button type="submit" class="btn-primary min-h-[44px] sm:min-h-[38px]" disabled={busy}>
              <Icon name="save" className="h-4 w-4" /> {t('common.save')}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
