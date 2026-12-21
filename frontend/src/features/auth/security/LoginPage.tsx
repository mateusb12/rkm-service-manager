import { useEffect, useState, type FormEvent } from 'react';

import { useNavigate } from 'react-router-dom';

import { Tooltip } from '../../../Tooltip';
import { useVersion } from '../../../shared/useVersion';
import { formatCommitDate, formatRelativeTimeBR } from '../../../shared/utils/date';

import { LOGIN_THEME_STORAGE_KEY } from './constants';

import { useAuth } from './AuthProvider';

export function LoginPage() {
  const { user, backendOnline, login, devCredentials } = useAuth();
  const version = useVersion();
  const isProduction = import.meta.env.PROD;
  const loginProfiles = isProduction ? [] : devCredentials;
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deployRunning, setDeployRunning] = useState(true);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem(LOGIN_THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [navigate, user]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDeployRunning(false), 10000);
    return () => window.clearTimeout(timeout);
  }, []);

  if (user) {
    return null;
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (loginError) {
      setError(
        loginError instanceof Error && loginError.message === 'invalid_credentials'
          ? 'E-mail ou senha inválidos.'
          : 'Não foi possível entrar porque o servidor apresentou um erro. Tente novamente em instantes.',
      );
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <main className={`zenit-login min-h-screen text-slate-700 flex ${darkMode ? 'zenit-dark' : ''}`}>
      <section className="zenit-login-main">
        <div className="zenit-login-topbar">
          <span className="zenit-topbar-brand">
            <span className="zenit-brand-mark">R</span>
            <span>RKM</span>
          </span>
          <span className="zenit-topbar-divider" />
          <span className="zenit-topbar-product">RKM Service Manager</span>
          <button
            type="button"
            className="zenit-theme-toggle"
            aria-label={darkMode ? 'Ativar modo claro' : 'Ativar modo escuro'}
            onClick={() =>
              setDarkMode((value) => {
                const next = !value;
                try {
                  localStorage.setItem(LOGIN_THEME_STORAGE_KEY, next ? 'dark' : 'light');
                } catch {}
                return next;
              })
            }
          >
            {darkMode ? '☀' : '☾'}
          </button>
        </div>
        <div className="flex-1 w-full flex items-center justify-center py-8">
          <form onSubmit={submit} className="w-full max-w-md zenit-surface zenit-login-card">
            <div className="zenit-card-status">
              <span className="zenit-status">
                <i className={backendOnline ? 'online' : 'offline'} />
                {backendOnline ? 'Sistema online' : 'Sistema offline'}
              </span>
              <code>:8787</code>
            </div>
            <div className="mb-8">
              <div className="zenit-kicker">RKM SERVICE MANAGER</div>
              <h1 className="text-2xl font-bold mt-2 text-slate-900">Acesse sua conta</h1>
              <p className="text-sm text-slate-500 mt-2">Que bom ver você de volta. Vamos continuar no seu ritmo.</p>
            </div>
            <label className="block text-sm font-medium mb-2">
              E-mail
              <input
                className="rkm-input zenit-field mt-2 disabled:cursor-not-allowed disabled:opacity-50"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="voce@rkm.com.br"
                required
                disabled={!backendOnline}
              />
            </label>
            <label className="block text-sm font-medium mt-4 mb-2">
              Senha
              <span className="relative block mt-2">
                <input
                  className="rkm-input zenit-field pr-11 disabled:cursor-not-allowed disabled:opacity-50"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  disabled={!backendOnline}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                  disabled={!backendOnline}
                >
                  <svg
                    aria-hidden="true"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {showPassword ? (
                      <>
                        <path d="M3 3l18 18" />
                        <path d="M10.6 10.6a2 2 0 002.8 2.8" />
                        <path d="M9.9 5.2A11 11 0 0112 5c5 0 9 4 10 7-.4 1.2-1.3 2.4-2.5 3.4" />
                        <path d="M6.2 6.2C4.1 7.4 2.6 9.2 2 12c.5 2.1 3.8 7 10 7 1.1 0 2.2-.2 3.2-.5" />
                      </>
                    ) : (
                      <>
                        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
                        <circle cx="12" cy="12" r="3" />
                      </>
                    )}
                  </svg>
                </button>
              </span>
            </label>
            {error && <div className="alert-critical rounded-lg p-3 text-sm text-rose-200 mt-4">{error}</div>}
            {!backendOnline && <div className="text-xs text-rose-300 mt-4">Ligue o backend para liberar o login.</div>}
            <button
              className="btn zenit-button-primary zenit-submit w-full justify-center mt-6 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!backendOnline || submitting}
            >
              {submitting ? 'Entrando...' : 'Entrar'}
            </button>
            <div className="zenit-build-info">
              <Tooltip
                content={`${version.commit}\n${formatCommitDate(version.date)}\n${version.title}`}
                contentClassName={darkMode ? 'zenit-login-tooltip-dark' : 'zenit-login-tooltip-light'}
              >
                <span>
                  Commit do deploy: <code>{version.commit}</code>
                </span>
              </Tooltip>
              <div className="zenit-build-age" role="status" aria-live="polite">
                {deployRunning ? (
                  <span className="inline-flex items-center justify-center gap-2">
                    <svg aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-blue-500" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    Deploy em andamento
                  </span>
                ) : (
                  <>Deploy concluído · {formatRelativeTimeBR(version.date)}</>
                )}
              </div>
            </div>
          </form>
        </div>
        {loginProfiles.length > 0 && (
          <section className="zenit-dev-access w-full max-w-6xl mx-auto pb-2">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="font-semibold text-slate-800">Perfis de acesso</h2>
                <p className="text-xs text-slate-500 mt-1">Selecione um perfil para preencher as credenciais de acesso.</p>
              </div>
              <span className="tag tag-amber">RKM</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {loginProfiles.map((credential) => (
                <button
                  key={credential.email}
                  type="button"
                  className="zenit-surface zenit-dev-card text-left p-4"
                  onClick={() => {
                    setEmail(credential.email);
                    setPassword(credential.password);
                  }}
                >
                  <div className="font-medium text-slate-800">{credential.label}</div>
                  <div className="text-xs text-slate-500 mt-3 break-all">{credential.email}</div>
                  {!isProduction && <div className="text-xs text-blue-600 mt-1">Senha: {credential.password}</div>}
                </button>
              ))}
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
