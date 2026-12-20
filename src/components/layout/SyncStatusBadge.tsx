import { useEffect, useRef, useState } from 'preact/hooks';
import type { SyncKind, SyncStatus } from '../../store/navigation';
import { Icon } from '../common/Icon';

/** Milisegundos que el texto permanece visible tras un cambio de estado antes de fusionarse con el icono. */
const ANNOUNCE_MS = 2800;

const SYNC_ICONS: Record<SyncKind, 'deviceMobile' | 'cloudSlash' | 'warn' | 'refresh' | 'cloudArrowUp' | 'cloudCheck'> = {
  local: 'deviceMobile',
  offline: 'cloudSlash',
  verify: 'warn',
  syncing: 'refresh',
  error: 'warn',
  pending: 'cloudArrowUp',
  synced: 'cloudCheck',
};

interface SyncStatusBadgeProps {
  /** Estado calculado por `syncStatusInfo`. */
  status: SyncStatus;
}

/**
 * Indicador compacto de sincronización: un único icono por estado.
 * Al pulsarlo o al cambiar de estado despliega el texto unos segundos y lo repliega hacia el icono;
 * con la cuenta pendiente de verificar (`verify`) el texto permanece visible.
 */
export function SyncStatusBadge({ status }: SyncStatusBadgeProps) {
  /** Número de anuncios solicitados (cambio de estado o pulsación); 0 = reposo. */
  const [announce, setAnnounce] = useState(0);
  const [announced, setAnnounced] = useState(false);
  const prevKind = useRef(status.kind);

  useEffect(() => {
    if (prevKind.current === status.kind) return;
    prevKind.current = status.kind;
    setAnnounce((n) => n + 1);
  }, [status.kind]);

  useEffect(() => {
    if (announce === 0) return;
    setAnnounced(true);
    const timer = setTimeout(() => setAnnounced(false), ANNOUNCE_MS);
    return () => clearTimeout(timer);
  }, [announce]);

  const expanded = announced || status.kind === 'verify';

  return (
    <span role="status" class={`inline-flex ${status.cls}`}>
      <button
        type="button"
        title={status.text}
        onClick={() => setAnnounce((n) => n + 1)}
        class="relative inline-flex h-8 items-center gap-1.5 rounded-full px-1 text-xs font-medium leading-tight before:absolute before:-inset-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
      >
      <span class="sr-only">{status.text}</span>
      {status.kind === 'verify' ? (
        <span aria-hidden="true" data-expanded="true" class="max-w-[11rem] truncate text-right">
          {status.text}
        </span>
      ) : (
        <span
          aria-hidden="true"
          data-expanded={String(expanded)}
          class={`pointer-events-none absolute right-full top-1/2 mr-1.5 -translate-y-1/2 whitespace-nowrap rounded-full border border-borderDark bg-navDark px-2 py-0.5 text-right shadow-sm transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${expanded ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-1.5'}`}
        >
          {status.text}
        </span>
      )}
      <span key={status.kind} class="sync-icon-in inline-flex">
        <Icon name={SYNC_ICONS[status.kind]} className={`h-5 w-5 ${status.kind === 'syncing' ? 'animate-spin motion-reduce:animate-none' : ''}`} />
      </span>
      </button>
    </span>
  );
}
