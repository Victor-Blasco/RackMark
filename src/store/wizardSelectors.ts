import { t } from '../i18n';
import type { AiTone, ExperienceLevel, Settings, TrainingGoal } from '../types';
import type { State } from '../ui/shared';

/** Borrador paso a paso del asistente de configuración inicial. */
export interface WizardDraft {
  step: 1 | 2;
  sex: 'hombre' | 'mujer' | '';
  age: string;
  height: string;
  weight: string;
  bf: string;
  waist: string;
  goal: TrainingGoal;
  experience: ExperienceLevel;
  daysPerWeek: 2 | 3 | 4 | 5 | 6;
  templateKey: string;
  aiTone: AiTone;
  anim?: 'open' | 'next' | 'prev';
  error?: string;
}

export const WIZARD_GOALS: { id: TrainingGoal; label: string; desc: string }[] = [
  { id: 'bulk', label: 'Ganar músculo', desc: 'Priorizar hipertrofia y subir cargas progresivamente.' },
  { id: 'cut', label: 'Definición', desc: 'Mantener tu fuerza mientras reduces grasa corporal.' },
  { id: 'recomp', label: 'Recomposición', desc: 'Ganar músculo y perder grasa de forma progresiva.' },
  { id: 'strength', label: 'Fuerza máxima', desc: 'Prioridad en levantar más peso en tus básicos.' },
];

export const WIZARD_EXPERIENCES: { id: ExperienceLevel; label: string; sub: string }[] = [
  { id: 'beginner', label: 'Principiante', sub: '< 1 año entrenando' },
  { id: 'intermediate', label: 'Intermedio', sub: '1 – 3 años' },
  { id: 'advanced', label: 'Avanzado', sub: '+3 años' },
];

export const WIZARD_DAYS_OPTIONS: (2 | 3 | 4 | 5 | 6)[] = [2, 3, 4, 5, 6];

export const WIZARD_TONES: { id: AiTone; label: string; desc: string }[] = [
  { id: 'simple', label: 'Sencillo y directo', desc: 'Sin tecnicismos: pasos claros para entrenar y ajustar pesos.' },
  { id: 'technical', label: 'Técnico y detallado', desc: 'Incluye métricas detalladas de fuerza máxima, recuperación y volumen semanal.' },
];

/** Devuelve los objetivos del asistente traducidos según el idioma activo. */
export function getWizardGoals(): { id: TrainingGoal; label: string; desc: string }[] {
  return [
    { id: 'bulk', label: t('wizard.goalBulkLabel'), desc: t('wizard.goalBulkDesc') },
    { id: 'cut', label: t('wizard.goalCutLabel'), desc: t('wizard.goalCutDesc') },
    { id: 'recomp', label: t('wizard.goalRecompLabel'), desc: t('wizard.goalRecompDesc') },
    { id: 'strength', label: t('wizard.goalStrengthLabel'), desc: t('wizard.goalStrengthDesc') },
  ];
}

/** Devuelve los niveles de experiencia del asistente traducidos según el idioma activo. */
export function getWizardExperiences(): { id: ExperienceLevel; label: string; sub: string }[] {
  return [
    { id: 'beginner', label: t('wizard.expBeginnerLabel'), sub: t('wizard.expBeginnerSub') },
    { id: 'intermediate', label: t('wizard.expIntermediateLabel'), sub: t('wizard.expIntermediateSub') },
    { id: 'advanced', label: t('wizard.expAdvancedLabel'), sub: t('wizard.expAdvancedSub') },
  ];
}

/** Devuelve los tonos de informe IA del asistente traducidos según el idioma activo. */
export function getWizardTones(): { id: AiTone; label: string; desc: string }[] {
  return [
    { id: 'simple', label: t('wizard.toneSimpleLabel'), desc: t('wizard.toneSimpleDesc') },
    { id: 'technical', label: t('wizard.toneTechnicalLabel'), desc: t('wizard.toneTechnicalDesc') },
  ];
}

