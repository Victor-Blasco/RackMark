import { t } from '../../i18n';
import { Icon } from './Icon';

interface PaginatedResult<T> {
  /** Elementos correspondientes a la página visible. */
  slice: T[];
  /** Página efectiva acotada al rango `[1, totalPages]`. */
  page: number;
  /** Número total de páginas. */
  totalPages: number;
  /** Índice 1-based del primer elemento mostrado. */
  from: number;
  /** Índice 1-based del último elemento mostrado. */
  to: number;
}

/**
 * Recorta una colección a la página solicitada, acotando índices fuera de rango.
 */
export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): PaginatedResult<T> {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  const slice = items.slice(start, start + safeSize);
  return {
    slice,
    page: safePage,
    totalPages,
    from: items.length ? start + 1 : 0,
    to: start + slice.length,
  };
}

function buildPageTokens(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const tokens: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) tokens.push('ellipsis');
  for (let p = left; p <= right; p++) tokens.push(p);
  if (right < total - 1) tokens.push('ellipsis');
  tokens.push(total);
  return tokens;
}

interface PaginationProps {
  /** Página activa (1-indexed). */
  page: number;
  /** Número total de registros sin paginar. */
  totalItems: number;
  /** Registros mostrados por página. */
  pageSize: number;
  /** Callback al seleccionar una página nueva. */
  onPageChange: (page: number) => void;
  /** Etiqueta accesible para el elemento `<nav>`. */
  ariaLabel?: string;
}

/**
 * Paginación compacta y accesible con rango visible tabular, controles de 44 px en móvil
 * y ocultación automática cuando el listado cabe en una sola página.
 */
export function Pagination({
  page,
  totalItems,
  pageSize,
  onPageChange,
  ariaLabel,
}: PaginationProps) {
  const { page: safePage, totalPages, from, to } = paginateItems(
    Array.from({ length: totalItems }),
    page,
    pageSize,
  );
  if (totalPages <= 1) return null;

  const tokens = buildPageTokens(safePage, totalPages);
  const navBtnCls =
    'inline-flex min-h-[44px] sm:min-h-[34px] items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs font-semibold text-gray-200 transition-colors hover:border-white/25 hover:text-white disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

  return (
    <nav
      aria-label={ariaLabel ?? t('ui.paginationAria')}
      class="flex flex-wrap items-center justify-between gap-2 pt-2"
    >
      <span class="text-xs text-gray-400 tabular-nums">
        {t('ui.paginationRange', { from, to, total: totalItems })}
      </span>

      <div class="flex items-center gap-1">
        <button
          type="button"
          class={navBtnCls}
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <Icon name="caretLeft" className="h-3.5 w-3.5" />
          <span class="sr-only sm:not-sr-only">{t('ui.prevPage')}</span>
        </button>

        <div class="flex items-center gap-1">
          {tokens.map((tok, idx) =>
            tok === 'ellipsis' ? (
              <span key={`e-${idx}`} aria-hidden="true" class="px-1 text-xs text-gray-400">
                …
              </span>
            ) : (
              <button
                key={tok}
                type="button"
                aria-label={t('ui.pageN', { n: tok })}
                aria-current={tok === safePage ? 'page' : undefined}
                class={`inline-flex min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] items-center justify-center rounded-xl border px-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${
                  tok === safePage
                    ? 'border-electricBlue bg-electricBlue/20 text-blue-200 font-bold'
                    : 'border-transparent text-gray-300 hover:border-white/15 hover:text-white'
                } ${totalPages > 3 && tok !== safePage && tok !== 1 && tok !== totalPages ? 'hidden sm:inline-flex' : ''}`}
                onClick={() => onPageChange(tok)}
              >
                {tok}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          class={navBtnCls}
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          <span class="sr-only sm:not-sr-only">{t('ui.nextPage')}</span>
          <Icon name="caretRight" className="h-3.5 w-3.5" />
        </button>
      </div>
    </nav>
  );
}
