import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { Icon } from '../common/Icon';

type EmailAuthMode = 'login' | 'signup' | 'reset';
type ErrorField = 'name' | 'email' | 'password' | null;

interface EmailAuthFormProps {
  /** Deshabilita los controles mientras hay una operación de cuenta en curso. */
  disabled?: boolean;
  /** Modo inicial del formulario (`login`, `signup` o `reset`). */
  initialMode?: EmailAuthMode;
  /** Notifica cambios de modo al contenedor padre. */
  onModeChange?: (mode: EmailAuthMode) => void;
  /** Inicia sesión con correo y contraseña. */
  onEmailLogin: (email: string, password: string) => Promise<boolean>;
  /** Crea una nueva cuenta con nombre, correo y contraseña. */
  onEmailSignUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  /** Envía un correo de recuperación de contraseña. */
  onResetPassword: (email: string) => Promise<boolean>;
}

/**
 * Formulario compacto para iniciar sesión, crear cuenta o recuperar contraseña por correo.
 */
export function EmailAuthForm({
  disabled,
  initialMode = 'login',
  onModeChange,
  onEmailLogin,
  onEmailSignUp,
  onResetPassword,
}: EmailAuthFormProps) {
  const [mode, setMode] = useState<EmailAuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<ErrorField>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMode(initialMode);
    setLocalError(null);
    setErrorField(null);
    setShowPassword(false);
  }, [initialMode]);

  const busy = Boolean(disabled || submitting);

  function clearError() {
    if (localError) setLocalError(null);
    if (errorField) setErrorField(null);
  }

  function switchMode(next: EmailAuthMode) {
    setMode(next);
    setLocalError(null);
    setErrorField(null);
    setShowPassword(false);
    onModeChange?.(next);
  }

  async function handleSubmit(e: Event) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (mode === 'signup' && cleanName.length < 2) {
      setLocalError(t('settings.authErrName'));
      setErrorField('name');
      nameRef.current?.focus();
      return;
    }
    if (!cleanEmail?.includes('@')) {
      setLocalError(t('settings.authErrEmail'));
      setErrorField('email');
      emailRef.current?.focus();
      return;
    }
    if (mode !== 'reset' && password.length < 6) {
      setLocalError(t('settings.authErrPassword'));
      setErrorField('password');
      passwordRef.current?.focus();
      return;
    }
    setLocalError(null);
    setErrorField(null);
    setSubmitting(true);
    try {
      const ok =
        mode === 'login'
          ? await onEmailLogin(cleanEmail, password)
          : mode === 'signup'
            ? await onEmailSignUp(cleanEmail, password, cleanName)
            : await onResetPassword(cleanEmail);
      if (ok && mode === 'reset') switchMode('login');
    } finally {
      setSubmitting(false);
    }
  }

  const modeLabels: Record<EmailAuthMode, string> = {
    login: t('settings.authModeLogin'),
    signup: t('settings.authModeSignup'),
    reset: t('settings.authModeReset'),
  };

  return (
    <form class="space-y-3 border-t border-white/10 pt-3" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <p class="text-xs font-semibold text-gray-300">
        {mode === 'login' ? t('settings.authHeadLogin') : mode === 'signup' ? t('settings.authHeadSignup') : t('settings.authHeadReset')}
      </p>

      <div class="space-y-2.5">
        {mode === 'signup' && (
          <div>
            <label for="email-auth-name" class="block text-xs text-gray-400 mb-1">{t('settings.authNameLabel')}</label>
            <input
              ref={nameRef}
              id="email-auth-name"
              name="name"
              type="text"
              autoComplete="name"
              autoCapitalize="words"
              maxLength={60}
              placeholder={t('settings.authNamePh')}
              class="inp w-full min-h-[44px] text-base sm:text-sm"
              value={name}
              disabled={busy}
              aria-invalid={localError && errorField === 'name' ? 'true' : undefined}
              aria-describedby={localError && errorField === 'name' ? 'email-auth-error' : undefined}
              onInput={(e) => {
                setName((e.currentTarget as HTMLInputElement).value);
                clearError();
              }}
            />
          </div>
        )}

        <div>
          <label for="email-auth-email" class="block text-xs text-gray-400 mb-1">{t('settings.authEmailLabel')}</label>
          <input
            ref={emailRef}
            id="email-auth-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellcheck={false}
            placeholder={t('settings.authEmailPh')}
            class="inp w-full min-h-[44px] text-base sm:text-sm"
            value={email}
            disabled={busy}
            aria-invalid={localError && errorField === 'email' ? 'true' : undefined}
            aria-describedby={localError && errorField === 'email' ? 'email-auth-error' : undefined}
            onInput={(e) => {
              setEmail((e.currentTarget as HTMLInputElement).value);
              clearError();
            }}
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <label for="email-auth-password" class="block text-xs text-gray-400 mb-1">
              {t('settings.authPassLabel')} {mode === 'signup' ? t('settings.authPassMin') : ''}
            </label>
            <div class="relative">
              <input
                ref={passwordRef}
                id="email-auth-password"
                name="password"
                type={(showPassword ? 'text' : 'password') as 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={6}
                placeholder="••••••"
                class="inp w-full min-h-[44px] pr-12 text-base sm:text-sm"
                value={password}
                disabled={busy}
                aria-invalid={localError && errorField === 'password' ? 'true' : undefined}
                aria-describedby={localError && errorField === 'password' ? 'email-auth-error' : undefined}
                onInput={(e) => {
                  setPassword((e.currentTarget as HTMLInputElement).value);
                  clearError();
                }}
              />
              <button
                type="button"
                aria-pressed={showPassword ? 'true' : 'false'}
                aria-label={showPassword ? t('settings.authHidePassAria') : t('settings.authShowPassAria')}
                disabled={busy}
                class="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
                onClick={() => setShowPassword((v) => !v)}
              >
                <Icon name={showPassword ? 'eyeSlash' : 'eye'} className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {localError && <p id="email-auth-error" role="alert" class="text-xs text-rose-300">{localError}</p>}

      <button type="submit" class="btn w-full min-h-[44px]" disabled={busy}>
        {submitting ? t('settings.processing') : modeLabels[mode]}
      </button>

      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        {mode === 'login' ? (
          <>
            <button type="button" class="min-h-[44px] sm:min-h-[36px] text-gray-300 hover:text-white underline underline-offset-4" disabled={busy} onClick={() => switchMode('signup')}>
              {t('settings.createAccount')}
            </button>
            <button type="button" class="min-h-[44px] sm:min-h-[36px] text-gray-400 hover:text-white underline underline-offset-4" disabled={busy} onClick={() => switchMode('reset')}>
              {t('settings.authForgot')}
            </button>
          </>
        ) : (
          <button type="button" class="min-h-[44px] sm:min-h-[36px] text-gray-300 hover:text-white underline underline-offset-4" disabled={busy} onClick={() => switchMode('login')}>
            {t('settings.authBackToLogin')}
          </button>
        )}
      </div>
    </form>
  );
}
