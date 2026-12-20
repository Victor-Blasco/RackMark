import { h } from 'preact';
import renderToString from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { SyncStatusBadge } from '../src/components/layout/SyncStatusBadge';
import type { SyncStatus } from '../src/store/navigation';

const synced: SyncStatus = { kind: 'synced', text: 'Sincronizado', cls: 'text-emerald-400' };
const verify: SyncStatus = { kind: 'verify', text: 'Correo pendiente de verificar', cls: 'text-amberGold' };

describe('SyncStatusBadge', () => {
  it('muestra solo el icono en reposo y conserva el texto accesible', () => {
    const html = renderToString(h(SyncStatusBadge, { status: synced }));
    expect(html).toContain('role="status"');
    expect(html).toContain('<span class="sr-only">Sincronizado</span>');
    expect(html).toContain('data-expanded="false"');
    expect(html).toContain('opacity-0');
    expect(html).not.toContain('transition-[max-width');
    expect(html).toContain('sync-icon-in');
  });

  it('mantiene el texto visible cuando la cuenta requiere verificación', () => {
    const html = renderToString(h(SyncStatusBadge, { status: verify }));
    expect(html).toContain('data-expanded="true"');
    expect(html).toContain('Correo pendiente de verificar');
    expect(html).not.toContain('transition-[max-width');
  });

  it('anima el icono de sincronización y respeta reduced-motion', () => {
    const html = renderToString(h(SyncStatusBadge, { status: { kind: 'syncing', text: 'Sincronizando…', cls: 'text-blue-300' } }));
    expect(html).toContain('animate-spin motion-reduce:animate-none');
  });
});
