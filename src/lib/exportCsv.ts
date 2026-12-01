import type { Settings, StrengthRow } from '../types';
import { resolveName } from './analysis';

const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const CSV_HEADER = 'Fecha,Rutina,Ejercicio,Serie,Tipo,Peso (kg),Reps,RIR,Descanso (s),Duración (min),FC media,Nota';

function csvCell(value: string | number | undefined): string {
  if (value == null || value === '') return '';
  let text = String(value);
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Serializa el historial de fuerza a CSV compatible con Excel (BOM UTF-8 y una fila por serie).
 *
 * @param strength - Filas de fuerza registradas.
 * @param settings - Ajustes del usuario para resolver nombres personalizados o unificados.
 * @returns Contenido CSV con BOM UTF-8 y saltos de línea CRLF.
 */
export function exportStrengthCsv(strength: StrengthRow[], settings: Settings): string {
  const sorted = [...strength].sort(
    (a, b) => a.date.localeCompare(b.date) || a.ts - b.ts || a.id.localeCompare(b.id),
  );
  const lines: string[] = [CSV_HEADER];

  for (const row of sorted) {
    const exName = resolveName(row.ref, settings);
    const durMin = row.durMin != null ? Math.round(row.durMin * 10) / 10 : undefined;
    const avgHr = row.avgHr != null ? Math.round(row.avgHr) : undefined;
    row.sets.forEach((set, idx) => {
      lines.push(
        [
          csvCell(row.date),
          csvCell(row.day),
          csvCell(exName),
          csvCell(idx + 1),
          csvCell(set.kind ?? 'S'),
          csvCell(set.w),
          csvCell(set.r),
          csvCell(set.rir),
          csvCell(set.restSec),
          csvCell(durMin),
          csvCell(avgHr),
          csvCell(row.note),
        ].join(','),
      );
    });
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
