import type { RefObject } from 'preact';
import { useEffect } from 'preact/hooks';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import { t } from '../../i18n';
import { getAnalyticsTabs } from '../../store/navigation';
import type { DayPickerRoutineItem } from '../../store/workoutSelectors';
import { routineColor, routineNames, type PlanTab, type State } from '../../ui/shared';
import { Icon } from '../common/Icon';

function handleMenuKeyDown(e: KeyboardEvent, menuEl: HTMLElement | null): void {
  if (!menuEl || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = [...menuEl.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  if (!items.length) return;
  e.preventDefault();
  const cur = document.activeElement as HTMLElement | null;
  const idx = cur ? items.indexOf(cur) : -1;
  let next = 0;
  if (e.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length;
  else if (e.key === 'ArrowUp') next = idx <= 0 ? items.length - 1 : idx - 1;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = items.length - 1;
  items[next]?.focus({ preventScroll: true });
}

interface MobileTrainQuickMenuProps {
  /** Si el menú rápido está abierto. */
  open: boolean;
  /** Botón `Entrenar` al que se ancla el popover. */
  triggerRef: RefObject<HTMLElement | null>;
  /** Rutina sugerida para empezar en un toque (si existe). */
  suggestedItem?: DayPickerRoutineItem;
  /** Si el usuario tiene más de una rutina definida. */
  hasMultipleRoutines: boolean;
  /** Inicia directamente una rutina o sesión libre. */
  onStartRoutine: (day: string) => void;
  /** Abre `Registrar hecho` (sin temporizador invasivo). */
  onGoLog: () => void;
  /** Abre el selector completo en `Entrenar`. */
  onOpenAll: () => void;
  /** Abre el asistente inicial con plantillas recomendadas si aún no hay rutinas. */
  onOpenWizard?: () => void;
  /** Cierra el menú rápido. */
  onClose: () => void;
}

/**
 * Menú contextual que nace sobre el botón `Entrenar` en móvil cuando no hay sesión activa.
 */
export function MobileTrainQuickMenu({
  open,
  triggerRef,
  suggestedItem,
  hasMultipleRoutines,
  onStartRoutine,
  onGoLog,
  onOpenAll,
  onOpenWizard,
  onClose,
}: MobileTrainQuickMenuProps) {
  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose,
    align: 'center',
    offset: 14,
    bottomSafePx: 88,
  });

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, popoverRef]);

  if (!open) return null;

  return (
    <div
      ref={popoverRef}
      popover="auto"
      role="menu"
      aria-label={t('nav.trainOptionsAria')}
      style={popoverStyle}
      onKeyDown={(e) => handleMenuKeyDown(e, popoverRef.current)}
      class="popover-floating bnav-grow-in pointer-events-auto z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-electricBlue/35 bg-floatDark p-2 shadow-2xl shadow-black/45 space-y-1.5"
    >
      {suggestedItem && (
        <button
          type="button"
          role="menuitem"
          class="flex w-full min-h-[48px] items-center justify-between gap-2.5 rounded-xl border border-electricBlue/30 bg-electricBlue/15 px-3 py-2 text-left transition-colors hover:bg-electricBlue/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => {
            onClose();
            onStartRoutine(suggestedItem.day);
          }}
        >
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-1.5 text-sm font-extrabold text-white">
              <span
                aria-hidden="true"
                class="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: suggestedItem.color }}
              />
              <span class="truncate">{t('nav.startRoutine', { name: suggestedItem.day })}</span>
            </span>
            <span class="block text-xs text-gray-300 tabular-nums">
              {t('nav.startRoutineMeta', { exercises: suggestedItem.exerciseCount, sets: suggestedItem.totalSets })}
            </span>
          </span>
          <Icon name="play" className="h-4 w-4 shrink-0 text-blue-300" />
        </button>
      )}
      {!suggestedItem && onOpenWizard && (
        <button
          type="button"
          role="menuitem"
          class="flex w-full min-h-[48px] items-center justify-between gap-2.5 rounded-xl border border-electricBlue/30 bg-electricBlue/15 px-3 py-2 text-left transition-colors hover:bg-electricBlue/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => {
            onClose();
            onOpenWizard();
          }}
        >
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-extrabold text-white">{t('nav.setupPlan')}</span>
            <span class="block text-xs text-gray-300">{t('nav.setupPlanDesc')}</span>
          </span>
          <Icon name="play" className="h-4 w-4 shrink-0 text-blue-300" />
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        class="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-gray-100 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
        onClick={() => {
          onClose();
          onStartRoutine('Libre');
        }}
      >
        <Icon name="plus" className="h-4 w-4 shrink-0 text-gray-400" />
        <span>
          <span class="block leading-tight">{t('nav.freeWorkoutTitle')}</span>
          <span class="block text-xs font-normal text-gray-400">{t('nav.freeWorkoutDesc')}</span>
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        class="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-gray-100 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
        onClick={() => {
          onClose();
          onGoLog();
        }}
      >
        <Icon name="edit" className="h-4 w-4 shrink-0 text-gray-400" />
        <span>
          <span class="block leading-tight">{t('nav.log')}</span>
          <span class="block text-xs font-normal text-gray-400">{t('nav.logCompletedDesc')}</span>
        </span>
      </button>
      {hasMultipleRoutines && (
        <button
          type="button"
          role="menuitem"
          class="flex w-full min-h-[44px] items-center justify-center rounded-xl border-t border-white/[0.06] pt-1 text-xs font-semibold text-gray-400 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => {
            onClose();
            onOpenAll();
          }}
        >
          {t('nav.pickAnotherRoutine')}
        </button>
      )}
    </div>
  );
}

