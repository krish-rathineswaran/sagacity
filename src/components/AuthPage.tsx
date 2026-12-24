import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from 'lucide-react';
import { authApi, ApiError } from '../lib/api';
import type { AiStatus, User } from '../types';
import { Brand } from './Brand';

interface AuthPageProps {
  mode: 'signin' | 'signup';
  onAuthed: (user: User, ai: AiStatus) => void;
  onNavigate: (to: string) => void;
}

const POINTS = [
  'Real records from academic indexes.',
  'Each claim links to a real source, with the page or section when the index has it.',
  'Your feedback changes the search plan. Your projects stay in your account.',
];

export function AuthPage({ mode, onAuthed, onNavigate }: AuthPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'form' | null>(null);

  const isSignup = mode === 'signup';

  useEffect(() => {
    setError('');
    setPassword('');
    setBusy(null);
  }, [mode]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (isSignup && name.trim().length < 1) {
      setError('Enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Enter a valid email address, for example name@university.edu.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    setBusy('form');
    try {
      const result = isSignup
        ? await authApi.register(name.trim(), email.trim(), password)
        : await authApi.login(email.trim(), password);
      onAuthed(result.user, result.ai);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign you in. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="sa-auth-page">
      <aside className="sa-auth-aside">
        <Brand onClick={() => onNavigate('/')} />
        <div className="sa-auth-aside-body">
          <h1>{isSignup ? 'Find sources. Keep every citation.' : 'Sign in to your projects.'}</h1>
          <p className="sa-auth-aside-copy">
            Sagacity turns a research question into a checked evidence base, a method comparison, and a traceable
            literature review.
          </p>
          <ul className="sa-auth-points">
            {POINTS.map((point) => (
              <li key={point}>
                <Check size={15} aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="sa-auth-main">
        <div className="sa-auth-card">
          <button type="button" className="sa-back-link" onClick={() => onNavigate('/')}>
            <ArrowLeft size={15} /> Back to home
          </button>
          <h2>{isSignup ? 'Create your account' : 'Sign in'}</h2>
          <p className="sa-auth-lede">
            {isSignup
              ? 'Start with a free account. Your projects, sources, and notes stay in your workspace.'
              : 'Open your projects, sources, synthesis history, and saved preferences.'}
          </p>

          <form className="form-stack" onSubmit={submit} noValidate>
            {isSignup && (
              <label className="field">
                <span>Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Maya Chen"
                  autoComplete="name"
                  maxLength={70}
                />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@university.edu"
                autoComplete="email"
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
              />
            </label>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block" disabled={busy !== null}>
              {busy === 'form' ? (
                <>
                  <LoaderCircle size={17} className="spin" /> {isSignup ? 'Creating account…' : 'Signing in…'}
                </>
              ) : (
                <>
                  {isSignup ? 'Create free account' : 'Sign in'} <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          <p className="sa-auth-switch">
            {isSignup ? 'Already have an account?' : 'New to Sagacity?'}{' '}
            <button type="button" onClick={() => onNavigate(isSignup ? '/login' : '/signup')}>
              {isSignup ? 'Sign in' : 'Create an account'}
            </button>
          </p>
          <p className="sa-auth-fine">
            Password hashed with scrypt. Sessions use HTTP-only cookies. By continuing you agree to the{' '}
            <a href="/terms">Terms of Service</a> and the <a href="/privacy">Privacy Policy</a>.
          </p>
        </div>
      </main>
    </div>
  );
}
