import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, Mail } from 'lucide-react';
import {
  formatFirebaseAuthError,
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  type FirebaseUser,
} from '../services/firebase';

type AuthMode = 'signin' | 'signup' | 'reset';

interface EmailPasswordAuthFormProps {
  onSuccess?: (user: FirebaseUser, isNewUser: boolean) => void | Promise<void>;
  compact?: boolean;
}

export const EmailPasswordAuthForm: React.FC<EmailPasswordAuthFormProps> = ({
  onSuccess,
  compact = false,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordReset(cleanEmail);
        setNotice('Password reset link sent. Check your inbox (and spam folder).');
        setMode('signin');
        return;
      }

      if (mode === 'signup') {
        const cred = await signUpWithEmail(cleanEmail, password, displayName);
        setPassword('');
        setNotice('Account created! We sent a verification link to your email.');
        if (onSuccess) await onSuccess(cred.user, true);
        return;
      }

      const cred = await signInWithEmail(cleanEmail, password);
      setPassword('');
      if (onSuccess) await onSuccess(cred.user, false);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`space-y-2.5 text-left ${compact ? 'text-[11px]' : 'text-xs'}`}>
      <div className="flex items-center gap-1 rounded-lg border zk-border zk-paper p-0.5">
        {(
          [
            { id: 'signin', label: 'Sign in' },
            { id: 'signup', label: 'Create account' },
            { id: 'reset', label: 'Reset' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setMode(item.id);
              setError(null);
              setNotice(null);
            }}
            className={`flex-1 px-2 py-1 rounded-md font-medium transition-colors ${
              mode === item.id ? 'zk-accent-btn' : 'zk-muted zk-hover'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        {mode === 'signup' && (
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Full name (optional)"
            autoComplete="name"
            maxLength={80}
            className="w-full px-3 py-1.5 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)]"
          />
        )}

        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          maxLength={254}
          className="w-full px-3 py-1.5 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)]"
        />

        {mode !== 'reset' && (
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Create password (min 6 chars)' : 'Password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              className="w-full pl-3 pr-9 py-1.5 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)]"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded zk-muted hover:text-current"
            >
              {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg zk-accent-btn font-semibold disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
          <span>
            {busy
              ? 'Please wait…'
              : mode === 'signup'
              ? 'Create account with Email'
              : mode === 'reset'
              ? 'Send password reset email'
              : 'Sign in with Email'}
          </span>
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-400/50 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-300 leading-snug">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-400/50 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200 leading-snug">
          {notice}
        </div>
      )}
    </div>
  );
};
