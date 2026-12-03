import { ICON_PATHS, type IconName } from '../../ui/icons';

const EXTRA_ICON_PATHS = {
  eye: '<path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a12,12,0,0,0,0,6.48c.35.79,8.82,19.58,27.65,38.41C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.35c18.83-18.83,27.3-37.62,27.65-38.41A12,12,0,0,0,247.31,124.76ZM128,184c-48.62,0-84.53-37.39-94.72-56C43.47,109.39,79.38,72,128,72s84.53,37.39,94.72,56C212.53,146.61,176.62,184,128,184Zm0-100a44,44,0,1,0,44,44A44.05,44.05,0,0,0,128,84Zm0,64a20,20,0,1,1,20-20A20,20,0,0,1,128,148Z"/>',
  eyeSlash:
    '<path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a12,12,0,0,0,0,6.48c.35.79,8.82,19.58,27.65,38.41C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.35c18.83-18.83,27.3-37.62,27.65-38.41A12,12,0,0,0,247.31,124.76ZM128,184c-48.62,0-84.53-37.39-94.72-56C43.47,109.39,79.38,72,128,72s84.53,37.39,94.72,56C212.53,146.61,176.62,184,128,184Zm0-100a44,44,0,1,0,44,44A44.05,44.05,0,0,0,128,84Zm0,64a20,20,0,1,1,20-20A20,20,0,0,1,128,148Z"/><path d="M57,28,217,212A12,12,0,0,1,199,228L39,44A12,12,0,0,1,57,28Z"/>',
} as const;

type ExtendedIconName = IconName | keyof typeof EXTRA_ICON_PATHS;

interface IconProps {
  /** Identificador del icono dentro del diccionario `ICON_PATHS` o extensiones locales. */
  name: ExtendedIconName;
  /** Clases Tailwind de tamaño y color para el `<svg>`. */
  className?: string;
}

/**
 * Renderiza un icono SVG inline de Phosphor Icons (Bold) marcado como decorativo.
 */
export function Icon({ name, className = 'h-4 w-4' }: IconProps) {
  const path = name in ICON_PATHS
    ? ICON_PATHS[name as IconName]
    : EXTRA_ICON_PATHS[name as keyof typeof EXTRA_ICON_PATHS];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="currentColor"
      class={`inline-block shrink-0 ${className}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: path }}
    />
  );
}
