import './landing.css';
import { trackEvent } from './lib/analytics';
import { isNativeAndroid } from './lib/nativeBridge';
import { resolveLandingRedirect } from './landingRedirect';

if (isNativeAndroid()) {
  window.location.replace(`/app.html${window.location.search}${window.location.hash}`);
}

const isStandalone =
  (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
const redirectTarget = resolveLandingRedirect({
  search: window.location.search,
  isStandalone,
});

if (!isNativeAndroid() && redirectTarget) {
  window.location.replace(redirectTarget);
}

function setHidden(el: Element | null, hidden: boolean): void {
  el?.toggleAttribute('hidden', hidden);
}

function initMobileMenu(): void {
  const header = document.querySelector<HTMLElement>('.site-header');
  const btn = document.getElementById('mobile-menu-btn') as HTMLButtonElement | null;
  const nav = document.getElementById('mobile-navigation');
  if (!btn || !nav) return;

  const openIcon = btn.querySelector('[data-menu-open-icon]');
  const closeIcon = btn.querySelector('[data-menu-close-icon]');

  const setOpen = (open: boolean) => {
    setHidden(nav, !open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    setHidden(openIcon, open);
    setHidden(closeIcon, !open);
  };

  btn.addEventListener('click', () => {
    setOpen(nav.hasAttribute('hidden'));
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false));
  });

  document.addEventListener('click', (event) => {
    if (!nav.hasAttribute('hidden') && header && event.target instanceof Node && !header.contains(event.target)) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !nav.hasAttribute('hidden')) {
      setOpen(false);
      btn.focus();
    }
  });
}

function initLandingUI(): void {
  trackEvent('landing_view');
  initMobileMenu();
}

if (!redirectTarget) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLandingUI, { once: true });
  } else {
    initLandingUI();
  }
}