/** Devuelve la plantilla inicial recomendada según los días semanales y el nivel del atleta. */
export function recommendTemplate(daysPerWeek: number, experience: ExperienceLevel): string {
  if (daysPerWeek <= 2) return 'fullBody';
  if (daysPerWeek === 3) return experience === 'beginner' ? 'fullBody' : 'ppl';
  if (daysPerWeek === 4) return 'upperLower';
  return 'ppl';
}

/** Devuelve el nombre de fase nutricional/entrenamiento asociado al objetivo. */
export function goalPhaseName(goal: TrainingGoal): string {
  const names: Record<TrainingGoal, string> = {
    bulk: t('plan.quickPhaseBulk'),
    cut: t('plan.quickPhaseCut'),
    recomp: t('plan.quickPhaseMaint'),
    strength: t('plan.quickPhaseStrength'),
  };
  return names[goal];
}

/** Devuelve el ajuste calórico por defecto (kcal) para la calculadora Katch-McArdle. */
export function goalCalorieDelta(goal: TrainingGoal): string {
  const deltas: Record<TrainingGoal, string> = {
    bulk: '225',
    cut: '-350',
    recomp: '0',
    strength: '225',
  };
  return deltas[goal];
}

/** Devuelve el factor de actividad física estimado para la calculadora nutricional según días/semana. */
export function daysActivityFactor(daysPerWeek: number): string {
  if (daysPerWeek <= 3) return '1.55';
  if (daysPerWeek <= 5) return '1.65';
  return '1.75';
}

const latestMeasureValue = (state: State, key: 'weight' | 'bf' | 'waist'): string => {
  for (let i = state.measures.length - 1; i >= 0; i--) {
    const v = state.measures[i]?.[key];
    if (v != null && Number.isFinite(v)) return String(v);
  }
  return '';
};

/**
 * Crea un borrador inicial del asistente a partir del perfil actual y la última medición.
 *
 * @param state - Estado global de la aplicación.
 * @returns Estado inicial del paso 1 del wizard.
 */
export function createWizardDraft(state: State): WizardDraft {
  const p = state.settings.profile;
  const experience: ExperienceLevel = p.experience ?? 'intermediate';
  const rawDays = p.daysPerWeek;
  const daysPerWeek: 2 | 3 | 4 | 5 | 6 =
    rawDays === 2 || rawDays === 3 || rawDays === 4 || rawDays === 5 || rawDays === 6 ? rawDays : 4;
  const hasExisting = Boolean(state.settings.onboardingCompleted || state.strength.length > 0);
  const hasRoutines = Object.keys(state.settings.routines).length > 0;
  return {
    step: 1,
    sex: p.sex === 'mujer' ? 'mujer' : p.sex === 'hombre' ? 'hombre' : '',
    age: p.age ? String(p.age) : '',
    height: p.height ? String(p.height) : '',
    weight: latestMeasureValue(state, 'weight'),
    bf: latestMeasureValue(state, 'bf'),
    waist: latestMeasureValue(state, 'waist'),
    goal: p.goal ?? 'bulk',
    experience,
    daysPerWeek,
    templateKey: hasExisting ? (hasRoutines ? 'keep' : 'none') : recommendTemplate(daysPerWeek, experience),
    aiTone: state.settings.onboardingCompleted ? (state.settings.aiTone ?? 'simple') : 'simple',
    anim: 'open',
  };
}

/** Calcula las fases de entrenamiento resultantes al completar el asistente inicial. */
export function resolveWizardPhases(
  phases: Settings['phases'],
  wasOnboarded: boolean,
  hasStrength: boolean,
  phaseName: string,
  today: string,
): Settings['phases'] {
  if (!wasOnboarded && !hasStrength && phases.length === 0) return [{ name: phaseName, start: today }];
  if (phases.some((p) => p.start === today)) {
    return phases.map((p) => (p.start === today ? { ...p, name: phaseName } : p));
  }
  return [...phases, { name: phaseName, start: today }];
}
