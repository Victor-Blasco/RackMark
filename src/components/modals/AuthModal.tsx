import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';
import { EmailAuthForm } from '../settings/EmailAuthForm';

type AuthModalMode = 'login' | 'signup' | 'reset';

interface AuthModalProps {
  /** Modo inicial al abrir el modal (`login` por defecto). */
  initialMode?: AuthModalMode;
  /** Indica si la app está ejecutándose en modo demo temporal. */
  demoMode?: boolean;
  /** Deshabilita los controles mientras hay una sincronización en curso. */
  disabled?: boolean;
  /** Inicia sesión / registra usando Google. */
  onGoogleLogin: () => void;
  /** Inicia sesión con correo y contraseña. */
  onEmailLogin: (email: string, password: string) => Promise<boolean>;
  /** Crea cuenta con nombre, correo y contraseña. */
  onEmailSignUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  /** Envía enlace de recuperación de contraseña. */
  onResetPassword: (email: string) => Promise<boolean>;
  /** Sale del modo demo para permitir iniciar sesión o crear una cuenta real. */
  onExitDemo?: () => void;
  /** Cierra el modal. */
  onClose: () => void;
}

const HEADER_COPY: Record<AuthModalMode, { title: string; subtitle: string }> = {
  login: {
    title: 'Iniciar sesión',
    subtitle: 'Sincroniza tus entrenamientos entre dispositivos y activa el Coach IA.',
  },
  signup: {
    title: 'Crear cuenta',
    subtitle: 'Guarda tus rutinas y medidas en la nube con Google o correo.',
  },
  reset: {
    title: 'Recuperar contraseña',
    subtitle: 'Te enviaremos un enlace a tu correo para restablecer el acceso.',
  },
};

/**
 * Modal unificado de inicio de sesión, registro y recuperación de cuenta.
 */
export function AuthModal({
  initialMode = 'login',
  demoMode = false,
  disabled,
  onGoogleLogin,
  onEmailLogin,
  onEmailSignUp,
  onResetPassword,
  onExitDemo,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const copy = HEADER_COPY[mode];

  return (
    <ModalShell id="auth-modal" labelledBy="authModalTitle" panelClass="max-w-md border-white/10" onClose={onClose}>
      <div class="p-5 space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="authModalTitle" class="text-base font-extrabold text-white">
              {demoMode ? 'Cuenta bloqueada en modo demo' : copy.title}
            </h2>
            <p class="text-xs text-gray-400 mt-0.5 leading-relaxed">
              {demoMode
                ? 'Estás viendo datos de ejemplo que no se guardan ni sincronizan.'
                : copy.subtitle}
            </p>
          </div>
          <button type="button" aria-label="Cerrar modal" class="icon-btn shrink-0" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {demoMode ? (
          <div class="space-y-3 border-t border-white/10 pt-3">
            <p class="text-xs text-gray-300 leading-relaxed">
              Estás en modo demo con datos de ejemplo. Sal del modo demo para iniciar sesión o crear tu cuenta.
            </p>
            <div class="flex flex-wrap justify-end gap-2">
              <button type="button" class="btn min-h-[44px]" onClick={onClose}>
                Seguir en demo
              </button>
              <button
                type="button"
                class="btn-primary min-h-[44px]"
                onClick={() => {
                  onClose();
                  onExitDemo?.();
                }}
              >
                Salir de demo
              </button>
            </div>
          </div>
        ) : (
          <>
            {mode !== 'reset' && (
              <div role="tablist" aria-label="Modo de acceso" class="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${mode === 'login' ? 'bg-electricBlue text-accentFg' : 'text-gray-300 hover:text-white'}`}
                  onClick={() => setMode('login')}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${mode === 'signup' ? 'bg-electricBlue text-accentFg' : 'text-gray-300 hover:text-white'}`}
                  onClick={() => setMode('signup')}
                >
                  Crear cuenta
                </button>
              </div>
            )}

            <p class="text-xs text-emerald-300/90 leading-relaxed">
              Tus entrenos guardados en este dispositivo se subirán automáticamente a tu cuenta.
            </p>

            {mode !== 'reset' && (
              <button
                type="button"
                class="btn-primary w-full min-h-[44px]"
                disabled={disabled}
                onClick={onGoogleLogin}
              >
                <Icon name="login" className="h-4 w-4" /> Continuar con Google
              </button>
            )}

            <EmailAuthForm
              initialMode={mode}
              disabled={disabled}
              onModeChange={setMode}
              onEmailLogin={onEmailLogin}
              onEmailSignUp={onEmailSignUp}
              onResetPassword={onResetPassword}
            />

            {mode === 'signup' && (
              <p class="text-[11px] text-gray-400 leading-relaxed">
                Si te registras con correo, te enviaremos un enlace para confirmar tu cuenta y activar la sincronización.
              </p>
            )}

            {mode !== 'reset' && (
              <p class="text-[11px] text-gray-400 leading-relaxed text-center pt-1">
                Al continuar confirmas haber leído nuestra{' '}
                <a
                  href="/privacidad.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex min-h-[44px] sm:min-h-0 items-center underline decoration-white/30 underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue rounded"
                >
                  Política de privacidad
                </a>
                .
              </p>
            )}
          </>
        )}
      </div>
    </ModalShell>
  );
}
