import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { authApi, ApiError } from '../lib/api';
import type { AiStatus, User } from '../types';
import { LogoMark } from './Brand';
import { Modal } from './Modal';

interface AuthModalProps {
  open: boolean;
  mode: 'signin' | 'signup';
  onClose: () => void;
  onModeChange: (mode: 'signin' | 'signup') => void;
  onAuthed: (user: User, ai: AiStatus) => void;
}

export function AuthModal({ open, mode, onClose, onModeChange, onAuthed }: AuthModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'form' | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setPassword('');
    setBusy(null);
  }, [open, mode]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (mode === 'signup' && name.trim().length < 1) {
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
      const result =
        mode === 'signup'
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
    <Modal open={open} onClose={onClose} size="sm" busy={busy !== null}>
      <div className="auth-content">
        <div className="auth-brand">
          <LogoMark size={40} />
          <div>
            <h2>{mode === 'signin' ? 'Sign in to your account' : 'Create your account'}</h2>
          </div>
        </div>
        <p className="auth-lede">
          {mode === 'signin'
            ? 'Sign in to open your projects, sources, and synthesis history.'
            : 'Create a free account. Your projects, sources, and feedback history stay in your workspace.'}
        </p>

        <div className="auth-switch" role="tablist" aria-label="Account mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={mode === 'signin' ? 'active' : ''}
            onClick={() => onModeChange('signin')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'active' : ''}
            onClick={() => onModeChange('signup')}
          >
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={submit} noValidate>
          {mode === 'signup' && (
            <label className="field">
              <span>Name</span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Maya Chen"
                autoComplete="name"
                maxLength={70}
                data-autofocus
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
              data-autofocus={mode === 'signin' ? true : undefined}
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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
                <LoaderCircle size={17} className="spin" /> {mode === 'signup' ? 'Creating account…' : 'Signing in…'}
              </>
            ) : (
              <>
                {mode === 'signup' ? 'Create free account' : 'Sign in'} <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>

        <p className="auth-fineprint">Free account. No card. Password hashed with scrypt. Sessions are HTTP-only cookies.</p>
      </div>
    </Modal>
  );
}
