import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from './Icon';

interface CopyButtonProps {
  /** Devuelve el texto plano a copiar al portapapeles. */
  getText: () => string;
  /** Etiqueta visible opcional; si se omite, el botón es solo icono y usa `ariaLabel`. */
  label?: string;
  /** Nombre accesible del botón cuando no lleva texto visible. */
  ariaLabel?: string;
  /** Clases extra para ajustar tamaño o espaciado en la cabecera de la vista. */
  className?: string;
}

type CopyState = 'idle' | 'copied' | 'failed';

let lastLiveMessage = '';

function legacyCopy(text: string): boolean {
  const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    prev?.focus({ preventScroll: true });
  }
}

/**
 * Botón reutilizable para copiar texto al portapapeles siguiendo Modern Web Guidance:
 * no se deshabilita durante la confirmación, anuncia éxito/fallo en un `role="status"`
 * hermano fuera del botón y alterna `\u00A0` para que VoiceOver repita anuncios consecutivos.
 */
export function CopyButton({ getText, label, ariaLabel, className = '' }: CopyButtonProps) {
  const [status, setStatus] = useState<CopyState>('idle');
  const [liveMsg, setLiveMsg] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const report = (ok: boolean) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    let msg = ok ? t('ui.copiedSr') : t('ui.copyFailedSr');
    if (msg === lastLiveMessage) msg += '\u00A0';
    lastLiveMessage = msg;

    setStatus(ok ? 'copied' : 'failed');
    setLiveMsg('');
    requestAnimationFrame(() => setLiveMsg(msg));

    timerRef.current = setTimeout(() => {
      setStatus('idle');
      setLiveMsg('');
      timerRef.current = null;
    }, 1800);
  };

  const handleCopy = async () => {
    const text = getText().trim();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        report(true);
        return;
      }
      report(legacyCopy(text));
    } catch {
      report(legacyCopy(text));
    }
  };

  const iconName = status === 'copied' ? 'check' : status === 'failed' ? 'warn' : 'copy';
  const toneCls =
    status === 'copied'
      ? 'border-emeraldGreen/50 text-emerald-300'
      : status === 'failed'
        ? 'border-coralRed/50 text-rose-300'
        : 'border-white/10 text-gray-300 hover:border-white/25 hover:text-white';
  const visibleText =
    status === 'copied' ? t('ui.copied') : status === 'failed' ? t('ui.copyFailed') : label;

  return (
    <span class="relative inline-flex shrink-0 items-center">
      <button
        type="button"
        aria-label={label ? undefined : (ariaLabel ?? t('ui.copy'))}
        title={label ? undefined : (ariaLabel ?? t('ui.copy'))}
        data-copied={status === 'copied' ? '' : undefined}
        data-failed={status === 'failed' ? '' : undefined}
        class={`inline-flex ${label ? 'min-h-[44px] sm:min-h-[34px] gap-1.5 px-2.5' : 'min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] justify-center px-2'} items-center rounded-xl border bg-white/[0.03] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${toneCls} ${className}`}
        onClick={() => void handleCopy()}
      >
        <Icon name={iconName} className="h-3.5 w-3.5 shrink-0" />
        {visibleText && <span>{visibleText}</span>}
      </button>
      <span role="status" aria-live="polite" class="sr-only">
        {liveMsg}
      </span>
    </span>
  );
}
