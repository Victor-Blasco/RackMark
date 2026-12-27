import { useEffect, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { t } from '../../i18n';
import { getTourSteps } from '../../store/tourSteps';
import { Icon } from '../common/Icon';

interface AppTourOverlayProps {
  /** Índice base 0 del paso actualmente mostrado. */
  stepIdx: number;
  /** Retrocede al paso anterior. */
  onPrev: () => void;
  /** Avanza al paso siguiente o finaliza en el último. */
  onNext: () => void;
  /** Omite el tutorial en cualquier momento y devuelve al origen. */
  onSkip: () => void;
}

interface SpotRect {
  top: number;
  left: number;
  width: number;
  height: number;
  vw: number;
  vh: number;
}

const PAD = 8;
const EDGE = 8;
const GAP = 12;
const MARGIN = 16;
const CARD_MIN_H = 210;
const CARD_DOCK_H = 232;
const MOBILE_MAX_W = 640;
const mobileNavSelector = () => `nav[aria-label="${t('nav.mobileAria')}"]`;

interface TourLayout {
  spot: SpotRect;
  card: Record<string, string>;
}

/** Altura visible de la barra inferior móvil (0 en escritorio, donde está oculta). */
function getBottomNavHeight(): number {
  return document.querySelector<HTMLElement>(mobileNavSelector())?.getBoundingClientRect().height ?? 0;
}

/**
 * Calcula el recorte del spotlight y la posición del tooltip sin tapar el objetivo ni la barra inferior.
 * En móvil el tooltip ocupa el ancho completo con margen `MARGIN`; si no cabe junto al objetivo, se acopla
 * sobre la barra inferior y el spotlight se acorta para no quedar bajo el tooltip.
 */
function computeLayout(r: DOMRect, vw: number, vh: number, navH: number): TourLayout | null {
  if (r.width <= 0 || r.height <= 0) return null;
  const bottomLimit = vh - navH - EDGE;
  const top = Math.max(EDGE, Math.round(r.top - PAD));
  const left = Math.max(EDGE, Math.round(r.left - PAD));
  const right = Math.min(vw - EDGE, Math.round(r.right + PAD));
  const bottom = Math.min(bottomLimit, Math.round(r.bottom + PAD));
  if (right <= left || bottom <= top) return null;
  const spot: SpotRect = { top, left, width: right - left, height: bottom - top, vw, vh };

  const cardW = Math.min(vw - 2 * MARGIN, 384);
  const x: Record<string, string> = vw < MOBILE_MAX_W
    ? { left: `${MARGIN}px`, right: `${MARGIN}px` }
    : { left: `${Math.max(MARGIN, Math.min(left, vw - cardW - MARGIN))}px` };

  if (bottomLimit - bottom - GAP >= CARD_MIN_H) return { spot, card: { top: `${bottom + GAP}px`, ...x } };
  if (top - GAP - EDGE >= CARD_MIN_H) return { spot, card: { bottom: `${vh - top + GAP}px`, ...x } };

  const height = Math.max(48, Math.min(spot.height, bottomLimit - CARD_DOCK_H - GAP - top));
  return { spot: { ...spot, height }, card: { bottom: `${navH + MARGIN}px`, ...x } };
}

/**
 * Superposición guiada con recorte SVG redondeado, velo suave y tarjeta flotante accesible.
 */
export function AppTourOverlay({ stepIdx, onPrev, onNext, onSkip }: AppTourOverlayProps) {
  const steps = getTourSteps();
  const step = steps[stepIdx] ?? steps[0];
  const total = steps.length;
  const isFirst = stepIdx <= 0;
  const isLast = stepIdx >= total - 1;

  const dialogRef = useRef<HTMLDivElement>(null);
  const scrolledStepRef = useRef<string | null>(null);
  const [layout, setLayout] = useState<TourLayout | null>(null);

  useFocusTrap(dialogRef, true, onSkip);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    scrolledStepRef.current = null;
    setLayout(null);

    let ro: ResizeObserver | undefined;
    let raf = 0;

    const updateRect = () => {
      const el = document.querySelector<HTMLElement>(step.selector);
      if (!el) return false;
      if (scrolledStepRef.current !== step.id) {
        scrolledStepRef.current = step.id;
        const raw = el.getBoundingClientRect();
        const visibleH = window.innerHeight - getBottomNavHeight();
        if (raw.top < MARGIN || raw.bottom > visibleH - MARGIN) {
          el.scrollIntoView?.({ block: raw.height > visibleH - CARD_DOCK_H ? 'start' : 'nearest', behavior: 'auto' });
        }
        if (!ro && typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => updateRect());
          ro.observe(el);
        }
      }
      const next = computeLayout(
        el.getBoundingClientRect(),
        window.innerWidth,
        window.innerHeight,
        getBottomNavHeight(),
      );
      setLayout((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      return true;
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { updateRect(); });
    };

    const foundNow = updateRect();
    const settleTimer = window.setTimeout(scheduleMeasure, 150);
    const mo = !foundNow && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (updateRect()) mo?.disconnect();
        })
      : undefined;
    if (mo) mo.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
    };
  }, [step.id, step.selector]);

  const rect = layout?.spot;
  const cardStyle = layout?.card ?? { top: '24%', left: `${MARGIN}px`, right: `${MARGIN}px`, marginInline: 'auto' };
  const progressPct = Math.round(((stepIdx + 1) / total) * 100);

  return (
    <div id="app-tour-overlay" class="fixed inset-0 z-[60]">
      {rect ? (
        <>
          <svg aria-hidden="true" class="fixed inset-0 h-full w-full pointer-events-auto">
            <defs>
              <mask id="tour-spotlight-mask">
                <rect width="100%" height="100%" fill="white" />
                <rect
                  x={rect.left}
                  y={rect.top}
                  width={rect.width}
                  height={rect.height}
                  rx={16}
                  ry={16}
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              width="100%"
              height="100%"
              fill="rgba(0, 0, 0, 0.45)"
              mask="url(#tour-spotlight-mask)"
            />
          </svg>
          <div
            aria-hidden="true"
            class="fixed bg-transparent pointer-events-auto"
            style={{ top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` }}
          />
          <div
            key={step.id}
            aria-hidden="true"
            class="fixed rounded-2xl border-2 border-electricBlue/85 shadow-lg pointer-events-none popover-in"
            style={{ top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` }}
          />
        </>
      ) : (
        <div aria-hidden="true" class="fixed inset-0 bg-black/45" />
      )}

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tourStepTitle"
        aria-describedby="tourStepBody"
        style={cardStyle}
        class="fixed z-10 w-[calc(100vw-2rem)] sm:w-96 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-line-strong bg-modalDark p-4 sm:p-5 shadow-2xl popover-in space-y-3"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wide text-accent-text tabular-nums">
            {t('tour.stepCounter', { step: stepIdx + 1, total })}
          </span>
          <button
            type="button"
            class="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-gray-300 hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onSkip}
          >
            {t('tour.skip')} <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </div>

        <div class="h-1 w-full overflow-hidden rounded-full bg-subtle-hover" aria-hidden="true">
          <div
            class="h-full w-full origin-left rounded-full bg-electricBlue transition-transform duration-200 motion-reduce:transition-none"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>

        <div class="space-y-1.5">
          <h2 id="tourStepTitle" class="text-base font-extrabold text-ink leading-snug">{step.title}</h2>
          <p id="tourStepBody" class="text-xs sm:text-sm text-gray-300 leading-relaxed">{step.body}</p>
        </div>

        <div class="flex items-center justify-between gap-2 border-t border-line pt-3">
          {!isFirst ? (
            <button type="button" class="btn min-h-[44px]" onClick={onPrev}>
              {t('tour.prev')}
            </button>
          ) : (
            <span />
          )}
          <button type="button" class="btn-primary min-h-[44px]" onClick={onNext}>
            {isLast ? t('tour.finish') : t('tour.next')}
          </button>
        </div>
      </div>
    </div>
  );
}
