import { useState } from 'preact/hooks';
import { t, tPlural } from '../../i18n';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';

interface PlanMergeSectionProps {
  /** Ejercicio origen seleccionado para fusionar. */
  mergeFrom: string;
  /** Ejercicio destino que conservará el histórico. */
  mergeTo: string;
  /** Alias activos guardados en `settings.aliases`. */
  aliases: Record<string, string>;
  /** Abre el selector modal de origen o destino. */
  onOpenPicker: (slot: 'from' | 'to') => void;
  /** Ejecuta la fusión de historiales entre origen y destino. */
  onMerge: (from: string, to: string) => void;
  /** Deshace una fusión registrada previamente. */
  onUnmerge: (alias: string) => void;
}

/** Sección colapsable de unificación y alias de ejercicios duplicados en Catálogo. */
export function PlanMergeSection({
  mergeFrom,
  mergeTo,
  aliases,
  onOpenPicker,
  onMerge,
  onUnmerge,
}: PlanMergeSectionProps) {
  const [open, setOpen] = useState(() => Boolean(mergeFrom || mergeTo));
  const [aliasesOpen, setAliasesOpen] = useState(false);
  const aliasEntries = Object.entries(aliases);
  const mergeSuffix = aliasEntries.length > 0 ? tPlural('plan.mergeActiveSuffix', aliasEntries.length) : '';
  let fromHits = 0;
  const warningParts = mergeFrom && mergeTo && mergeFrom !== mergeTo
    ? t('plan.mergeWarning', { from: '__MERGE_FROM__', to: '__MERGE_TO__' }).split(/(__MERGE_FROM__|__MERGE_TO__)/)
    : [];

  return (
    <div class="border-t border-white/10 pt-2">
      <button
        type="button"
        aria-expanded={open ? 'true' : 'false'}
        class="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <div class="min-w-0">
          <h2 class="font-bold text-white">{t('plan.mergeTitle')}</h2>
          <p class="text-xs text-gray-400">
            {t('plan.mergeDesc', { suffix: mergeSuffix })}
          </p>
        </div>
        <Icon name={open ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
      </button>

      <Collapsible open={open} keepMounted>
        <div class="pt-2 pb-4 space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <button
              id="mergeFrom"
              type="button"
              class="inp inline-flex w-full sm:w-auto sm:min-w-[210px] max-w-full items-center justify-between gap-2 text-left"
              aria-label={t('plan.mergeFromAria', { suffix: mergeFrom ? `: ${mergeFrom}` : '' })}
              onClick={() => onOpenPicker('from')}
            >
              <span class={`truncate ${mergeFrom ? 'font-semibold text-white' : 'text-gray-400'}`}>
                {mergeFrom || t('plan.mergeFromPlaceholder')}
              </span>
              <Icon name="caretDown" className="h-3.5 w-3.5 shrink-0 text-gray-400" />
            </button>
            <span aria-hidden="true" class="text-gray-400">→</span>
            <button
              id="mergeTo"
              type="button"
              class="inp inline-flex w-full sm:w-auto sm:min-w-[210px] max-w-full items-center justify-between gap-2 text-left"
              aria-label={t('plan.mergeToAria', { suffix: mergeTo ? `: ${mergeTo}` : '' })}
              onClick={() => onOpenPicker('to')}
            >
              <span class={`truncate ${mergeTo ? 'font-semibold text-white' : 'text-gray-400'}`}>
                {mergeTo || t('plan.mergeToPlaceholder')}
              </span>
              <Icon name="caretDown" className="h-3.5 w-3.5 shrink-0 text-gray-400" />
            </button>
            <button type="button" class="btn" disabled={!mergeFrom || !mergeTo || mergeFrom === mergeTo} onClick={() => onMerge(mergeFrom, mergeTo)}>
              {t('plan.mergeBtn')}
            </button>
          </div>

          {warningParts.length > 0 && (
            <p class="text-xs text-gray-300">
              {warningParts.map((part, idx) => {
                if (part === '__MERGE_FROM__') {
                  fromHits += 1;
                  return <b key={idx} class={fromHits > 1 ? 'text-coralRed' : 'text-white'}>{mergeFrom}</b>;
                }
                if (part === '__MERGE_TO__') {
                  return <b key={idx} class="text-white">{mergeTo}</b>;
                }
                return part;
              })}
            </p>
          )}

          {aliasEntries.length > 0 && (
            <div class="border-t border-white/10 pt-2">
              <button
                type="button"
                aria-expanded={aliasesOpen ? 'true' : 'false'}
                class="flex min-h-[44px] items-center gap-2 text-xs font-semibold text-gray-300 hover:text-white"
                onClick={() => setAliasesOpen((v) => !v)}
              >
                <Icon name={aliasesOpen ? 'caretUp' : 'caretDown'} className="h-3.5 w-3.5 text-gray-400" />
                <span>{t('plan.activeMergesTitle', { n: aliasEntries.length })}</span>
              </button>
              <Collapsible open={aliasesOpen} keepMounted>
                <div class="pt-1 space-y-1">
                  {aliasEntries.map(([a, b]) => (
                    <div key={a} class="flex items-center gap-2 text-xs text-gray-400">
                      <span>{a} → {b}</span>
                      <button type="button" class="icon-btn text-coralRed hover:bg-coralRed/10" aria-label={t('plan.undoMergeAria', { name: a })} onClick={() => onUnmerge(a)}>
                        <Icon name="close" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </Collapsible>
            </div>
          )}
        </div>
      </Collapsible>
    </div>
  );
}
