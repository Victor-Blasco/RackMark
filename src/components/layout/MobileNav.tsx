import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { ANALYTICS_IDS, isRoutineTab } from '../../store/navigation';
import { buildDayPickerItems } from '../../store/workoutSelectors';
import type { DayName } from '../../types';
import { routineNames, type PlanTab, type State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { MobileTabShortcutMenu, MobileTrainQuickMenu } from './MobileNavMenus';
import { MobileTrainPill } from './RestTimerPill';

export { MobileHeader } from './MobileHeader';

type NavGroup = 'home' | 'routines' | 'train' | 'analytics';

interface MobileBottomNavProps {
  /** Estado global de la aplicación. */
  state: State;
  /** Series completadas en la sesión en vivo. */
  liveCount: number;
  /** Ejercicios con series marcadas en `Registrar hecho`. */
  draftCount: number;
  /** Última rutina visitada para el acceso rápido `Rutinas`. */
  lastRoutine: DayName;
  /** Última subpestaña de análisis visitada. */
  lastAnalytics: string;
  /** Marca temporal objetivo del descanso activo para reloj local sin re-renders globales. */
  restUntil?: number;
  /** Segundos restantes cuando el descanso está en pausa. */
  restPausedRemSec?: number;
  /** Duración objetivo del descanso activo en segundos. */
  targetRestSec?: number;
  /** Compacta las etiquetas al hacer scroll hacia abajo manteniendo `>= 44px` táctiles. */
  compact?: boolean;
  /** Inicia directamente una rutina o sesión libre desde el menú rápido de `Entrenar`. */
  onStartWorkout?: (day: string) => void;
  /** Abre el asistente inicial cuando el usuario aún no tiene rutinas. */
  onOpenWizard?: () => void;
  /** Callback al seleccionar una pestaña en la barra inferior. */
  onSelectTab: (tab: string) => void;
  /** Navega a una subpestaña concreta de `Planificación`. */
  onSelectPlanTab?: (tab: PlanTab) => void;
}

const LONG_PRESS_MS = 420;

/**
 * Barra inferior flotante de navegación en móvil orientada al alcance del pulgar.
 */
export function MobileBottomNav({
  state,
  liveCount,
  draftCount,
  lastRoutine,
  lastAnalytics,
  restUntil,
  restPausedRemSec,
  targetRestSec,
  compact = false,
  onStartWorkout,
  onOpenWizard,
  onSelectTab,
  onSelectPlanTab,
}: MobileBottomNavProps) {
  const inRoutine = isRoutineTab(state, state.tab) || state.tab === 'plan' || state.tab === 'phases';
  const inAnalytics = ANALYTICS_IDS.has(state.tab);
  const inTrain = state.tab === 'workout' || state.tab === 'log';
  const activeGroup: NavGroup = state.tab === 'home' ? 'home' : inRoutine ? 'routines' : inTrain ? 'train' : inAnalytics ? 'analytics' : 'home';

  const hasRoutines = routineNames(state.settings).length > 0;
  const unmappedCount = state.analysis.unmapped.length;

  const [trainMenuOpen, setTrainMenuOpen] = useState(false);
  const [shortcutKind, setShortcutKind] = useState<'routines' | 'analytics' | null>(null);
  const [pressingKind, setPressingKind] = useState<'routines' | 'analytics' | null>(null);
  const [popState, setPopState] = useState<{ group: NavGroup | null; tick: number }>({ group: null, tick: 0 });

  const lastGroupRef = useRef<NavGroup>(activeGroup);
  const routinesBtnRef = useRef<HTMLButtonElement>(null);
  const trainBtnRef = useRef<HTMLButtonElement>(null);
  const analyticsBtnRef = useRef<HTMLButtonElement>(null);
  const lpTimerRef = useRef<number | undefined>(undefined);
  const lpStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (lastGroupRef.current !== activeGroup) {
      lastGroupRef.current = activeGroup;
      setPopState((prev) => ({ group: activeGroup, tick: prev.tick + 1 }));
    }
  }, [activeGroup]);

  useEffect(() => {
    setTrainMenuOpen(false);
    setShortcutKind(null);
  }, [state.tab]);

  useEffect(() => () => {
    if (lpTimerRef.current !== undefined) window.clearTimeout(lpTimerRef.current);
  }, []);

  const clearLongPress = () => {
    if (lpTimerRef.current !== undefined) {
      window.clearTimeout(lpTimerRef.current);
      lpTimerRef.current = undefined;
    }
    lpStartRef.current = null;
    setPressingKind(null);
  };

  const makeLongPressHandlers = (kind: 'routines' | 'analytics') => ({
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      suppressClickRef.current = false;
      lpStartRef.current = { x: e.clientX, y: e.clientY };
      setPressingKind(kind);
      lpTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = true;
        setPressingKind(null);
        try {
          navigator.vibrate?.(15);
        } catch {
          /* vibración opcional según dispositivo */
        }
        setTrainMenuOpen(false);
        setShortcutKind(kind);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      const start = lpStartRef.current;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clearLongPress();
    },
    onPointerUp: clearLongPress,
    onPointerCancel: clearLongPress,
    onPointerLeave: clearLongPress,
    onContextMenu: (e: Event) => {
      if (suppressClickRef.current) e.preventDefault();
    },
  });

  const consumeSuppressedClick = () => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  };

  const iconCls = (group: NavGroup) =>
    `h-5 w-5 ${popState.group === group && popState.tick > 0 ? 'bnav-icon-pop' : ''}`;

  const canQuickStart = !state.liveWorkout && Boolean(onStartWorkout) && !inTrain;
  const trainIndicator: 'live' | 'draft' | 'none' =
    liveCount > 0 || state.liveWorkout != null ? 'live' : draftCount > 0 ? 'draft' : 'none';
  const dayItems = trainMenuOpen ? buildDayPickerItems(state) : [];
  const suggestedItem = dayItems.find((d) => d.isSuggested) ?? dayItems[0];

  return (
    <>
      <div class="fixed inset-x-0 bottom-0 z-30 pointer-events-none px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        <nav
        aria-label={t('nav.mobileAria')}
        data-compact={compact ? 'true' : 'false'}
        class="bnav-bar pointer-events-auto mx-auto max-w-lg rounded-2xl border border-borderDark bg-navDark px-1.5 py-1 shadow-xl shadow-black/35"
      >
        <div class="grid grid-cols-4 items-center gap-0.5">
          <button
            type="button"
            aria-current={state.tab === 'home' ? 'page' : undefined}
            class={`bnav-item min-h-[44px] rounded-xl ${state.tab === 'home' ? 'bnav-item-on' : ''}`}
            onClick={() => onSelectTab('home')}
          >
            <span class="bnav-icon-slot inline-flex">
              <Icon key={popState.group === 'home' ? `h-${popState.tick}` : undefined} name="home" className={iconCls('home')} />
            </span>
            <span class="bnav-label">{t('nav.home')}</span>
          </button>

          <button
            ref={routinesBtnRef}
            type="button"
            aria-current={inRoutine ? 'page' : undefined}
            aria-haspopup="menu"
            aria-expanded={shortcutKind === 'routines' ? 'true' : undefined}
            data-pressing={pressingKind === 'routines' ? 'true' : undefined}
            class={`bnav-item min-h-[44px] rounded-xl ${inRoutine ? 'bnav-item-on' : ''}`}
            {...makeLongPressHandlers('routines')}
            onClick={() => {
              if (consumeSuppressedClick()) return;
              if (hasRoutines && lastRoutine) onSelectTab(lastRoutine);
              else if (onSelectPlanTab) onSelectPlanTab('routines');
              else onSelectTab('plan');
            }}
          >
            <span class="bnav-icon-slot relative inline-flex">
              <Icon key={popState.group === 'routines' ? `r-${popState.tick}` : undefined} name="barbell" className={iconCls('routines')} />
              {unmappedCount > 0 && <span class="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-amberGold ring-2 ring-navDark" />}
            </span>
            <span class="bnav-label">{t('nav.routines')}</span>
          </button>

          <button
            ref={trainBtnRef}
            type="button"
            aria-current={inTrain ? 'page' : undefined}
            aria-haspopup={canQuickStart ? 'menu' : undefined}
            aria-expanded={canQuickStart ? (trainMenuOpen ? 'true' : 'false') : undefined}
            class="bnav-item min-h-[44px] rounded-xl"
            onClick={() => {
              if (canQuickStart) {
                setShortcutKind(null);
                setTrainMenuOpen((v) => !v);
                return;
              }
              onSelectTab('workout');
            }}
          >
            <span class="bnav-icon-slot inline-flex">
              <MobileTrainPill
                inTrain={inTrain}
                indicatorMode={trainIndicator}
                restUntil={restUntil}
                restPausedRemSec={restPausedRemSec}
                targetRestSec={targetRestSec}
                menuOpen={trainMenuOpen}
              />
            </span>
            <span class={`bnav-label ${inTrain ? 'text-accent-text' : 'text-gray-200'}`}>{t('nav.train')}</span>
          </button>

          <button
            ref={analyticsBtnRef}
            type="button"
            aria-current={inAnalytics ? 'page' : undefined}
            aria-haspopup="menu"
            aria-expanded={shortcutKind === 'analytics' ? 'true' : undefined}
            data-pressing={pressingKind === 'analytics' ? 'true' : undefined}
            class={`bnav-item min-h-[44px] rounded-xl ${inAnalytics ? 'bnav-item-on' : ''}`}
            {...makeLongPressHandlers('analytics')}
            onClick={() => {
              if (consumeSuppressedClick()) return;
              onSelectTab(lastAnalytics);
            }}
          >
            <span class="bnav-icon-slot inline-flex">
              <Icon key={popState.group === 'analytics' ? `a-${popState.tick}` : undefined} name="chart" className={iconCls('analytics')} />
            </span>
            <span class="bnav-label">{t('nav.analytics')}</span>
          </button>
        </div>
        </nav>
      </div>

      <MobileTrainQuickMenu
        open={trainMenuOpen}
        triggerRef={trainBtnRef}
        suggestedItem={suggestedItem}
        hasMultipleRoutines={dayItems.length > 1}
        onStartRoutine={(day) => onStartWorkout?.(day)}
        onGoLog={() => onSelectTab('log')}
        onOpenAll={() => onSelectTab('workout')}
        onOpenWizard={onOpenWizard}
        onClose={() => setTrainMenuOpen(false)}
      />

      <MobileTabShortcutMenu
        kind={shortcutKind}
        state={state}
        triggerRef={shortcutKind === 'analytics' ? analyticsBtnRef : routinesBtnRef}
        onSelectTab={onSelectTab}
        onSelectPlanTab={onSelectPlanTab}
        onClose={() => setShortcutKind(null)}
      />
    </>
  );
}
