import { useEffect, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { TOUR_STEPS } from '../../store/tourSteps';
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

const PAD = 6;

function clampRectToViewport(r: DOMRect, vw: number, vh: number): SpotRect | null {
  if (r.width <= 0 || r.height <= 0) return null;
  const top = Math.max(4, Math.round(r.top - PAD));
  const left = Math.max(4, Math.round(r.left - PAD));
  const right = Math.min(vw - 4, Math.round(r.right + PAD));
  const bottom = Math.min(vh - 4, Math.round(r.bottom + PAD));
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  if (width === 0 || height === 0) return null;
  return { top, left, width, height, vw, vh };
}

function computeCardStyle(rect: SpotRect | null): Record<string, string> {
  if (!rect) {
    return { top: '24%', left: '16px', right: '16px', marginInline: 'auto' };
  }
  const gap = 12;
  const cardW = Math.min(rect.vw - 32, 384);
  const left = rect.vw < 480 ? 16 : Math.max(16, Math.min(rect.left, rect.vw - cardW - 16));
  const bottomEdge = rect.top + rect.height;
  const spaceBelow = rect.vh - bottomEdge - gap - 12;
  const spaceAbove = rect.top - gap - 12;

  if (spaceBelow >= 210) {
    return { top: `${bottomEdge + gap}px`, left: `${left}px` };
  }
  if (spaceAbove >= 210) {
    return { bottom: `${rect.vh - rect.top + gap}px`, left: `${left}px` };
  }
  const centerLeft = Math.max(16, Math.round((rect.vw - cardW) / 2));
  return { bottom: '16px', left: `${centerLeft}px` };
}

/**
 * Superposición guiada con recorte SVG redondeado, velo suave y tarjeta flotante accesible.
 */
export function AppTourOverlay({ stepIdx, onPrev, onNext, onSkip }: AppTourOverlayProps) {
  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];
  const total = TOUR_STEPS.length;
  const isFirst = stepIdx <= 0;
  const isLast = stepIdx >= total - 1;

  const dialogRef = useRef<HTMLDivElement>(null);
  const scrolledStepRef = useRef<string | null>(null);
  const [rect, setRect] = useState<SpotRect | null>(null);

  useFocusTrap(dialogRef, true, onSkip);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    scrolledStepRef.current = null;
    setRect(null);

    let ro: ResizeObserver | undefined;
    let raf = 0;

    const updateRect = () => {
      const el = document.querySelector<HTMLElement>(step.selector);
      if (!el) return false;
      if (scrolledStepRef.current !== step.id) {
        scrolledStepRef.current = step.id;
        const raw = el.getBoundingClientRect();
        if (raw.top < 16 || raw.bottom > window.innerHeight - 16) {
          el.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
        }
        if (!ro && typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => updateRect());
          ro.observe(el);
        }
      }
      const next = clampRectToViewport(el.getBoundingClientRect(), window.innerWidth, window.innerHeight);
      setRect((prev) => {
        if (!next && !prev) return prev;
        if (
          next &&
          prev &&
          prev.top === next.top &&
          prev.left === next.left &&
          prev.width === next.width &&
          prev.height === next.height &&
          prev.vw === next.vw &&
          prev.vh === next.vh
        ) {
          return prev;
        }
        return next;
      });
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

  const cardStyle = computeCardStyle(rect);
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
        class="fixed z-10 w-[min(calc(100vw-2rem),24rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-white/15 bg-modalDark p-4 sm:p-5 shadow-2xl popover-in space-y-3"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wide text-blue-300 tabular-nums">
            Paso {stepIdx + 1} de {total}
          </span>
          <button
            type="button"
            class="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-gray-300 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onSkip}
          >
            Omitir <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </div>

        <div class="h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div class="h-full rounded-full bg-electricBlue transition-all duration-200 motion-reduce:transition-none" style={{ width: `${progressPct}%` }} />
        </div>

        <div class="space-y-1.5">
          <h2 id="tourStepTitle" class="text-base font-extrabold text-white leading-snug">{step.title}</h2>
          <p id="tourStepBody" class="text-xs sm:text-sm text-gray-300 leading-relaxed">{step.body}</p>
        </div>

        <div class="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
          {!isFirst ? (
            <button type="button" class="btn min-h-[44px]" onClick={onPrev}>
              ← Anterior
            </button>
          ) : (
            <span />
          )}
          <button type="button" class="btn-primary min-h-[44px]" onClick={onNext}>
            {isLast ? 'Empezar a entrenar' : 'Siguiente →'}
          </button>
        </div>
      </div>
    </div>
  );
}
