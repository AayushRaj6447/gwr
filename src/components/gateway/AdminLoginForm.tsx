'use client';

import React, { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';

interface AdminLoginFormProps {
  authConfigured: boolean;
  portalPath: string;
  googleOAuthConfigured: boolean;
  adminError?: string;
  attemptedEmail?: string;
}

function formatCoAdminError(code?: string, attempted?: string): string {
  if (!code) return '';
  if (code === 'not_coadmin') {
    return `${attempted ? `"${attempted}"` : 'That account'} is not registered as a ROBOLUTION Co-Admin. Ask the Super Admin to add it.`;
  }
  if (code === 'invalid_domain') {
    return `${attempted ? `"${attempted}"` : 'That email'} does not match the BIT Mesra format (btechXXXXX.2X@bitmesra.ac.in).`;
  }
  if (code === 'google_denied') {
    return 'Google sign-in was cancelled.';
  }
  if (code === 'oauth_unconfigured') {
    return 'Google OAuth is not configured in server environment variables.';
  }
  return 'Could not complete Co-Admin Google sign-in. Please try again.';
}

export function AdminLoginForm({
  authConfigured,
  portalPath,
  googleOAuthConfigured,
  adminError,
  attemptedEmail,
}: AdminLoginFormProps) {
  const router = useRouter();
  const headingId = useId();
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const coAdminErrText = formatCoAdminError(adminError, attemptedEmail);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg('');

    if (!username.trim()) {
      setErrorMsg('Enter the admin username.');
      usernameRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorMsg('Enter the admin password.');
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = (await res.json()) as { error?: string; ok?: boolean };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Authentication failed.');
        setSubmitting(false);
        passwordRef.current?.focus();
        return;
      }

      setPassword('');
      router.refresh();
    } catch {
      setErrorMsg('Network error while contacting server authentication.');
      setSubmitting(false);
    }
  };

  return (
    <div className="eyantra-bg min-h-screen w-full flex flex-col text-[#1C1917]">
      <header className="h-[52px] shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-4 sm:px-6 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#1C1917] transition"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#F26419]" />
          <span>Back to Lab</span>
        </Link>
        <span className="eyantra-mono text-[10px] font-bold tracking-[0.14em] uppercase text-[#57534E]">
          GATEWAY TO ROBOTICS 2 // ADMIN GATE
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="relative w-full max-w-md bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-6 sm:p-8 shadow-[0_14px_40px_rgba(28,25,23,0.08)]">
          <CornerBrackets color="#F26419" />

          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-xl bg-[#221D19] text-[#F26419] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                SERVER-VERIFIED ACCESS
              </span>
              <h1 id={headingId} className="text-xl font-black tracking-tight text-[#1C1917]">
                Super Admin &amp; Co-Admin Sign In
              </h1>
            </div>
          </div>

          {!authConfigured && (
            <div
              role="alert"
              className="mb-4 rounded-xl bg-[#E53935]/10 border border-[#E53935]/40 p-3.5 text-xs text-[#991B1B] space-y-1"
            >
              <div className="eyantra-mono font-bold uppercase text-[10px]">
                Server Env Vars Not Set
              </div>
              <p>
                Set <code className="eyantra-mono font-semibold">ADMIN_PASSWORD_HASH</code> and{' '}
                <code className="eyantra-mono font-semibold">AUTH_SECRET</code> in Vercel (or{' '}
                <code className="eyantra-mono font-semibold">.env.local</code>) before signing in.
              </p>
            </div>
          )}

          {coAdminErrText && (
            <div
              role="alert"
              className="mb-4 rounded-xl bg-[#E53935]/10 border border-[#E53935]/40 px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{coAdminErrText}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-4 rounded-xl bg-[#E53935]/10 border border-[#E53935]/40 px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
            >
              {errorMsg}
            </div>
          )}

          <form
            method="POST"
            onSubmit={handleSubmit}
            aria-labelledby={headingId}
            className="space-y-4"
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-username" className="text-xs font-bold text-[#1C1917]">
                Super Admin Username{' '}
                <span aria-hidden="true" className="text-[#E53935]">
                  *
                </span>
              </label>
              <input
                ref={usernameRef}
                id="admin-username"
                name="username"
                type="text"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                aria-invalid={errorMsg ? 'true' : undefined}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] focus:border-[#F26419] text-sm text-[#1C1917]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-password" className="text-xs font-bold text-[#1C1917]">
                Super Admin Password{' '}
                <span aria-hidden="true" className="text-[#E53935]">
                  *
                </span>
              </label>
              <div className="relative flex items-center">
                <input
                  ref={passwordRef}
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  enterKeyHint="done"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  aria-invalid={errorMsg ? 'true' : undefined}
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] focus:border-[#F26419] text-sm text-[#1C1917]"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 p-2 rounded-lg text-[#57534E] hover:text-[#1C1917] hover:bg-[#EFEAE1] transition cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#F26419] hover:bg-[#EA580C] disabled:opacity-60 text-white text-sm font-bold shadow-sm transition active:scale-[0.99] cursor-pointer"
            >
              {submitting ? 'Verifying on Server...' : 'Sign In as Super Admin'}
            </button>
          </form>

          {/* Co-Admin BIT Mesra Google Sign In */}
          <div className="mt-5 pt-4 border-t border-[#EFEAE1] space-y-3">
            <div className="flex items-center justify-between">
              <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">
                Co-Admin Access (BIT Mesra Google)
              </span>
            </div>
            <p className="text-[11px] text-[#57534E] leading-relaxed">
              Authorized club Co-Admins (e.g. Roll <code className="eyantra-mono">10326</code>,{' '}
              <code className="eyantra-mono">368</code> · Batch 25) can sign in using their{' '}
              <code className="eyantra-mono font-semibold">@bitmesra.ac.in</code> Google account.
            </p>
            {googleOAuthConfigured ? (
              <a
                href={`/api/auth/google?intent=coadmin&portal=${encodeURIComponent(portalPath)}`}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#221D19] hover:bg-[#0D9488] text-[#F5F0E8] text-xs font-bold shadow-sm transition"
              >
                <LogIn className="w-4 h-4 text-[#14B8A6]" />
                <span>Co-Admin Sign In with BIT Mesra Google</span>
              </a>
            ) : (
              <div className="rounded-lg bg-[#FAF7F2] border border-[#DED7CB] p-2.5 text-[11px] text-[#78716C]">
                Set <code className="eyantra-mono">GOOGLE_CLIENT_ID</code> and{' '}
                <code className="eyantra-mono">GOOGLE_CLIENT_SECRET</code> to enable Co-Admin Google
                Sign In.
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-[#EFEAE1] flex items-center gap-2 text-[11px] text-[#57534E]">
            <ShieldCheck className="w-4 h-4 text-[#0D9488] shrink-0" aria-hidden="true" />
            <span>
              Protected by salted <span className="eyantra-mono font-semibold">scrypt</span>,{' '}
              <span className="eyantra-mono font-semibold">HttpOnly</span> HMAC cookies &amp; rate
              limiting.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
