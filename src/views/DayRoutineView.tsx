import { useMemo, useState } from 'preact/hooks';
import { Collapsible } from '../components/common/Collapsible';
import { Icon } from '../components/common/Icon';
import { DayMasterList } from '../components/day/DayMasterList';
import { DayRoutineHeader } from '../components/day/DayRoutineHeader';
import { PlanSidebarWidgets } from '../components/plan/PlanSidebarWidgets';
import { ROUTINE_TEMPLATES } from '../lib/seed';
import { buildDayRoutineViewModel } from '../store/daySelectors';
import { useAppStore } from '../store/appStore';
import type { DayName } from '../types';
import type { State } from '../ui/shared';

interface DayRoutineViewProps {
  /** Identificador de la rutina a mostrar (`Push`, `Pull`, personalizada…). */
  day: DayName;
  /** Estado explícito opcional para renderizado SSR en tests. */
  state?: State;
}

/**
 * Vista unificada de rutina: progreso por ejercicio, edición detallada en modal, opciones de día y volumen semanal.
 */
export function DayRoutineView({ day, state: propState }: DayRoutineViewProps) {
  const { state: storeState, plan, analytics, openSessionDetail, openFixedNote } = useAppStore();
  const state = propState ?? storeState;
  const [tplOpen, setTplOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [showTrend, setShowTrend] = useState(false);
  const vm = useMemo(
    () => buildDayRoutineViewModel(state, day, { showTrend }),
    [state.analysis, state.settings, state.sel, state.dayExtra, state.ranges, state.customRanges, day, showTrend],
  );
  const routineRows = state.settings.routines[day] ?? [];

  const templatesPanel = (
    <Collapsible open={tplOpen}>
      <div class="rounded-2xl border border-white/10 bg-cardDark p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-white">Aplicar plantilla base</span>
          <button type="button" aria-label="Cerrar plantillas" class="icon-btn" onClick={() => setTplOpen(false)}>
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </div>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(ROUTINE_TEMPLATES).map(([key, tpl]) => (
            <button
              key={key}
              type="button"
              class="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-left hover:border-electricBlue/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={() => {
                setTplOpen(false);
                void plan.applyTemplate(key);
              }}
            >
              <div class="text-xs font-bold text-white">{tpl.label}</div>
              <p class="mt-0.5 text-[11px] text-gray-400 leading-snug">{tpl.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </Collapsible>
  );

  const header = (
    <div data-tour="routine-header">
      <DayRoutineHeader
        day={day}
        dayColor={vm.dayColor}
        sessCount={vm.sess.length}
        lastSess={vm.lastS}
        bounds={vm.bounds}
        hasFilter={vm.hasFilter}
        customRange={state.customRanges?.[day]}
        unmappedCount={state.analysis.unmapped.length}
        tplOpen={tplOpen}
        simOpen={simOpen}
        showingExtra={vm.showingExtra}
        primaryCount={vm.primary.length}
        extraCount={vm.extraAll.length}
        onInspectLastSession={vm.lastS ? () => openSessionDetail(vm.lastS!.id) : undefined}
        onOpenAllSessions={vm.sess.length > 0 ? () => analytics.openSessionsForRoutine(day) : undefined}
        onOpenUnmapped={plan.openUnmapped}
        onAddExercise={() => plan.openRoutineExercisePicker(day)}
        onToggleTemplates={() => setTplOpen((v) => !v)}
        onNewRoutine={plan.openRoutineModalNew}
        onEditRoutine={() => plan.openRoutineModalEdit(day)}
        onToggleSim={() => setSimOpen((v) => !v)}
        onOpenCatalog={() => plan.openPlanTab('exercises')}
        onDeleteRoutine={() => void plan.removeRoutineDay(day)}
        onOpenLog={() => plan.openLog(day)}
        onStartWorkout={() => plan.startWorkout(day)}
        onSetScope={(s) => plan.setDayScope(day, s)}
        onSelectRange={(k) => plan.setRange(day, k)}
        onChangeFrom={(val) => plan.setCustomRangeDate(day, 'from', val)}
        onChangeTo={(val) => plan.setCustomRangeDate(day, 'to', val)}
      />
    </div>
  );

  if (vm.isEmpty) {
    return (
      <div class="space-y-4">
        {header}
        <div class="card flex flex-wrap items-center justify-between gap-3 text-sm text-gray-300">
          <p>Esta rutina aún no tiene ejercicios asignados.</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-primary-sm" onClick={() => plan.openRoutineExercisePicker(day)}>+ Añadir ejercicio</button>
            <button type="button" class="btn-sm" onClick={() => setTplOpen((v) => !v)}>{tplOpen ? 'Ocultar plantillas' : 'Plantillas'}</button>
            <button type="button" class="btn-sm whitespace-nowrap" onClick={() => plan.startWorkout(day)}>
              <Icon name="play" className="h-3.5 w-3.5" /> Iniciar {day}
            </button>
          </div>
        </div>
        {templatesPanel}
      </div>
    );
  }

  return (
    <div class="space-y-5">
      {header}

      {templatesPanel}

      <Collapsible open={simOpen}>
        <PlanSidebarWidgets state={state} inline />
      </Collapsible>

      <div>
        <DayMasterList
          day={day}
          exercises={vm.visibleList}
          routineRows={routineRows}
          desktopCur={vm.desktopCur}
          mobileCur={vm.mobileCur}
          desktopEx={vm.desktopEx}
          desktopChartCfg={vm.desktopChartCfg}
          desktopCanTrend={vm.desktopCanTrend}
          mobileChartCfg={vm.mobileChartCfg}
          mobileCanTrend={vm.mobileCanTrend}
          showTrend={showTrend}
          onToggleTrend={() => setShowTrend((v) => !v)}
          rangeLabel={vm.rangeLabel}
          aiDate={state.settings.ai?.date}
          userNotes={state.settings.notes}
          aiFor={vm.aiFor}
          onSelectEx={(name) => plan.selectDayEx(day, name)}
          onStartWorkout={() => plan.startWorkout(day)}
          onEditNote={openFixedNote}
          onEditRoutineEx={(idx) => plan.openRoutineExerciseModal(day, idx)}
          onAddToRoutine={(name) => {
          if (vm.primary.length === 0 && vm.extraAll.length > 1) plan.setDayScope(day, 'extra');
          void plan.quickAddToRoutine(day, name);
        }}
        />
      </div>
    </div>
  );
}
