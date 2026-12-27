import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useScrollFade } from '../../hooks/useScrollFade';
import { t } from '../../i18n';
import {
  ANALYTICS_IDS,
  SYSTEM_IDS,
  getAnalyticsTabs,
  getSystemTabs,
  isRoutineTab,
  mobileHeaderTitle,
  syncStatusInfo,
} from '../../store/navigation';
import { routineColor, routineNames, type PlanTab, type State } from '../../ui/shared';
import { AppLogo } from '../common/AppLogo';
import { Icon } from '../common/Icon';
import { SyncStatusBadge } from './SyncStatusBadge';

interface MobileHeaderProps {
  /** Estado global de la aplicación. */
  state: State;
  /** Indica si hay cambios locales sin sincronizar. */
  unsynced: boolean;
  /** Navega a la subpestaña o sección elegida. */
  onSelectTab: (tab: string) => void;
  /** Cambia directamente de subpestaña dentro de `Planificación`. */
  onSelectPlanTab?: (tab: PlanTab) => void;
  /** Abre el modal de creación de rutina nueva. */
  onNewRoutine?: () => void;
  /** Inicia sesión en la nube con Google. */
  onCloudLogin: () => void;
  /** Compacta la fila superior en vistas con sub-barra al bajar scroll. */
  compact?: boolean;
  /** Indica si la vista actual muestra título grande en el contenido (`#9`). */
  collapsibleTitle?: boolean;
  /** Muestra el título promovido cuando el título grande ya salió del viewport. */
  titlePromoted?: boolean;
}

const SUBTAB_BASE =
  'relative flex min-h-[44px] items-center justify-center gap-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

const subtabCls = (active: boolean) =>
  active
    ? 'text-white font-bold after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-electricBlue'
    : 'text-gray-400 hover:text-gray-200';

