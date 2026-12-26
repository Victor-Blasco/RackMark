import { useEffect, useRef, useState } from 'preact/hooks';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import { t } from '../../i18n';
import { Icon } from '../common/Icon';

interface DayRoutineOptionsMenuProps {
  /** Nombre de la rutina actual. */
  day: string;
  /** Estado del panel de plantillas desplegable. */
  tplOpen: boolean;
  /** Estado del simulador de volumen semanal. */
  simOpen: boolean;
  onAddExercise: () => void;
  onToggleTemplates: () => void;
  onNewRoutine: () => void;
  onEditRoutine: () => void;
  onToggleSim: () => void;
  onOpenCatalog: () => void;
  onDeleteRoutine: () => void;
}

const ITEM_CLS =
  'min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-2.5 rounded-md px-2.5 text-left text-xs font-semibold text-gray-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/** Menú compacto `⋮` de cabecera para gestionar opciones del día de rutina en `popover="auto"`. */
export function DayRoutineOptionsMenu({
  day,
  tplOpen,
  simOpen,
  onAddExercise,
  onToggleTemplates,
  onNewRoutine,
  onEditRoutine,
  onToggleSim,
  onOpenCatalog,
  onDeleteRoutine,
}: DayRoutineOptionsMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose: () => setOpen(false),
    align: 'end',
  });

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, popoverRef]);

  const act = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const onMenuKeyDown = (e: KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    if (!items.length) return;
    e.preventDefault();
    const cur = document.activeElement as HTMLElement | null;
    const idx = items.indexOf(cur as HTMLElement);
    const nextIdx = e.key === 'ArrowDown'
      ? (idx + 1) % items.length
      : e.key === 'ArrowUp'
        ? (idx - 1 + items.length) % items.length
        : e.key === 'Home' ? 0 : items.length - 1;
    items[nextIdx]?.focus();
  };

  return (
    <div class="shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        aria-label={t('day.optionsAria', { day })}
        title={t('day.optionsTitle')}
        class={`btn-sm min-h-[44px] sm:min-h-[34px] px-2.5 ${open ? 'border-electricBlue bg-electricBlue/15 text-blue-300' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="dotsVertical" className="h-4 w-4" />
        <span class="sr-only sm:not-sr-only">{t('day.optionsShort')}</span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          popover="auto"
          role="menu"
          aria-label={t('day.optionsMenuAria', { day })}
          style={popoverStyle}
          class="popover-floating origin-top-right popover-in w-56 rounded-xl border border-white/15 bg-modalDark p-1.5 shadow-2xl space-y-0.5"
          onKeyDown={onMenuKeyDown}
        >
          <button type="button" role="menuitem" class={ITEM_CLS} onClick={() => act(onAddExercise)}>
            <Icon name="plus" className="h-3.5 w-3.5 text-electricBlue" />
            <span>{t('workout.addEx')}</span>
          </button>
          <button type="button" role="menuitem" class={ITEM_CLS} onClick={() => act(onToggleTemplates)}>
            <Icon name="barbell" className="h-3.5 w-3.5 text-gray-400" />
            <span>{tplOpen ? t('day.hideTemplates') : t('day.applyTemplateMenu')}</span>
          </button>
          <button type="button" role="menuitem" class={ITEM_CLS} onClick={() => act(onNewRoutine)}>
            <Icon name="plus" className="h-3.5 w-3.5 text-gray-400" />
            <span>{t('nav.newRoutine')}</span>
          </button>
          <button type="button" role="menuitem" class={ITEM_CLS} onClick={() => act(onEditRoutine)}>
            <Icon name="edit" className="h-3.5 w-3.5 text-gray-400" />
            <span>{t('day.renameColor')}</span>
          </button>
          <button type="button" role="menuitem" class={ITEM_CLS} onClick={() => act(onToggleSim)}>
            <Icon name="chart" className="h-3.5 w-3.5 text-gray-400" />
            <span>{simOpen ? t('day.hideVolume') : t('day.showVolume')}</span>
          </button>
          <button type="button" role="menuitem" class={ITEM_CLS} onClick={() => act(onOpenCatalog)}>
            <Icon name="gear" className="h-3.5 w-3.5 text-gray-400" />
            <span>{t('day.catalogArrow')}</span>
          </button>
          <div class="my-1 border-t border-white/10" role="separator" />
          <button
            type="button"
            role="menuitem"
            class="min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-2.5 rounded-md px-2.5 text-left text-xs font-semibold text-rose-300 hover:bg-coralRed/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coralRed"
            onClick={() => act(onDeleteRoutine)}
          >
            <Icon name="trash" className="h-3.5 w-3.5" />
            <span>{t('day.deleteDay', { day })}</span>
          </button>
        </div>
      )}
    </div>
  );
}
