import { readFileSync } from 'node:fs';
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
});
