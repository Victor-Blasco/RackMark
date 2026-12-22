import { RANGES, type RangeKey } from '../../store/types';
import { Collapsible } from './Collapsible';
import { DateInput } from './DateInput';
import { ListboxSelect } from './ListboxSelect';
import { SegmentedControl } from './SegmentedControl';

interface RangePickerProps {
  /** Rango actualmente seleccionado. */
  active: RangeKey;
  /** Fechas inicio/fin personalizadas cuando `active === 'Custom'`. */
  custom?: { from?: string; to?: string };
  /** Selecciona uno de los rangos predefinidos o `'Custom'`. */
  onSelectRange?: (key: RangeKey) => void;
  /** Actualiza la fecha `Desde` del rango personalizado. */
  onChangeFrom?: (date: string) => void;
  /** Actualiza la fecha `Hasta` del rango personalizado. */
  onChangeTo?: (date: string) => void;
}

const RANGE_OPTIONS = RANGES.map((r) => ({ id: r.key, label: r.label }));
const RANGE_LONG_LABELS: Record<RangeKey, string> = {
  '1M': 'Último mes (1M)',
  '3M': '3 meses (3M)',
  '6M': '6 meses (6M)',
  '1A': '1 año (1A)',
  Todo: 'Todo el histórico',
  Custom: 'Fechas personalizadas',
};
const RANGE_LISTBOX_OPTIONS = RANGES.map((r) => ({ id: r.key, label: RANGE_LONG_LABELS[r.key] }));

/**
 * Selector temporal unificado (`1M`, `3M`, `6M`, `1A`, `Todo` o fechas personalizadas):
 * compacto con popover *top-layer* en móvil y barra de botones completa en `sm:`+.
 */
export function RangePicker({
  active,
  custom,
  onSelectRange,
  onChangeFrom,
  onChangeTo,
}: RangePickerProps) {
  return (
    <div class="contents">
      <div class="sm:hidden shrink-0">
        <ListboxSelect
          options={RANGE_LISTBOX_OPTIONS}
          value={active}
          ariaLabel="Filtro temporal"
          triggerLabel={RANGES.find((r) => r.key === active)?.label ?? active}
          icon="calendar"
          align="end"
          onChange={(key) => onSelectRange?.(key)}
        />
      </div>

      <SegmentedControl
        options={RANGE_OPTIONS}
        value={active}
        ariaLabel="Filtro temporal"
        className="hidden sm:inline-flex flex-wrap rounded-xl border border-white/10 bg-gray-900/70 p-1 gap-0.5"
        buttonClassName="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-2.5 py-1 text-xs"
        onChange={(key) => onSelectRange?.(key)}
      />

      <Collapsible open={active === 'Custom'} className="basis-full">
        <div class="grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-end items-center gap-2 rounded-xl border border-white/10 bg-gray-900/70 p-2.5 text-xs">
          <label class="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 min-w-0 text-gray-400">
            <span>Desde</span>
            <DateInput
              name="range-from"
              value={custom?.from ?? ''}
              ariaLabel="Fecha de inicio"
              className="w-full sm:w-auto min-w-0"
              inputClassName="py-1 px-2"
              onChange={(val) => onChangeFrom?.(val)}
            />
          </label>
          <label class="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 min-w-0 text-gray-400">
            <span>Hasta</span>
            <DateInput
              name="range-to"
              value={custom?.to ?? ''}
              ariaLabel="Fecha de fin"
              className="w-full sm:w-auto min-w-0"
              inputClassName="py-1 px-2"
              onChange={(val) => onChangeTo?.(val)}
            />
          </label>
        </div>
      </Collapsible>
    </div>
  );
}
