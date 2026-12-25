/** Leyenda resumida de los estados automáticos de progresión en fuerza. */
export const STATUS_LEGEND: ReadonlyArray<{ label: string; dot: string; desc: string }> = [
  { label: 'Subir carga', dot: 'bg-emeraldGreen', desc: 'Completaste todas las series×reps objetivo: toca subir +2,5 kg (menos de 80 kg) o +5 kg (desde 80 kg).' },
  { label: 'Progresando', dot: 'bg-emeraldGreen', desc: 'Subiste peso o repeticiones respecto a la sesión comparable anterior.' },
  { label: 'Récord personal', dot: 'bg-electricBlue', desc: 'Mejor marca histórica comparable de fuerza estimada o repeticiones.' },
  { label: 'Consolidando', dot: 'bg-amberGold', desc: 'Aún faltan repeticiones para completar el objetivo con este peso, sin estancamiento.' },
  { label: 'Cambio de carga', dot: 'bg-amberGold', desc: 'Peso fuera del rango 60%–160% previo (p. ej., cambio de máquina o unidad).' },
  { label: 'Estancado / Ajustar', dot: 'bg-coralRed', desc: '4 sesiones seguidas al mismo peso sin subir reps, o media >3 reps bajo objetivo.' },
];