/** Cabecera fija superior en móvil con título de sección, estado de sync y subpestañas planas. */
export function MobileHeader({
  state,
  unsynced,
  onSelectTab,
  onSelectPlanTab,
  onNewRoutine,
  onCloudLogin,
  compact = false,
  collapsibleTitle = false,
  titlePromoted = false,
}: MobileHeaderProps) {
  const inPhases = state.tab === 'phases' || (state.tab === 'plan' && state.planTab === 'phases');
  const inPlanGroup = state.tab === 'plan' || inPhases;
  const inRoutineBar = isRoutineTab(state, state.tab) || inPlanGroup;
  const unmappedCount = state.analysis.unmapped.length;
  const inAnalyticsBar = ANALYTICS_IDS.has(state.tab);
  const inSystem = SYSTEM_IDS.has(state.tab);
  const rNames = routineNames(state.settings);
  const st = syncStatusInfo(state, unsynced);
  const routineBarRef = useScrollFade<HTMLDivElement>([rNames.length, state.tab, state.planTab]);
  const analyticsBarRef = useScrollFade<HTMLDivElement>([state.tab, inAnalyticsBar]);

  const subTabs = inAnalyticsBar
    ? getAnalyticsTabs().map((a) => ({
        id: a.id,
        label: a.id === 'calc' ? t('nav.calcShort') : a.label,
      }))
    : inSystem
      ? getSystemTabs()
      : null;
  const subLabel = inAnalyticsBar ? t('nav.analyticsViews') : t('nav.accountData');
  const hasSubBar = inRoutineBar || Boolean(subTabs);
  const hidePromotedTitle = !hasSubBar && collapsibleTitle && !titlePromoted;
  const headerRef = useRef<HTMLElement>(null);
  const topRowRef = useRef<HTMLDivElement>(null);
  const [headerDims, setHeaderDims] = useState<{ total: number; top: number }>({ total: 0, top: 0 });

  useLayoutEffect(() => {
    if (!hasSubBar || !headerRef.current || !topRowRef.current) return;
    const measure = () => {
      if (!headerRef.current || !topRowRef.current) return;
      const total = headerRef.current.offsetHeight;
      const top = topRowRef.current.offsetHeight;
      setHeaderDims((prev) => (prev.total === total && prev.top === top ? prev : { total, top }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(headerRef.current);
    ro.observe(topRowRef.current);
    return () => ro.disconnect();
  }, [hasSubBar, state.authReady, Boolean(state.user)]);

  const headerTopRow = (
    <div ref={topRowRef} class={`mx-auto flex max-w-6xl items-center justify-between gap-2.5 ${hasSubBar ? 'pb-1.5' : ''}`}>
      <div class="flex min-w-0 items-center gap-2.5">
        <AppLogo className="h-8 w-8 shrink-0" />
        <div
          class={`min-w-0 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${hidePromotedTitle ? 'opacity-0 translate-y-1.5 pointer-events-none' : 'opacity-100 translate-y-0'}`}
        >
          <p class="truncate text-base sm:text-lg font-extrabold leading-tight text-white">{mobileHeaderTitle(state)}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <SyncStatusBadge status={st} />
        {!state.authReady && !state.user && (
          <span aria-hidden="true" class="skeleton-fill h-11 w-[84px] rounded-xl" />
        )}
        {state.authReady && !state.user && (
          <button
            type="button"
            disabled={state.syncing}
            aria-label={t('nav.signInOrCreate')}
            title={t('nav.signInOrCreate')}
            class="flex h-11 items-center gap-1.5 rounded-xl border border-electricBlue/40 bg-electricBlue/15 px-3 text-xs font-bold text-blue-300 transition-colors hover:bg-electricBlue/25 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onCloudLogin}
          >
            <Icon name="login" className="h-3.5 w-3.5" />
            <span>{t('common.account')}</span>
          </button>
        )}
        <button
          type="button"
          aria-label={t('nav.settings')}
          aria-current={inSystem ? 'page' : undefined}
          class={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${inSystem ? 'border-electricBlue bg-electricBlue/15 text-blue-300' : 'border-borderDark bg-gray-900/80 text-gray-400 hover:text-white'}`}
          onClick={() => onSelectTab('settings')}
        >
          <Icon name="gear" className="h-5 w-5" />
        </button>
      </div>
    </div>
  );

  const fixedHeaderStyle = headerDims.top
    ? ({ '--mhdr-top-h': `${headerDims.top}px` } as Record<string, string>)
    : undefined;

  return (
    <>
      {hasSubBar && (
        <div
          aria-hidden="true"
          class="fixed inset-x-0 top-0 z-40 h-[var(--safe-area-inset-top,env(safe-area-inset-top,0px))] bg-navDark lg:hidden"
        />
      )}
      <header
        ref={headerRef}
        data-collapsed={hasSubBar && compact ? 'true' : 'false'}
        style={hasSubBar ? fixedHeaderStyle : undefined}
        class={`${hasSubBar ? 'mobile-header-fixed fixed inset-x-0 top-0 pb-0' : 'sticky top-0 pb-2'} z-30 border-b border-borderDark bg-navDark px-4 pt-[max(var(--safe-area-inset-top,env(safe-area-inset-top,0px)),0.5rem)] lg:hidden`}
      >
        {hasSubBar ? (
          <div class="mobile-header-top-fade">{headerTopRow}</div>
        ) : headerTopRow}

        {inRoutineBar && (
          <div class="-mx-4 flex items-center border-t border-white/[0.06] px-2">
          <div
            ref={routineBarRef}
            role="tablist"
            aria-label={t('nav.routines')}
            class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto no-scrollbar scroll-fade-auto px-2"
          >
            {rNames.length === 0 ? (
              <button
                type="button"
                role="tab"
                aria-selected={state.tab === 'plan' && state.planTab === 'routines'}
                class={`${SUBTAB_BASE} shrink-0 px-2.5 ${subtabCls(state.tab === 'plan' && state.planTab === 'routines')}`}
                onClick={() => (onSelectPlanTab ? onSelectPlanTab('routines') : onSelectTab('plan'))}
              >
                <span>{t('nav.myRoutines')}</span>
              </button>
            ) : rNames.map((id, idx) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={state.tab === id}
                class={`${SUBTAB_BASE} shrink-0 px-2.5 ${subtabCls(state.tab === id)}`}
                onClick={() => onSelectTab(id)}
              >
                <span aria-hidden="true" class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: routineColor(id, state.settings, idx) }} />
                <span>{id}</span>
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={inPlanGroup && state.planTab !== 'routines' && !(rNames.length === 0 && !state.planTab)}
              class={`${SUBTAB_BASE} shrink-0 px-2.5 ${subtabCls(inPlanGroup && state.planTab !== 'routines' && !(rNames.length === 0 && !state.planTab))}`}
              onClick={() => (onSelectPlanTab ? onSelectPlanTab('exercises') : onSelectTab('plan'))}
            >
              <span>{t('nav.planAction')}</span>
              {unmappedCount > 0 && <span class="rounded-full bg-amberGold/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-amberGold">{unmappedCount}</span>}
            </button>
          </div>
          {onNewRoutine && (
            <button
              type="button"
              aria-label={t('nav.newRoutine')}
              title={t('nav.newRoutine')}
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-blue-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={onNewRoutine}
            >
              <Icon name="plus" className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {subTabs && (
        inAnalyticsBar ? (
          <div
            ref={analyticsBarRef}
            role="tablist"
            aria-label={subLabel}
            class="-mx-4 flex items-center gap-0.5 overflow-x-auto no-scrollbar scroll-fade-auto border-t border-white/[0.06] px-2"
          >
            {subTabs.map((t) => {
              const active = state.tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  class={`${SUBTAB_BASE} shrink-0 flex-1 min-w-fit px-2.5 text-center ${subtabCls(active)}`}
                  onClick={() => onSelectTab(t.id)}
                >
                  <span class="whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            role="tablist"
            aria-label={subLabel}
            class="-mx-4 grid grid-cols-2 border-t border-white/[0.06] px-2"
          >
            {subTabs.map((t) => {
              const active = state.tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  class={`${SUBTAB_BASE} min-w-0 px-1.5 text-center ${subtabCls(active)}`}
                  onClick={() => onSelectTab(t.id)}
                >
                  <span class="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        )
      )}
      </header>
      {hasSubBar && (
        <div
          aria-hidden="true"
          class="lg:hidden"
          style={headerDims.total ? { height: `${headerDims.total}px` } : undefined}
        />
      )}
    </>
  );
}
