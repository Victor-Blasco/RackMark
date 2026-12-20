import { lazy, Suspense } from 'preact/compat';
import { useMobileScrollChrome } from '../../hooks/useMobileScrollChrome';
import { useAppStore } from '../../store/appStore';
import { activeTabTitle, buildShellCounters, isRoutineTab } from '../../store/navigation';
import type { State } from '../../ui/shared';
import { HomeView } from '../../views/HomeView';
import { LiveWorkoutView } from '../../views/LiveWorkoutView';
import { SwUpdateBanner, ToastBanner } from '../common/ToastBanner';
import { MobileBottomNav, MobileHeader } from './MobileNav';
import { RestTimerWatcher } from './RestTimerPill';
import { Sidebar } from './Sidebar';

const AdherenceView = lazy(() => import('../../views/AdherenceView').then((m) => ({ default: m.AdherenceView })));
const BodyView = lazy(() => import('../../views/BodyView').then((m) => ({ default: m.BodyView })));
const CalcView = lazy(() => import('../../views/CalcView').then((m) => ({ default: m.CalcView })));
const DataView = lazy(() => import('../../views/DataView').then((m) => ({ default: m.DataView })));
const DayRoutineView = lazy(() => import('../../views/DayRoutineView').then((m) => ({ default: m.DayRoutineView })));
const LogWorkoutView = lazy(() => import('../../views/LogWorkoutView').then((m) => ({ default: m.LogWorkoutView })));
const PlanView = lazy(() => import('../../views/PlanView').then((m) => ({ default: m.PlanView })));
const SettingsView = lazy(() => import('../../views/SettingsView').then((m) => ({ default: m.SettingsView })));
const VolumeView = lazy(() => import('../../views/VolumeView').then((m) => ({ default: m.VolumeView })));
const ModalHost = lazy(() => import('../modals/ModalHost').then((m) => ({ default: m.ModalHost })));
const AppTourOverlay = lazy(() => import('../modals/AppTourOverlay').then((m) => ({ default: m.AppTourOverlay })));

interface AppShellProps {
  /** Se ejecuta una vez cuando el temporizador global de descanso llega a cero. */
  onRestExpire?: () => void;
}

function renderActiveView(state: State) {
  if (isRoutineTab(state, state.tab)) return <DayRoutineView day={state.tab} />;
  switch (state.tab) {
    case 'workout': return <LiveWorkoutView />;
    case 'log': return <LogWorkoutView />;
    case 'plan': return <PlanView />;
    case 'phases': return <PlanView forcedTab="phases" />;
    case 'body': return <BodyView />;
    case 'volume': return <VolumeView />;
    case 'adherence': return <AdherenceView />;
    case 'calc': return <CalcView />;
    case 'data': return <DataView />;
    case 'settings': return <SettingsView />;
    default: return <HomeView />;
  }
}

/**
 * Contenedor raíz de la aplicación en Preact: navegación adaptable, vistas activas, modales y avisos.
 */
export function AppShell({ onRestExpire }: AppShellProps) {
  const store = useAppStore();
  const { state } = store;

  const { liveCount, draftCount } = buildShellCounters(state);
  const restUntil = state.liveWorkout?.restUntil;
  const restPausedRemSec = state.liveWorkout?.restPausedRemSec;
  const targetRestSec = state.liveWorkout?.targetRestSec;
  const hasAnyModal = Boolean(state.activeModal);
  const hasHomeHero = state.tab === 'home' && (state.strength.length > 0 || state.cardio.length > 0);
  const scrollChrome = useMobileScrollChrome({
    disabled: state.tab === 'workout' || hasAnyModal,
    resetKey: `${state.tab}:${state.planTab ?? ''}`,
  });

  return (
    <>
      <RestTimerWatcher restUntil={restUntil} onExpire={onRestExpire} />
      <Sidebar
        state={state}
        liveCount={liveCount}
        draftCount={draftCount}
        unsynced={store.unsynced}
        restUntil={restUntil}
        targetRestSec={targetRestSec}
        onSelectTab={store.setTab}
        onSelectPlanTab={store.plan.openPlanTab}
        onNewRoutine={store.plan.openRoutineModalNew}
        onCloudLogin={store.cloudLogin}
      />
      <MobileHeader
        state={state}
        unsynced={store.unsynced}
        compact={scrollChrome.compact}
        collapsibleTitle={hasHomeHero}
        titlePromoted={scrollChrome.titlePromoted}
        onSelectTab={store.setTab}
        onSelectPlanTab={store.plan.openPlanTab}
        onNewRoutine={store.plan.openRoutineModalNew}
        onCloudLogin={store.cloudLogin}
      />
      <div id="app-shell-content" class="lg:pl-64">
        <main id="main-content" tabIndex={-1} class="w-full space-y-4 px-4 py-3 pb-28 sm:p-5 lg:px-7 lg:py-6 xl:px-10 lg:pb-10 focus:outline-none">
          {state.demoMode && (
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-electricBlue/35 bg-electricBlue/10 px-3 py-2 text-xs">
              <span class="text-blue-200">
                <strong class="font-bold">Modo demo interactivo</strong> · Datos de ejemplo en memoria (no modifica tu cuenta).
              </span>
              <button type="button" class="btn-sm" onClick={store.exitDemoMode}>
                Salir de demo
              </button>
            </div>
          )}
          {(['calc', 'settings'].includes(state.tab) || (state.tab === 'home' && !state.strength.length && !state.cardio.length)) && (
            <h1 class="sr-only lg:not-sr-only lg:block text-lg font-extrabold text-white">{activeTabTitle(state)}</h1>
          )}
          <Suspense fallback={<div class="py-12 text-center text-xs text-gray-400">Cargando vista…</div>}>
            {renderActiveView(state)}
          </Suspense>
        </main>
      </div>
      <MobileBottomNav
        state={state}
        liveCount={liveCount}
        draftCount={draftCount}
        lastRoutine={store.lastRoutine}
        lastAnalytics={store.lastAnalytics}
        restUntil={restUntil}
        restPausedRemSec={restPausedRemSec}
        targetRestSec={targetRestSec}
        compact={scrollChrome.compact}
        onStartWorkout={(day) => {
          store.live.start(day);
          store.setTab('workout');
        }}
        onSelectTab={store.setTab}
        onSelectPlanTab={store.plan.openPlanTab}
      />
      {hasAnyModal && (
        <Suspense fallback={null}>
          <ModalHost />
        </Suspense>
      )}
      {state.tour && (
        <Suspense fallback={null}>
          <AppTourOverlay
            stepIdx={state.tour.stepIdx}
            onPrev={store.tour.prev}
            onNext={store.tour.next}
            onSkip={store.tour.skip}
          />
        </Suspense>
      )}
      <ToastBanner toasts={state.toasts} message={state.toast} action={state.toastAction} />
      <SwUpdateBanner
        visible={store.swUpdatePending}
        onDismiss={store.dismissSwUpdate}
        onReload={store.reloadSwUpdate}
      />
    </>
  );
}
