import { describe, expect, it, vi } from 'vitest';
import { attachCloseWatcher, createBackNavigationStack } from '../src/store/backNavigation';
import { resolveTrainingStatus } from '../src/store/homeSelectors';

describe('resolveTrainingStatus', () => {
  it('prioriza entreno en curso sobre el resto de estados', () => {
    const status = resolveTrainingStatus({
      today: '2026-12-27',
      weekStart: '2026-12-21',
      sessionsThisWeek: 4,
      targetDaysPerWeek: 4,
      trainedToday: true,
      activeWorkoutDay: 'Pull',
      nextRoutine: 'Legs',
    });
    expect(status).toEqual({
      kind: 'active',
      label: 'Entreno en curso: Pull',
      tone: 'accent',
    });
  });

  it('distingue entrenado hoy con objetivo semanal cumplido y parcial', () => {
    expect(
      resolveTrainingStatus({
        today: '2026-12-27',
        weekStart: '2026-12-21',
        sessionsThisWeek: 4,
        targetDaysPerWeek: 4,
        trainedToday: true,
        nextRoutine: 'Push',
      }),
    ).toEqual({
      kind: 'trained_and_goal_met',
      label: 'Entrenado hoy · Semana completa',
      tone: 'emerald',
    });

    expect(
      resolveTrainingStatus({
        today: '2026-12-22',
        weekStart: '2026-12-21',
        sessionsThisWeek: 2,
        targetDaysPerWeek: 4,
        trainedToday: true,
        nextRoutine: 'Pull',
      }),
    ).toEqual({
      kind: 'trained_today',
      label: 'Entrenado hoy · Siguiente: Pull',
      tone: 'emerald',
    });
  });

  it('indica semana completa si ya alcanzó el objetivo aunque no haya entrenado hoy', () => {
    expect(
      resolveTrainingStatus({
        today: '2026-12-27',
        weekStart: '2026-12-21',
        sessionsThisWeek: 4,
        targetDaysPerWeek: 4,
        trainedToday: false,
        nextRoutine: 'Legs',
      }),
    ).toEqual({
      kind: 'weekly_goal_met',
      label: 'Semana completa · Siguiente: Legs',
      tone: 'emerald',
    });
  });

  it('muestra "Hoy toca" solo cuando los días restantes igualan o no superan las sesiones pendientes', () => {
    // Domingo (1 día restante), quedan 2 sesiones -> toca hoy
    expect(
      resolveTrainingStatus({
        today: '2026-12-27',
        weekStart: '2026-12-21',
        sessionsThisWeek: 2,
        targetDaysPerWeek: 4,
        trainedToday: false,
        nextRoutine: 'Pull',
      }),
    ).toEqual({
      kind: 'due_today',
      label: 'Hoy toca: Pull',
      tone: 'emerald',
    });

    // Lunes (7 días restantes), quedan 3 sesiones -> hay margen, muestra "Siguiente"
    expect(
      resolveTrainingStatus({
        today: '2026-12-21',
        weekStart: '2026-12-21',
        sessionsThisWeek: 0,
        targetDaysPerWeek: 3,
        trainedToday: false,
        nextRoutine: 'Push',
      }),
    ).toEqual({
      kind: 'next_up',
      label: 'Siguiente: Push',
      tone: 'accent',
    });

    // Sin rutinas y con margen -> undefined
    expect(
      resolveTrainingStatus({
        today: '2026-12-21',
        weekStart: '2026-12-21',
        sessionsThisWeek: 0,
        targetDaysPerWeek: 3,
        trainedToday: false,
        nextRoutine: undefined,
      }),
    ).toBeUndefined();
  });
});

describe('createBackNavigationStack', () => {
  it('mantiene home como raíz, deduplica pestañas y devuelve null al llegar a home', () => {
    const stack = createBackNavigationStack('home');
    expect(stack.snapshot()).toEqual(['home']);
    expect(stack.pop()).toBeNull();

    stack.push('Push');
    stack.push('body');
    stack.push('Push');
    expect(stack.snapshot()).toEqual(['home', 'body', 'Push']);
    expect(stack.pop()).toBe('body');
    expect(stack.pop()).toBe('home');
    expect(stack.pop()).toBeNull();
  });

  it('inicia con home debajo si se abre directamente en otra pestaña y resetea al volver a home', () => {
    const stack = createBackNavigationStack('volume');
    expect(stack.snapshot()).toEqual(['home', 'volume']);
    stack.push('settings');
    expect(stack.depth()).toBe(2);
    stack.push('home');
    expect(stack.snapshot()).toEqual(['home']);
  });

  it('respeta maxDepth manteniendo home en el índice 0 y sincroniza tras popstate', () => {
    const stack = createBackNavigationStack('home', 4);
    stack.push('a');
    stack.push('b');
    stack.push('c');
    stack.push('d');
    expect(stack.snapshot()).toEqual(['home', 'b', 'c', 'd']);

    stack.syncToTab('b');
    expect(stack.snapshot()).toEqual(['home', 'b']);

    stack.syncToTab('unknown-route');
    expect(stack.snapshot()).toEqual(['home', 'unknown-route']);
  });
});

describe('attachCloseWatcher', () => {
  it('hace no-op si CloseWatcher no existe en window', () => {
    const cleanup = attachCloseWatcher(vi.fn());
    expect(typeof cleanup).toBe('function');
    cleanup();
  });

  it('escucha el evento close y llama a destroy al limpiar', () => {
    let closeListener: (() => void) | undefined;
    const destroy = vi.fn();
    class FakeCloseWatcher {
      addEventListener(type: string, cb: () => void) {
        if (type === 'close') closeListener = cb;
      }
      destroy = destroy;
    }
    vi.stubGlobal('window', { CloseWatcher: FakeCloseWatcher });
    try {
      const onClose = vi.fn();
      const cleanup = attachCloseWatcher(onClose);
      closeListener?.();
      expect(onClose).toHaveBeenCalledTimes(1);
      cleanup();
      expect(destroy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
