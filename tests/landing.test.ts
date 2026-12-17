import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { resolveLandingRedirect } from '../src/landingRedirect';
import { formatTimer, remainingSeconds } from '../src/landingTraining';

const root = resolve(import.meta.dirname, '..');

function extractScriptTags(html: string): Array<{ src: string | null; body: string }> {
  const win = new Window();
  win.document.write(html);
  const scripts = [...win.document.querySelectorAll('script')].map((el) => ({
    src: el.getAttribute('src'),
    body: (el.textContent ?? '').trim(),
  }));
  void win.close();
  return scripts;
}

describe('landing redirect logic', () => {
  it('always stays on landing in normal browser tabs', () => {
    expect(resolveLandingRedirect({ search: '', isStandalone: false })).toBeNull();
  });

  it('redirects standalone PWA launches to /app', () => {
    expect(resolveLandingRedirect({ search: '', isStandalone: true })).toBe('/app');
  });

  it('forwards ?demo=1 directly to /app?demo=1', () => {
    expect(resolveLandingRedirect({ search: '?demo=1', isStandalone: false })).toBe('/app?demo=1');
    expect(resolveLandingRedirect({ search: '?demo=1', isStandalone: true })).toBe('/app?demo=1');
  });

  it('respects ?landing=1 escape hatch even in standalone mode', () => {
    expect(resolveLandingRedirect({ search: '?landing=1', isStandalone: true })).toBeNull();
  });
});

describe('landing training simulator logic', () => {
  it('formats timer seconds as M:SS cleanly', () => {
    expect(formatTimer(84)).toBe('1:24');
    expect(formatTimer(90)).toBe('1:30');
    expect(formatTimer(5)).toBe('0:05');
    expect(formatTimer(0)).toBe('0:00');
    expect(formatTimer(-12)).toBe('0:00');
    expect(formatTimer(Number.NaN)).toBe('0:00');
  });

  it('computes remaining seconds rounded up and never negative', () => {
    expect(remainingSeconds(10_000, 10_000)).toBe(0);
    expect(remainingSeconds(10_000, 9_100)).toBe(1);
    expect(remainingSeconds(100_000, 10_000)).toBe(90);
    expect(remainingSeconds(5_000, 10_000)).toBe(0);
    expect(remainingSeconds(Number.NaN, 1000)).toBe(0);
  });
});

describe('landing & PWA shell contracts', () => {
  const landingHtml = readFileSync(resolve(root, 'index.html'), 'utf8');
  const appHtml = readFileSync(resolve(root, 'app.html'), 'utf8');

  it('keeps strict CSP compatibility without inline script bodies', () => {
    for (const html of [landingHtml, appHtml]) {
      const scripts = extractScriptTags(html).filter((s) => !s.body.trim().startsWith('{'));
      expect(scripts.length).toBeGreaterThan(0);
      for (const entry of scripts) {
        expect(entry.src).toBeTruthy();
        expect(entry.body).toBe('');
      }
    }
  });

  it('wires entrypoints, unique analytics screenshots, FAQ accordion and footer privacy link', () => {
    expect(landingHtml).toContain('src="/src/landing.ts"');
    expect(landingHtml).toContain('href="/app"');
    expect(landingHtml).toContain('href="/app?demo=1"');
    expect(landingHtml).toContain('href="/privacidad"');
    expect(landingHtml).toContain('https://github.com/Victor-Blasco/RackMark');
    expect(appHtml).toContain('<div id="app"></div>');
    expect(appHtml).toContain('src="/src/main.ts"');

    const shotMatches = [...landingHtml.matchAll(/\/screenshots\/([a-z0-9_-]+\.png)/gi)];
    expect(shotMatches.length).toBeGreaterThanOrEqual(6);
    for (const [, file] of shotMatches) {
      expect(existsSync(resolve(root, 'public/screenshots', file))).toBe(true);
    }

    const analyticsTabs = [...landingHtml.matchAll(/data-analytics-tab="(\d+)"/g)];
    const analyticsPanels = [...landingHtml.matchAll(/data-analytics-panel="(\d+)"/g)];
    expect(analyticsTabs).toHaveLength(4);
    expect(analyticsPanels).toHaveLength(4);

    const analyticsSection = landingHtml.split('id="analitica"')[1]?.split('id="offline"')[0] ?? '';
    const analyticsShots = [...analyticsSection.matchAll(/\/screenshots\/([a-z0-9_-]+\.png)/gi)].map((m) => m[1]);
    expect(analyticsShots).toHaveLength(5);
    expect(new Set(analyticsShots).size).toBe(5);

    const faqItems = [...landingHtml.matchAll(/<details\s+name="rackmark-faq">/g)];
    expect(faqItems).toHaveLength(5);

    const bodyHtml = landingHtml.split('<body')[1] ?? '';
    expect(bodyHtml).toContain('Empezar gratis');
    expect(bodyHtml).toContain('Ver demo con datos');
    expect(bodyHtml).not.toContain('data-training-preview');
    expect(bodyHtml).not.toMatch(/\b(IndexedDB|PWA|offline-first)\b/i);
    expect(bodyHtml).not.toContain('exportación ZIP');
    expect(bodyHtml).not.toContain('en memoria');
    expect(bodyHtml).not.toContain('CONTEXTO LABORATORIO');
    expect(bodyHtml).not.toContain('CONTEXTO GIMNASIO');
    expect(bodyHtml).not.toContain('48 px');
    expect(bodyHtml).not.toContain('window-dots');
    expect(bodyHtml).not.toContain('feature-ribbon');

    const settingsView = readFileSync(resolve(root, 'src/views/SettingsView.tsx'), 'utf8');
    expect(settingsView).toContain('href="/?landing=1"');

    const viteCfg = readFileSync(resolve(root, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('/^\\/(?:\\?.*)?$/');
  });
});
