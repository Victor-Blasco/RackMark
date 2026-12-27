import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { r1 } from '../../ui/shared';
import { Icon } from './Icon';

interface FileDropzoneProps {
  /** Extensiones o tipos MIME aceptados por el `<input type="file">`. */
  accept: string;
  /** Permite seleccionar varios archivos simultáneamente. */
  multiple?: boolean;
  /** Deshabilita la zona mientras hay cualquier importación activa. */
  busy?: boolean;
  /** Indica que esta zona concreta es la que está procesando ahora. */
  active?: boolean;
  /** Texto del botón principal para abrir el selector nativo. */
  buttonLabel: string;
  /** Texto mostrado mientras se procesa el archivo. */
  busyLabel: string;
  /** Breve descripción de apoyo bajo el icono. */
  hint?: string;
  /** Estado detallado opcional (p. ej. lectura en Web Worker). */
  statusText?: string;
  /** Callback con la lista de archivos elegidos o soltados. */
  onFiles: (files: FileList | null) => void;
  /** Acciones secundarias junto al selector (p. ej. `Descargar plantilla CSV`). */
  children?: ComponentChildren;
}

function formatFileMeta(files: FileList | null): string {
  if (!files?.length) return '';
  const first = files[0];
  const sizeKb = first.size / 1024;
  const size = sizeKb >= 1024 ? `${r1(sizeKb / 1024)} MB` : `${Math.max(1, Math.round(sizeKb))} KB`;
  const name = files.length > 1 ? `${first.name} (+${files.length - 1})` : first.name;
  return t('data.dropzoneFileMeta', { name, size });
}

/**
 * Zona interactiva para arrastrar y soltar o elegir archivos con `<progress>` nativo indeterminado.
 */
export function FileDropzone({
  accept,
  multiple = false,
  busy = false,
  active = false,
  buttonLabel,
  busyLabel,
  hint,
  statusText,
  onFiles,
  children,
}: FileDropzoneProps) {
  const [dragging, setDragging] = useState(false);
  const [fileMeta, setFileMeta] = useState('');

  useEffect(() => {
    if (!active) setFileMeta('');
  }, [active]);

  const dispatchFiles = (files: FileList | null) => {
    if (busy || !files?.length) return;
    setFileMeta(formatFileMeta(files));
    onFiles(files);
  };

  return (
    <div
      class={`rounded-xl border border-dashed p-3.5 transition-colors space-y-2.5 ${
        dragging
          ? 'border-electricBlue bg-electricBlue/10'
          : 'border-white/15 bg-white/[0.02]'
      }`}
      onDragEnter={(e) => {
        if (busy) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (busy) return;
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (busy) return;
        dispatchFiles(e.dataTransfer?.files ?? null);
      }}
    >
      <div class="flex flex-wrap items-center gap-2">
        <label
          class={`btn min-h-[44px] ${busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'} focus-within:outline-none focus-within:ring-2 focus-within:ring-electricBlue`}
        >
          <Icon name="upload" className="h-4 w-4" />
          <span>{active ? busyLabel : buttonLabel}</span>
          <input
            class="sr-only"
            type="file"
            accept={accept}
            multiple={multiple}
            disabled={busy}
            onChange={(e) => {
              const input = e.currentTarget;
              dispatchFiles(input.files);
              input.value = '';
            }}
          />
        </label>
        {children}
      </div>

      <p class="hidden sm:block text-xs text-gray-400">
        {dragging ? t('data.dropzoneActive') : (hint ?? t('data.dropzoneHint'))}
      </p>

      {active && (
        <div class="space-y-1.5 pt-1">
          {fileMeta && <p class="truncate text-xs font-semibold text-gray-200">{fileMeta}</p>}
          <progress class="rm-progress block h-1.5 w-full" aria-label={busyLabel} />
          <p role="status" aria-live="polite" class="text-xs text-blue-300">
            {statusText ?? busyLabel}
          </p>
        </div>
      )}
    </div>
  );
}
