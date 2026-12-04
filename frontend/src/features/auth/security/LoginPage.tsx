import { useEffect, useState, type FormEvent } from 'react';

import { useNavigate } from 'react-router-dom';

import { Tooltip } from '../../../Tooltip';
import { formatCommitDate } from '../../../shared/utils/date';

import { BUILD_COMMIT, BUILD_COMMIT_DATE, BUILD_COMMIT_TITLE, LOGIN_THEME_STORAGE_KEY } from './constants';

import { useAuth } from './AuthProvider';

const TEMPORARY_PRODUCTION_PASSWORD = 'Rkm@123456';

const PRODUCTION_PROFILES = [
  {
    email: 'admin@rkm.com.br',
    label: 'Admin',
    role: 'admin',
    password: TEMPORARY_PRODUCTION_PASSWORD,
  },
  {
    email: 'mecanico@rkm.com.br',
    label: 'Mecânico',
    role: 'mechanic',
    password: TEMPORARY_PRODUCTION_PASSWORD,
  },
  { email: 'pcp@rkm.com.br', label: 'PCP', role: 'pcp', password: TEMPORARY_PRODUCTION_PASSWORD },
  {
    email: 'comercial@rkm.com.br',
    label: 'Comercial',
    role: 'commercial',
    password: TEMPORARY_PRODUCTION_PASSWORD,
  },
  {
    email: 'raimundo@rkm.com.br',
    label: 'Supervisor de Oficina',
    role: 'workshop_supervisor',
    password: TEMPORARY_PRODUCTION_PASSWORD,
  },
  {
    email: 'comercial@rkmhidro.com.br',
    label: 'Supervisor Comercial',
    role: 'commercial_supervisor',
    password: TEMPORARY_PRODUCTION_PASSWORD,
  },
];

export function LoginPage() {
  const { user, backendOnline, login, devCredentials } = useAuth();
  const isProduction = import.meta.env.PROD;
  const loginProfiles = isProduction ? PRODUCTION_PROFILES : devCredentials;
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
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
              <input
                className="rkm-input zenit-field mt-2 disabled:cursor-not-allowed disabled:opacity-50"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                required
                disabled={!backendOnline}
              />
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
              <Tooltip content={`${BUILD_COMMIT}\n${formatCommitDate(BUILD_COMMIT_DATE)}\n${BUILD_COMMIT_TITLE}`}>
                <span>
                  Commit do deploy: <code>{BUILD_COMMIT}</code>
                </span>
              </Tooltip>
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
