import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { NexaLogo } from '../shared/NexaLogo';

interface AuthViewProps {
  mode: 'login' | 'signup';
  onSwitchMode: (mode: 'login' | 'signup') => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ mode, onSwitchMode }) => {
  const { loginWithEmail, signupWithEmail, loginWithGoogle, sendPasswordReset } = useBanking();

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // Signup fields
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignupPwd, setShowSignupPwd] = useState(false);

  // Forgot password inline panel
  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleModeChange = (next: 'login' | 'signup') => {
    setError(null);
    setResetMessage(null);
    setShowForgot(false);
    onSwitchMode(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || googleSubmitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginWithEmail(loginEmail, loginPassword, rememberMe);
      if (!res.ok) setError(res.error ?? 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || googleSubmitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await signupWithEmail({
        fullName,
        email: signupEmail,
        phone,
        password: signupPassword,
        confirmPassword,
      });
      if (!res.ok) setError(res.error ?? 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    if (submitting || googleSubmitting) return;
    setError(null);
    setGoogleSubmitting(true);
    try {
      const res = await loginWithGoogle(rememberMe);
      if (!res.ok) setError(res.error ?? 'Google sign-in failed.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setResetMessage(null);
    setSubmitting(true);
    try {
      const res = await sendPasswordReset(resetEmail || loginEmail);
      if (!res.ok) {
        setError(res.error ?? 'Could not send reset email.');
      } else {
        setResetMessage(
          `Password reset instructions have been sent to ${(resetEmail || loginEmail).trim().toLowerCase()}.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--nb-bg)] flex flex-col justify-between px-4 py-8 sm:px-6">
      <header className="w-full max-w-[1040px] mx-auto flex items-center justify-between">
        <NexaLogo size="md" />
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--nb-muted)]">
          <ShieldCheck className="w-4 h-4 text-[var(--nb-success)]" />
          <span>256-bit Encrypted Portal</span>
        </span>
      </header>

      <main className="w-full max-w-[440px] mx-auto my-8">
        <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg shadow-sm overflow-hidden">
          {/* Top Mode Tabs */}
          <div className="grid grid-cols-2 border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)]">
            <button
              type="button"
              onClick={() => handleModeChange('login')}
              className={`py-3 text-xs font-semibold transition-colors border-b-2 ${
                mode === 'login'
                  ? 'border-[var(--nb-primary)] text-[var(--nb-brand-text)] bg-[var(--nb-surface)]'
                  : 'border-transparent text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('signup')}
              className={`py-3 text-xs font-semibold transition-colors border-b-2 ${
                mode === 'signup'
                  ? 'border-[var(--nb-primary)] text-[var(--nb-brand-text)] bg-[var(--nb-surface)]'
                  : 'border-transparent text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            {mode === 'login' && !showForgot && (
              <>
                <div>
                  <h1 className="text-lg font-bold text-[var(--nb-ink)]">Sign in to NexaBank</h1>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Access your INR accounts, instant transfers, and saved beneficiaries securely.
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showLoginPwd ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-9 pr-10 py-2.5 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPwd((v) => !v)}
                        aria-label={showLoginPwd ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--nb-muted)] hover:text-[var(--nb-ink)] p-1"
                      >
                        {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 text-[var(--nb-ink)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-[var(--nb-border)] accent-[var(--nb-primary)]"
                      />
                      <span>Remember Me</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(loginEmail);
                        setError(null);
                        setResetMessage(null);
                        setShowForgot(true);
                      }}
                      className="font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
                    >
                      Forgot Password?
                    </button>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || googleSubmitting}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md transition-colors"
                  >
                    {submitting ? 'Signing in...' : 'Login'}
                  </button>
                </form>
              </>
            )}

            {mode === 'login' && showForgot && (
              <>
                <div>
                  <h1 className="text-lg font-bold text-[var(--nb-ink)]">Reset Password</h1>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Enter your registered email address to receive a password reset link.
                  </p>
                </div>

                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {resetMessage && (
                    <div className="flex items-start gap-2 text-xs text-[var(--nb-success)] bg-[var(--nb-success)]/10 border border-[var(--nb-success)]/25 rounded-md px-3 py-2.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{resetMessage}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgot(false);
                        setError(null);
                      }}
                      className="flex-1 py-2.5 text-xs font-semibold text-[var(--nb-ink)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)]"
                    >
                      Back to Login
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
                    >
                      {submitting ? 'Sending...' : 'Send Reset Link'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {mode === 'signup' && (
              <>
                <div>
                  <h1 className="text-lg font-bold text-[var(--nb-ink)]">Open your NexaBank account</h1>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Register with your details to start banking with instant IMPS, NEFT, and RTGS transfers.
                  </p>
                </div>

                <form onSubmit={handleSignupSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Aarav Deshmukh"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                      Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98204 71290"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showSignupPwd ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={signupPassword}
                          onChange={(e) => setSignupPassword(e.target.value)}
                          placeholder="Min 6 chars"
                          className="w-full pl-9 pr-9 py-2 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSignupPwd((v) => !v)}
                          aria-label={showSignupPwd ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--nb-muted)] hover:text-[var(--nb-ink)] p-1"
                        >
                          {showSignupPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                        Confirm Password
                      </label>
                      <input
                        type={showSignupPwd ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full px-3 py-2 text-sm bg-[var(--nb-input)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || googleSubmitting}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md transition-colors"
                  >
                    {submitting ? 'Creating Account...' : 'Create Account'}
                  </button>
                </form>
              </>
            )}

            {!showForgot && (
              <>
                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[var(--nb-border)]" />
                  <span className="px-3 text-[11px] text-[var(--nb-muted)]">or</span>
                  <div className="flex-grow border-t border-[var(--nb-border)]" />
                </div>

                <button
                  type="button"
                  disabled={submitting || googleSubmitting}
                  onClick={() => void handleGoogleAuth()}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors inline-flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.03 21.17 7.18 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.03 14.04A7.18 7.18 0 0 1 4.65 12c0-.71.13-1.4.38-2.04V6.82H1.02A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.02 5.18l4.01-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.83c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.18 0 3.03 2.83 1.02 6.82l4.01 3.14c.98-2.94 3.73-5.13 6.97-5.13Z"
                    />
                  </svg>
                  <span>{googleSubmitting ? 'Connecting...' : 'Continue with Google'}</span>
                </button>

                <p className="text-center text-xs text-[var(--nb-muted)] pt-1">
                  {mode === 'login' ? (
                    <>
                      New to NexaBank?{' '}
                      <button
                        type="button"
                        onClick={() => handleModeChange('signup')}
                        className="font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
                      >
                        Create a new account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => handleModeChange('login')}
                        className="font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
                      >
                        Sign in
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </div>
      </main>

      <footer className="w-full max-w-[1040px] mx-auto text-center text-[11px] text-[var(--nb-muted)]">
        NexaBank India Digital Banking · Protected by Firebase Authentication &amp; Cloud Ledger
      </footer>
    </div>
  );
};
