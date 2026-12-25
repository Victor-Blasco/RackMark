// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initKeyboardNav } from '../src/ui/keyboardNav';

describe('initKeyboardNav', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('navega pestañas ARIA con ArrowRight, ArrowLeft, Home y End', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div role="tablist" aria-label="Demo">
        <button id="t1" role="tab" type="button">Uno</button>
        <button id="t2" role="tab" type="button">Dos</button>
        <button id="t3" role="tab" type="button">Tres</button>
      </div>
    `;
    document.body.appendChild(root);
    initKeyboardNav(root);

    const t1 = root.querySelector('#t1') as HTMLButtonElement;
    const t2 = root.querySelector('#t2') as HTMLButtonElement;
    const t3 = root.querySelector('#t3') as HTMLButtonElement;
    const clicks = [vi.fn(), vi.fn(), vi.fn()];
    t1.addEventListener('click', clicks[0]);
    t2.addEventListener('click', clicks[1]);
    t3.addEventListener('click', clicks[2]);

    t1.focus();
    t1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(clicks[1]).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(t2);

    t2.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(clicks[2]).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(t3);

    t3.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    expect(clicks[0]).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(t1);
  });

  it('respeta data-manual-nav en listboxes y no intercepta sus flechas', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div role="listbox" data-manual-nav="true">
        <button id="o1" role="option" type="button" aria-selected="true">A</button>
        <button id="o2" role="option" type="button" aria-selected="false">B</button>
      </div>
    `;
    document.body.appendChild(root);
    initKeyboardNav(root);

    const o1 = root.querySelector('#o1') as HTMLButtonElement;
    const onClickO2 = vi.fn();
    root.querySelector('#o2')?.addEventListener('click', onClickO2);

    const ev = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    o1.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(onClickO2).not.toHaveBeenCalled();
  });

  it('navega radiogroup con ArrowDown/ArrowUp y hace click en el radio destino', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div role="radiogroup" aria-label="Opciones">
        <button id="r1" role="radio" type="button" aria-checked="true">A</button>
        <button id="r2" role="radio" type="button" aria-checked="false">B</button>
      </div>
    `;
    document.body.appendChild(root);
    initKeyboardNav(root);

    const r1 = root.querySelector('#r1') as HTMLButtonElement;
    const r2 = root.querySelector('#r2') as HTMLButtonElement;
    const onClickR2 = vi.fn();
    r2.addEventListener('click', onClickR2);

    r1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(onClickR2).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(r2);
  });
});
