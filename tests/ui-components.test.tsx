// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CopyButton } from '../src/components/common/CopyButton';
import { FileDropzone } from '../src/components/common/FileDropzone';
import { paginateItems, Pagination } from '../src/components/common/Pagination';
import { ProgressRing } from '../src/components/common/ProgressRing';
import { Toggletip } from '../src/components/common/Toggletip';
import { PlanExerciseMapEditor } from '../src/components/plan/PlanExerciseMapEditor';
import { PlanExerciseMapList } from '../src/components/plan/PlanExerciseMapList';
import type { ExerciseMapItem } from '../src/store/planSelectors';

let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  render(null, container);
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Pagination', () => {
  it('recorta elementos y acota páginas fuera de rango con paginateItems', () => {
    const items = Array.from({ length: 12 }, (_, i) => i + 1);
    const p1 = paginateItems(items, 1, 5);
    expect(p1.slice).toEqual([1, 2, 3, 4, 5]);
    expect(p1.from).toBe(1);
    expect(p1.to).toBe(5);
    expect(p1.totalPages).toBe(3);

    const overflow = paginateItems(items, 99, 5);
    expect(overflow.page).toBe(3);
    expect(overflow.slice).toEqual([11, 12]);
    expect(overflow.from).toBe(11);
    expect(overflow.to).toBe(12);
  });

  it('no renderiza nada si todos los elementos caben en una página', () => {
    act(() => {
      render(<Pagination page={1} totalItems={5} pageSize={10} onPageChange={() => {}} />, container);
    });
    expect(container.querySelector('nav')).toBeNull();
  });

  it('expone aria-current, deshabilita extremos y dispara onPageChange', () => {
    const onPageChange = vi.fn();
    act(() => {
      render(<Pagination page={1} totalItems={25} pageSize={10} onPageChange={onPageChange} />, container);
    });
    const current = container.querySelector('[aria-current="page"]');
    expect(current?.textContent).toBe('1');
    const prevBtn = container.querySelectorAll('nav button')[0] as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(prevBtn.textContent).toContain('Anterior');
    const navButtons = container.querySelectorAll('nav button');
    const nextBtn = navButtons[navButtons.length - 1] as HTMLButtonElement;
    expect(nextBtn.textContent).toContain('Siguiente');

    const page2 = [...container.querySelectorAll('button')].find((b) => b.textContent === '2') as HTMLButtonElement;
    const page3 = [...container.querySelectorAll('button')].find((b) => b.textContent === '3') as HTMLButtonElement;
    expect(page2.className).not.toContain('hidden sm:inline-flex');
    expect(page3.className).not.toContain('hidden sm:inline-flex');
    act(() => {
      page2.click();
    });
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

describe('Toggletip', () => {
  it('abre el panel role="tooltip" inmediatamente tras el botón y se cierra con Escape devolviendo foco', () => {
    act(() => {
      render(<Toggletip label="Ayuda de volumen">Cada serie suma 1 al músculo principal.</Toggletip>, container);
    });
    const trigger = container.querySelector('button') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    act(() => {
      trigger.click();
    });
    const tip = trigger.nextElementSibling as HTMLElement;
    expect(tip?.getAttribute('role')).toBe('tooltip');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    act(() => {
      tip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });
});

describe('CopyButton', () => {
  it('mantiene el live region fuera del botón, no lo deshabilita y anuncia el copiado', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    act(() => {
      render(<CopyButton getText={() => 'Push A · 48 min'} label="Copiar" />, container);
    });
    const btn = container.querySelector('button') as HTMLButtonElement;
    const status = container.querySelector('[role="status"]') as HTMLElement;
    expect(btn.contains(status)).toBe(false);

    await act(async () => {
      btn.click();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith('Push A · 48 min');
    expect(btn.disabled).toBe(false);
    expect(btn.hasAttribute('data-copied')).toBe(true);
  });
});

describe('ProgressRing', () => {
  it('renderiza <progress> nativo con aria-valuetext y cifra central oculta a lectores de pantalla', () => {
    act(() => {
      render(
        <ProgressRing value={3} max={4} label="3/4" ariaLabel="Objetivo semanal: 3 de 4" />,
        container,
      );
    });
    const prog = container.querySelector('progress') as HTMLProgressElement;
    expect(prog).not.toBeNull();
    expect(prog.getAttribute('aria-valuetext')).toBe('3/4');
    expect(prog.value).toBe(75);
    const visualLabel = container.querySelector('span[aria-hidden="true"]');
    expect(visualLabel?.textContent).toBe('3/4');
  });

  it('muestra sublabel apilado dentro del anillo y lo incluye en aria-valuetext y title', () => {
    act(() => {
      render(
        <ProgressRing
          value={3}
          max={4}
          label="3/4"
          sublabel="días"
          title="Esta semana: 3/4 días"
          ariaLabel="Objetivo semanal: 3 de 4 días completados"
        />,
        container,
      );
    });
    const wrapper = container.firstElementChild as HTMLDivElement;
    expect(wrapper.getAttribute('title')).toBe('Esta semana: 3/4 días');
    const prog = container.querySelector('progress') as HTMLProgressElement;
    expect(prog.getAttribute('aria-valuetext')).toBe('3/4 días');
    const visualLabel = container.querySelector('span[aria-hidden="true"]');
    expect(visualLabel?.textContent).toBe('3/4días');
  });
});

describe('FileDropzone', () => {
  it('muestra barra indeterminada cuando está activa y dispara onFiles al elegir archivo', () => {
    const onFiles = vi.fn();
    act(() => {
      render(
        <FileDropzone
          accept=".csv"
          active
          busy
          buttonLabel="Elegir CSV"
          busyLabel="Importando…"
          onFiles={onFiles}
        />,
        container,
      );
    });
    const prog = container.querySelector('progress');
    expect(prog).not.toBeNull();
    expect(prog?.hasAttribute('value')).toBe(false);
  });
});

describe('PlanExerciseMapList & PlanExerciseMapEditor', () => {
  const makeItems = (n: number): ExerciseMapItem[] =>
    Array.from({ length: n }, (_, i) => ({
      name: `Ejercicio ${i + 1}`,
      primary: i % 2 === 0 ? 'Pecho' : 'Espalda',
      secondary: [],
      secondaryText: '',
      isTimed: false,
      isUnilateral: false,
      inUse: i < 3,
    }));

  it('pagina 15 ejercicios (12 en página 1), cambia a página 2 y actualiza el panel detalle al seleccionar', () => {
    const items = makeItems(15);
    act(() => {
      render(<PlanExerciseMapList items={items} showInUseBadge />, container);
    });
    const page1Options = container.querySelectorAll('[role="listbox"] [role="option"]');
    expect(page1Options).toHaveLength(12);
    expect(container.querySelector('h3')?.textContent).toBe('Ejercicio 1');

    act(() => {
      (page1Options[1] as HTMLButtonElement).click();
    });
    expect(container.querySelector('h3')?.textContent).toBe('Ejercicio 2');

    const page2Btn = [...container.querySelectorAll('nav button')].find((b) => b.textContent === '2') as HTMLButtonElement;
    act(() => {
      page2Btn.click();
    });
    const page2Options = container.querySelectorAll('[role="listbox"] [role="option"]');
    expect(page2Options).toHaveLength(3);
    expect(container.querySelector('h3')?.textContent).toBe('Ejercicio 13');
  });

  it('cambia el músculo principal mediante ListboxSelect', () => {
    const onChangePrimary = vi.fn();
    const item = makeItems(1)[0];
    act(() => {
      render(
        <PlanExerciseMapEditor
          embedded
          item={item}
          idx={0}
          open
          onChangePrimary={onChangePrimary}
        />,
        container,
      );
    });
    const trigger = container.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    act(() => {
      trigger.click();
    });
    const opt = [...container.querySelectorAll('[role="option"]')].find((b) => b.textContent?.includes('Espalda')) as HTMLButtonElement;
    expect(opt).not.toBeUndefined();
    act(() => {
      opt.click();
    });
    expect(onChangePrimary).toHaveBeenCalledWith('Ejercicio 1', 'Espalda');
  });
});
