import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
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

  const headerCopy: Record<AuthModalMode, { title: string; subtitle: string }> = {
    login: {
      title: t('nav.signIn'),
      subtitle: t('modal.authLoginSub'),
    },
    signup: {
      title: t('settings.createAccount'),
      subtitle: t('modal.authSignupSub'),
    },
    reset: {
      title: t('modal.authResetTitle'),
      subtitle: t('modal.authResetSub'),
    },
  };
  const copy = headerCopy[mode];

  return (
    <ModalShell id="auth-modal" labelledBy="authModalTitle" panelClass="max-w-md border-white/10" onClose={onClose}>
      <div class="p-5 space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="authModalTitle" class="text-base font-extrabold text-white">
              {demoMode ? t('modal.authDemoTitle') : copy.title}
            </h2>
            <p class="text-xs text-gray-400 mt-0.5 leading-relaxed">
              {demoMode ? t('modal.authDemoSub') : copy.subtitle}
            </p>
          </div>
          <button type="button" aria-label={t('modal.closeAria')} class="icon-btn shrink-0" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {demoMode ? (
          <div class="space-y-3 border-t border-white/10 pt-3">
            <p class="text-xs text-gray-300 leading-relaxed">
              {t('modal.authDemoBody')}
            </p>
            <div class="flex flex-wrap justify-end gap-2">
              <button type="button" class="btn min-h-[44px]" onClick={onClose}>
                {t('modal.authStayDemo')}
              </button>
              <button
                type="button"
                class="btn-primary min-h-[44px]"
                onClick={() => {
                  onClose();
                  onExitDemo?.();
                }}
              >
                {t('common.exitDemo')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {mode !== 'reset' && (
              <div role="tablist" aria-label={t('modal.authModeAria')} class="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${mode === 'login' ? 'bg-electricBlue text-accentFg' : 'text-gray-300 hover:text-white'}`}
                  onClick={() => setMode('login')}
                >
                  {t('nav.signIn')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[38px] rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${mode === 'signup' ? 'bg-electricBlue text-accentFg' : 'text-gray-300 hover:text-white'}`}
                  onClick={() => setMode('signup')}
                >
                  {t('settings.createAccount')}
                </button>
              </div>
            )}

            <p class="text-xs text-emerald-300 leading-relaxed">
              {t('modal.authLocalUploadNote')}
            </p>

            {mode !== 'reset' && (
              <button
                type="button"
                class="btn-primary w-full min-h-[44px]"
                disabled={disabled}
                onClick={onGoogleLogin}
              >
                <Icon name="login" className="h-4 w-4" /> {t('modal.authGoogleBtn')}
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
                {t('modal.authSignupNote')}
              </p>
            )}

            {mode !== 'reset' && (
              <p class="text-[11px] text-gray-400 leading-relaxed text-center pt-1">
                {t('modal.authPrivacyLead')}
                <a
                  href="/privacidad.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex min-h-[44px] sm:min-h-0 items-center underline decoration-white/30 underline-offset-2 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue rounded"
                >
                  {t('modal.authPrivacyLink')}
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
