import { describe, expect, it } from 'vitest';
import { createToastController } from '../src/app/toastController';
import { analyze } from '../src/lib/analysis';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import type { State } from '../src/ui/shared';

interface FakeTimer {
  id: number;
  at: number;
  cb: () => void;
  cancelled: boolean;
}

function makeHarness() {
  let now = 0;
  let seq = 1;
  const timers: FakeTimer[] = [];
  let renders = 0;
  const settings = structuredClone(DEFAULT_SETTINGS);
  const state: State = {
    tab: 'home',
    strength: [],
    cardio: [],
    measures: [],
    wellbeing: [],
    settings,
    analysis: analyze([], settings),
    sel: {},
    perimeter: 'arms',
    muscleSel: 'Pecho',
  };

  const ctrl = createToastController({
    state,
    now: () => now,
    renderChrome: () => { renders += 1; },
    schedule: (cb, ms) => {
      const entry: FakeTimer = { id: seq++, at: now + ms, cb, cancelled: false };
      timers.push(entry);
      return entry.id as unknown as ReturnType<typeof setTimeout>;
    },
    cancel: (id) => {
      const hit = timers.find((t) => t.id === (id as unknown as number));
      if (hit) hit.cancelled = true;
    },
  });

  const advance = (ms: number) => {
    now += ms;
    const due = timers
      .filter((t) => !t.cancelled && t.at <= now)
      .sort((a, b) => a.at - b.at);
    for (const item of due) {
      item.cancelled = true;
      item.cb();
    }
  };

  return { state, ctrl, advance, getRenders: () => renders };
}

describe('toastController', () => {
  it('añade y descarta toasts automáticamente tras el TTL y sincroniza el estado legacy', () => {
    const { state, ctrl, advance } = makeHarness();
    ctrl.toast('Guardado');
    expect(state.toasts).toHaveLength(1);
    expect(state.toast).toBe('Guardado');

    advance(4999);
    expect(state.toasts).toHaveLength(1);

    advance(1);
    expect(state.toasts).toBeUndefined();
    expect(state.toast).toBeUndefined();
    expect(state.toastAction).toBeUndefined();
  });

  it('deduplica toasts sin acción con el mismo mensaje reiniciando su temporizador', () => {
    const { state, ctrl, advance, getRenders } = makeHarness();
    ctrl.toast('Sin conexión');
    advance(3000);
    ctrl.toast('Sin conexión');

    expect(state.toasts).toHaveLength(1);
    expect(getRenders()).toBe(1);

    advance(4000);
    expect(state.toasts).toHaveLength(1);

    advance(1000);
    expect(state.toasts).toBeUndefined();
  });

  it('limita la cola a 3 toasts priorizando expulsar los que no tienen acción', () => {
    const { state, ctrl } = makeHarness();
    ctrl.toast('Con acción', { label: 'Deshacer', onAction: () => {} });
    ctrl.toast('Info 1');
    ctrl.toast('Info 2');
    ctrl.toast('Info 3');

    expect(state.toasts).toHaveLength(3);
    expect(state.toasts?.map((t) => t.message)).toEqual(['Con acción', 'Info 2', 'Info 3']);
  });

  it('cierra el toast antes de ejecutar la acción embebida', () => {
    const { state, ctrl } = makeHarness();
    let activeDuringAction = -1;
    ctrl.toast('Serie quitada', {
      label: 'Deshacer',
      onAction: () => {
        activeDuringAction = state.toasts?.length ?? 0;
      },
    });

    state.toasts![0].action!.onAction();
    expect(activeDuringAction).toBe(0);
    expect(state.toasts).toBeUndefined();
  });

  it('respeta durationMs personalizado en acciones de toast', () => {
    const { state, ctrl, advance } = makeHarness();
    ctrl.toast('Sesión borrada.', { label: 'Deshacer', durationMs: 8000, onAction: () => {} });

    advance(7999);
    expect(state.toasts).toHaveLength(1);

    advance(1);
    expect(state.toasts).toBeUndefined();
  });

  it('pausa y reanuda el temporizador restante con pauseToast y resumeToast', () => {
    const { state, ctrl, advance } = makeHarness();
    ctrl.toast('Sesión borrada.', { label: 'Deshacer', durationMs: 8000, onAction: () => {} });
    const id = state.toasts![0].id;

    advance(3000);
    ctrl.pauseToast(id);
    advance(10000);
    expect(state.toasts).toHaveLength(1);

    ctrl.resumeToast(id);
    advance(4999);
    expect(state.toasts).toHaveLength(1);

    advance(1);
    expect(state.toasts).toBeUndefined();
  });
});
