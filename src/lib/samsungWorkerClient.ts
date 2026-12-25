import type { SamsungImport } from './samsung';

/** Ejecuta el parseo de archivos o ZIP de Samsung Health en un Web Worker para no bloquear el hilo principal. */
export function importSamsungInWorker(files: File[]): Promise<SamsungImport> {
  const runFallback = () => import('./samsung').then((m) => m.importSamsungFiles(files));
  if (typeof Worker === 'undefined') return runFallback();
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./samsungWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      runFallback().then(resolve, reject);
      return;
    }
    const cleanup = () => worker.terminate();
    worker.onmessage = (ev: MessageEvent<{ ok: true; res: SamsungImport } | { ok: false; error: string }>) => {
      cleanup();
      if (ev.data.ok) resolve(ev.data.res);
      else reject(new Error(ev.data.error));
    };
    worker.onerror = (ev) => {
      cleanup();
      reject(new Error(ev.message || 'Error al procesar los archivos de Samsung Health'));
    };
    worker.onmessageerror = () => {
      cleanup();
      reject(new Error('No se pudieron leer los datos devueltos por el procesador.'));
    };
    try {
      worker.postMessage(files);
    } catch (err) {
      cleanup();
      reject(err instanceof Error ? err : new Error('No se pudieron enviar los archivos al procesador.'));
    }
  });
}
