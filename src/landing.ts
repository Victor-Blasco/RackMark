import './landing.css';
import { trackEvent } from './lib/analytics';
import { isNativeAndroid } from './lib/nativeBridge';
import { resolveLandingRedirect } from './landingRedirect';
import { formatTimer, remainingSeconds } from './landingTraining';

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

function initTrainingPreview(): void {
  const root = document.querySelector<HTMLElement>('[data-training-preview]');
  if (!root) return;

  const modeTabs = root.querySelectorAll<HTMLButtonElement>('[data-tp-mode]');
  const countEl = root.querySelector<HTMLElement>('[data-tp-count]');
  const liveEl = root.querySelector<HTMLElement>('[data-tp-live]');
  const restPanel = root.querySelector<HTMLElement>('[data-tp-rest-panel]');
  const timerEl = root.querySelector<HTMLElement>('[data-tp-timer]');
  const toggleBtn = root.querySelector<HTMLButtonElement>('[data-tp-toggle-timer]');
  const playIcon = root.querySelector('[data-tp-play-icon]');
  const pauseIcon = root.querySelector('[data-tp-pause-icon]');
  const toggleLabel = root.querySelector<HTMLElement>('[data-tp-toggle-label]');
  const seriesLabel = root.querySelector<HTMLElement>('[data-tp-series-label]');
  const weightOut = root.querySelector<HTMLElement>('[data-tp-weight]');
  const repsOut = root.querySelector<HTMLElement>('[data-tp-reps]');
  const completeBtn = root.querySelector<HTMLButtonElement>('[data-tp-complete]');
  const resetBtn = root.querySelector<HTMLButtonElement>('[data-tp-reset]');
  const footerActive = root.querySelector<HTMLElement>('[data-tp-footer-active]');
  const footerDone = root.querySelector<HTMLElement>('[data-tp-footer-done]');

  let mode: 'live' | 'past' = 'live';
  let weight = 82.5;
  let reps = 8;
  let completed = 1;
  let seconds = 84;
  let deadline: number | null = null;
  let intervalId: number | null = null;

  const stopTick = () => {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };

  const announce = (text: string) => {
    if (liveEl) liveEl.textContent = text;
  };

  const render = () => {
    modeTabs.forEach((tab) => {
      tab.setAttribute('aria-pressed', String(tab.dataset.tpMode === mode));
    });
    setHidden(restPanel, mode !== 'live');
    if (countEl) countEl.textContent = `${completed}/3 series`;
    if (timerEl) timerEl.textContent = formatTimer(seconds);

    const running = deadline !== null;
    setHidden(playIcon, running);
    setHidden(pauseIcon, !running);
    if (toggleLabel) toggleLabel.textContent = running ? 'Pausar' : 'Reanudar';

    if (seriesLabel) seriesLabel.textContent = `S${Math.min(3, completed + 1)}`;
    if (weightOut) weightOut.textContent = weight.toLocaleString('es-ES');
    if (repsOut) repsOut.textContent = String(reps);

    const isDone = completed >= 3;
    if (completeBtn) completeBtn.disabled = isDone;
    setHidden(footerActive, isDone);
    setHidden(footerDone, !isDone);

    for (let step = 1; step <= 3; step += 1) {
      const stepEl = root.querySelector<HTMLElement>(`[data-tp-step="${step}"]`);
      const checkEl = root.querySelector(`[data-tp-step-check="${step}"]`);
      const done = step <= completed;
      stepEl?.classList.toggle('is-complete', done);
      setHidden(checkEl, !done);
    }
  };

  const startTick = () => {
    stopTick();
    if (deadline === null) return;
    intervalId = window.setInterval(() => {
      if (deadline === null) {
        stopTick();
        return;
      }
      seconds = remainingSeconds(deadline, Date.now());
      if (seconds === 0) {
        deadline = null;
        stopTick();
      }
      render();
    }, 250);
  };

  modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      mode = tab.dataset.tpMode === 'past' ? 'past' : 'live';
      if (mode === 'past') {
        deadline = null;
        stopTick();
      }
      render();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-tp-rest-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.tpRestDelta || 0);
      seconds = Math.max(0, seconds + delta);
      if (deadline !== null) {
        deadline = seconds === 0 ? null : Date.now() + seconds * 1000;
        if (deadline === null) stopTick();
      }
      render();
    });
  });

  toggleBtn?.addEventListener('click', () => {
    if (deadline === null) {
      if (seconds === 0) seconds = 90;
      deadline = Date.now() + seconds * 1000;
      startTick();
    } else {
      deadline = null;
      stopTick();
    }
    render();
  });

  root.querySelectorAll<HTMLButtonElement>('[data-tp-weight-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.tpWeightDelta || 0);
      weight = Math.max(0, Math.round((weight + delta) * 10) / 10);
      render();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-tp-reps-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.tpRepsDelta || 0);
      reps = Math.max(1, reps + delta);
      render();
    });
  });

  completeBtn?.addEventListener('click', () => {
    if (completed >= 3) return;
    completed += 1;
    if (mode === 'live') {
      seconds = 90;
      deadline = Date.now() + 90_000;
      startTick();
    }
    announce(
      completed >= 3
        ? 'Serie 3 completada. Ejercicio completado.'
        : `Serie ${completed} completada.${mode === 'live' ? ' Descanso iniciado.' : ''}`,
    );
    render();
  });

  resetBtn?.addEventListener('click', () => {
    completed = 1;
    seconds = 84;
    deadline = null;
    weight = 82.5;
    reps = 8;
    stopTick();
    announce('Simulador reiniciado a serie 1 de 3.');
    render();
  });

  render();
}

function initAnalyticsTabs(): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-analytics-tab]')];
  const panels = [...document.querySelectorAll<HTMLElement>('[data-analytics-panel]')];
  if (tabs.length === 0 || panels.length === 0) return;

  const activate = (index: number, moveFocus = false) => {
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && moveFocus) tab.focus();
    });
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const next = (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
      activate(next, true);
    });
  });
}

function initLandingUI(): void {
  trackEvent('landing_view');
  initMobileMenu();
  initTrainingPreview();
  initAnalyticsTabs();
}

if (!redirectTarget) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLandingUI, { once: true });
  } else {
    initLandingUI();
  }
}
