'use client';
// client/app/reset-password/page.tsx
// Handles Supabase password reset links sent to migrated users.

import { useState } from 'react';
import { createClient } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';

const invalidRecoveryLink = 'This recovery link is invalid or expired. Request a new link.';

type ResetAuth = {
  initialize(): Promise<{ error: unknown }>;
  getSession(): Promise<{ data: { session: unknown }; error: unknown }>;
  setSession(tokens: { access_token: string; refresh_token: string }): Promise<{
    data: { session: unknown }; error: unknown;
  }>;
};

async function establishResetSession(auth: ResetAuth, callback: URL): Promise<boolean> {
  const fragment = new URLSearchParams(callback.hash.slice(1));
  const hasCallback = ['access_token', 'refresh_token', 'type', 'error', 'error_description']
    .some(key => fragment.has(key));
  if (callback.searchParams.has('error') || callback.searchParams.has('error_description')) {
    throw new Error(invalidRecoveryLink);
  }
  if (hasCallback) {
    const access = fragment.get('access_token');
    const refresh = fragment.get('refresh_token');
    if (fragment.get('type') !== 'recovery' || !access || !refresh || fragment.has('error') || fragment.has('error_description')) {
      throw new Error(invalidRecoveryLink);
    }
    // The SSR client uses PKCE globally; explicitly import verified recovery fragments.
    const imported = await auth.setSession({ access_token: access, refresh_token: refresh });
    if (imported.error || !imported.data.session) throw new Error(invalidRecoveryLink);
    return true;
  }

  const initialized = await auth.initialize();
  if (initialized.error) throw new Error(invalidRecoveryLink);
  const current = await auth.getSession();
  if (current.error || !current.data.session) throw new Error(invalidRecoveryLink);
  return false;
}

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');
  const router = useRouter();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }

    setStatus('loading');
    try {
      const callback = new URL(window.location.href);
      const supabase = createClient();
      const importedFragment = await establishResetSession(supabase.auth, callback);
      if (importedFragment) {
        window.history.replaceState(window.history.state, '', callback.pathname + callback.search);
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        setStatus('error');
        return;
      }
      setStatus('success');
      setTimeout(() => router.push('/dashboard'), 2000);
    } catch (cause) {
      setError(cause instanceof Error && cause.message === invalidRecoveryLink
        ? invalidRecoveryLink
        : 'Unable to reset your password. Please try again.');
      setStatus('error');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-card border-2 border-primary pixel-corners p-8 shadow-2xl"
      >
        <h1 className="text-2xl pixel-font bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent mb-2">
          SET NEW PASSWORD
        </h1>
        <p className="text-sm text-muted-foreground font-mono mb-6">
          Your account was migrated. Set a new password to continue.
        </p>

        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <label className="pixel-font text-xs text-primary block mb-1">NEW PASSWORD</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              minLength={8}
              placeholder="Min. 8 characters"
              className="w-full bg-background border-2 border-primary/50 focus:border-primary text-foreground rounded px-3 py-2 outline-none"
            />
          </div>
          <div>
            <label className="pixel-font text-xs text-primary block mb-1">CONFIRM PASSWORD</label>
            <input
              type="password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              required
              placeholder="Repeat password"
              className="w-full bg-background border-2 border-primary/50 focus:border-primary text-foreground rounded px-3 py-2 outline-none"
            />
          </div>

          {error && (
            <p className="text-red-400 text-xs pixel-font">{error}</p>
          )}

          <button
            type="submit"
            disabled={status === 'loading'}
            className="w-full h-12 bg-gradient-to-r from-secondary to-accent text-secondary-foreground font-bold pixel-font text-sm tracking-widest pixel-corners disabled:opacity-50"
          >
            {status === 'loading' ? 'SAVING...' : 'SET PASSWORD'}
          </button>

          {status === 'success' && (
            <p className="text-green-400 text-sm pixel-font text-center">
              ✅ Password updated! Redirecting...
            </p>
          )}
        </form>
      </motion.div>
    </div>
  );
}