interface MobileTabShortcutMenuProps {
  /** Grupo de atajos abierto o `null` si está cerrado. */
  kind: 'routines' | 'analytics' | null;
  /** Estado global para listar rutinas y sus colores. */
  state: State;
  /** Referencia al botón origen (`Rutinas` o `Análisis`). */
  triggerRef: RefObject<HTMLElement | null>;
  /** Navega a una pestaña concreta. */
  onSelectTab: (tab: string) => void;
  /** Navega a una subpestaña de `Planificación`. */
  onSelectPlanTab?: (tab: PlanTab) => void;
  /** Cierra el menú de atajos. */
  onClose: () => void;
}

/**
 * Popover de atajos rápidos activado por pulsación larga en `Rutinas` o `Análisis`.
 */
export function MobileTabShortcutMenu({
  kind,
  state,
  triggerRef,
  onSelectTab,
  onSelectPlanTab,
  onClose,
}: MobileTabShortcutMenuProps) {
  const { popoverRef, popoverStyle } = useViewportPopover({
    open: Boolean(kind),
    triggerRef,
    onClose,
    align: kind === 'analytics' ? 'end' : 'start',
    offset: 14,
    bottomSafePx: 88,
  });

  useEffect(() => {
    if (!kind) return;
    const raf = requestAnimationFrame(() => {
      popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [kind, popoverRef]);

  if (!kind) return null;

  const rNames = kind === 'routines' ? routineNames(state.settings) : [];

  return (
    <div
      ref={popoverRef}
      popover="auto"
      role="menu"
      aria-label={kind === 'routines' ? t('nav.shortcutsRoutinesAria') : t('nav.shortcutsAnalyticsAria')}
      style={popoverStyle}
      onKeyDown={(e) => handleMenuKeyDown(e, popoverRef.current)}
      class="popover-floating bnav-grow-in pointer-events-auto z-50 w-56 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-white/15 bg-floatDark p-2 shadow-2xl shadow-black/45 space-y-1"
    >
      <p class="px-2.5 pb-1 text-xs font-bold uppercase tracking-wide text-gray-400">
        {kind === 'routines' ? t('nav.shortcutsRoutinesTitle') : t('nav.shortcutsAnalyticsTitle')}
      </p>
      {kind === 'routines' ? (
        <>
          {rNames.map((name, idx) => (
            <button
              key={name}
              type="button"
              role="menuitem"
              class="flex w-full min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-left text-sm font-semibold text-gray-100 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={() => {
                onClose();
                onSelectTab(name);
              }}
            >
              <span
                aria-hidden="true"
                class="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: routineColor(name, state.settings, idx) }}
              />
              <span class="truncate">{name}</span>
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            class="flex w-full min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-left text-sm font-semibold text-blue-300 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => {
              onClose();
              if (onSelectPlanTab) onSelectPlanTab('exercises');
              else onSelectTab('plan');
            }}
          >
            <Icon name="calendar" className="h-4 w-4 shrink-0" />
            <span>{t('nav.planAction')}</span>
          </button>
        </>
      ) : (
        getAnalyticsTabs().map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            role="menuitem"
            class="flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-2.5 text-left text-sm font-semibold text-gray-100 transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => {
              onClose();
              onSelectTab(tItem.id);
            }}
          >
            <span>{tItem.label}</span>
          </button>
        ))
      )}
    </div>
  );
}
