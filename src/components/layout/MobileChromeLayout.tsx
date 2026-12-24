import type { ComponentChildren } from 'preact';
import { useMobileScrollChrome } from '../../hooks/useMobileScrollChrome';
import type { DayName } from '../../types';
import type { PlanTab, State } from '../../ui/shared';
import { MobileBottomNav, MobileHeader } from './MobileNav';

interface MobileChromeLayoutProps {
  /** Estado global de la aplicación. */
  state: State;
  /** Series completadas en la sesión en vivo. */
  liveCount: number;
  /** Ejercicios con series marcadas en `Registrar hecho`. */
  draftCount: number;
  /** Indica si hay cambios locales sin sincronizar. */
  unsynced: boolean;
  /** Última rutina visitada para el acceso rápido `Rutinas`. */
  lastRoutine: DayName;
  /** Última subpestaña de análisis visitada. */
  lastAnalytics: string;
  /** Marca temporal objetivo del descanso activo. */
  restUntil?: number;
  /** Segundos restantes cuando el descanso está en pausa. */
  restPausedRemSec?: number;
  /** Duración objetivo del descanso activo en segundos. */
  targetRestSec?: number;
  /** Indica si hay un modal abierto (desactiva el compactado automático). */
  hasAnyModal: boolean;
  /** Inicia directamente una rutina o sesión libre desde el menú rápido de `Entrenar`. */
  onStartWorkout: (day: string) => void;
  /** Abre el asistente inicial cuando el usuario aún no tiene rutinas. */
  onOpenWizard?: () => void;
  /** Navega a la pestaña seleccionada. */
  onSelectTab: (tab: string) => void;
  /** Navega a una subpestaña concreta de `Planificación`. */
  onSelectPlanTab: (tab: PlanTab) => void;
  /** Abre el modal de creación de rutina nueva. */
  onNewRoutine: () => void;
  /** Inicia sesión en la nube con Google. */
  onCloudLogin: () => void;
  /** Contenedor principal de la vista activa; se mantiene intacto durante el scroll móvil. */
  children: ComponentChildren;
}

/**
 * Aísla el estado reactivo del scroll móvil (`compact` y `titlePromoted`) para que
 * `AppShell` y la vista activa no se re-rendericen al desplazarse por la página.
 */
export function MobileChromeLayout({
  state,
  liveCount,
  draftCount,
  unsynced,
  lastRoutine,
  lastAnalytics,
  restUntil,
  restPausedRemSec,
  targetRestSec,
  hasAnyModal,
  onStartWorkout,
  onOpenWizard,
  onSelectTab,
  onSelectPlanTab,
  onNewRoutine,
  onCloudLogin,
  children,
}: MobileChromeLayoutProps) {
  const hasHomeHero = state.tab === 'home' && (state.strength.length > 0 || state.cardio.length > 0);
  const scrollChrome = useMobileScrollChrome({
    disabled: state.tab === 'workout' || hasAnyModal,
    resetKey: `${state.tab}:${state.planTab ?? ''}`,
  });

  return (
    <>
      <MobileHeader
        state={state}
        unsynced={unsynced}
        compact={scrollChrome.compact}
        collapsibleTitle={hasHomeHero}
        titlePromoted={scrollChrome.titlePromoted}
        onSelectTab={onSelectTab}
        onSelectPlanTab={onSelectPlanTab}
        onNewRoutine={onNewRoutine}
        onCloudLogin={onCloudLogin}
      />
      {children}
      <MobileBottomNav
        state={state}
        liveCount={liveCount}
        draftCount={draftCount}
        lastRoutine={lastRoutine}
        lastAnalytics={lastAnalytics}
        restUntil={restUntil}
        restPausedRemSec={restPausedRemSec}
        targetRestSec={targetRestSec}
        compact={scrollChrome.compact}
        onStartWorkout={onStartWorkout}
        onOpenWizard={onOpenWizard}
        onSelectTab={onSelectTab}
        onSelectPlanTab={onSelectPlanTab}
      />
    </>
  );
}
