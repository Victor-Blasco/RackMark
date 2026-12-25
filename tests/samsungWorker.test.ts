import { afterEach, describe, expect, it, vi } from 'vitest';
import { importSamsungInWorker } from '../src/lib/samsungWorkerClient';

const emptyResult = { strength: [], cardio: [], customNames: {}, wellbeing: [] };

describe('importSamsungInWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resuelve los datos cuando el Worker responde con ok: true y termina el worker', async () => {
    const terminate = vi.fn();
    let instance: {
      onmessage: ((ev: MessageEvent) => void) | null;
      onerror: ((ev: ErrorEvent) => void) | null;
      onmessageerror: (() => void) | null;
      postMessage: (data: unknown) => void;
      terminate: () => void;
    };

    vi.stubGlobal(
      'Worker',
      class MockWorker {
        onmessage = null;
        onerror = null;
        onmessageerror = null;
        terminate = terminate;
        constructor() {
          instance = this;
        }
        postMessage() {
          queueMicrotask(() => {
            instance.onmessage?.({ data: { ok: true, res: emptyResult } } as MessageEvent);
          });
        }
      },
    );

    const file = new File(['x'], 'com.samsung.shealth.exercise.2026.csv', { type: 'text/csv' });
    await expect(importSamsungInWorker([file])).resolves.toEqual(emptyResult);
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it('rechaza cuando el Worker devuelve ok: false, onerror o onmessageerror', async () => {
    const terminate = vi.fn();
    const scenarios = ['error-payload', 'onerror', 'onmessageerror'] as const;

    for (const scenario of scenarios) {
      terminate.mockClear();
      vi.stubGlobal(
        'Worker',
        class MockWorker {
          onmessage: ((ev: MessageEvent) => void) | null = null;
          onerror: ((ev: ErrorEvent) => void) | null = null;
          onmessageerror: (() => void) | null = null;
          terminate = terminate;
          postMessage() {
            queueMicrotask(() => {
              if (scenario === 'error-payload') {
                this.onmessage?.({ data: { ok: false, error: 'CSV corrupto' } } as MessageEvent);
              } else if (scenario === 'onerror') {
                this.onerror?.({ message: 'Fallo de worker' } as ErrorEvent);
              } else {
                this.onmessageerror?.();
              }
            });
          }
        },
      );
      const file = new File(['x'], 'data.csv', { type: 'text/csv' });
      await expect(importSamsungInWorker([file])).rejects.toThrow();
      expect(terminate).toHaveBeenCalledTimes(1);
    }
  });

  it('hace fallback al hilo principal cuando Worker no está disponible', async () => {
    vi.stubGlobal('Worker', undefined);
    const file = new File(['meta\ncabecera\n'], 'com.samsung.shealth.exercise.2026.csv', { type: 'text/csv' });
    await expect(importSamsungInWorker([file])).resolves.toEqual(emptyResult);
  });
});
