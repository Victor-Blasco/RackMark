// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureFlipRects, initSortableLists, playFlipRects } from '../src/ui/reorder';

function buildSortableRoot(): { root: HTMLElement; list: HTMLElement; items: HTMLElement[]; handles: HTMLElement[] } {
  const root = document.createElement('div');
  const list = document.createElement('div');
  list.setAttribute('data-sort-list', 'rt:Push');
  const items: HTMLElement[] = [];
  const handles: HTMLElement[] = [];
  for (let i = 0; i < 3; i++) {
    const item = document.createElement('div');
    item.setAttribute('data-sort-item', '');
    item.dataset.sortKey = `ex-${i}`;
    item.getBoundingClientRect = () => {
      const idx = Math.max(0, Array.from(list.children).indexOf(item));
      const m = /translate3d\([^,]+,\s*(-?[\d.]+)px/.exec(item.style.transform);
      const dy = m ? Number(m[1]) : 0;
      const top = idx * 60 + dy;
      return {
        left: 0,
        top,
        right: 300,
        bottom: top + 50,
        width: 300,
        height: 50,
        x: 0,
        y: top,
        toJSON: () => ({}),
      };
    };
    const handle = document.createElement('button');
    handle.setAttribute('data-sort-handle', '');
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    handle.hasPointerCapture = () => false;
    item.appendChild(handle);
    list.appendChild(item);
    items.push(item);
    handles.push(handle);
  }
  root.appendChild(list);
  document.body.appendChild(root);
  return { root, list, items, handles };
}

describe('reorder DOM & FLIP interactions', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('reordena elementos al arrastrar más allá del umbral y limpia estilos al soltar o cancelar', () => {
    const onReorder = vi.fn();
    const { root, items, handles } = buildSortableRoot();
    initSortableLists(root, onReorder);

    handles[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: 20, clientY: 20 }));
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: 20, clientY: 85 }));
    expect(items[0].classList.contains('is-dragging')).toBe(true);

    root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: 20, clientY: 85 }));
    expect(items[0].classList.contains('is-dragging')).toBe(false);
    expect(items[0].style.transform).toBe('');
    expect(onReorder).toHaveBeenCalledWith('rt:Push', 0, 1);
  });

  it('limpia estado de arrastre ante lostpointercapture y blur de ventana', () => {
    const onReorder = vi.fn();
    const { root, items, handles } = buildSortableRoot();
    initSortableLists(root, onReorder);

    handles[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 2, clientX: 10, clientY: 10 }));
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 2, clientX: 10, clientY: 40 }));
    expect(items[0].classList.contains('is-dragging')).toBe(true);

    root.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 2 }));
    expect(items[0].classList.contains('is-dragging')).toBe(false);

    handles[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 3, clientX: 10, clientY: 70 }));
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 3, clientX: 10, clientY: 95 }));
    expect(items[1].classList.contains('is-dragging')).toBe(true);

    window.dispatchEvent(new Event('blur'));
    expect(items[1].classList.contains('is-dragging')).toBe(false);
  });

  it('captura y reproduce rectángulos FLIP sin lanzar errores cuando hay movimiento reducido', () => {
    const { list, items } = buildSortableRoot();
    const prev = captureFlipRects(list);
    expect(prev.size).toBe(3);

    items[0].getBoundingClientRect = () => ({
      left: 0,
      top: 120,
      right: 300,
      bottom: 170,
      width: 300,
      height: 50,
      x: 0,
      y: 120,
      toJSON: () => ({}),
    });
    expect(() => playFlipRects(list, prev, 'ex-0')).not.toThrow();
  });
});
