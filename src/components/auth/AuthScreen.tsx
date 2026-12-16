import React, { useState } from 'react';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { AccountType } from '../../types/banking';
import { NexaLogo } from '../shared/NexaLogo';

export const AuthScreen: React.FC = () => {
  const { loginWithGoogle, registerWithGoogle, systemSettings } = useBanking();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Register form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [city, setCity] = useState('Mumbai, Maharashtra');
  const [accountType, setAccountType] = useState<AccountType>('Savings Advantage');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const registrationsDisabled = systemSettings?.allowNewRegistrations === false;

  const handleGoogleLogin = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok) setError(res.error ?? 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await registerWithGoogle({
        fullName,
        phone,
        city,
        accountType,
      });
      if (!res.ok) setError(res.error ?? 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--nb-bg)] flex flex-col lg:flex-row">
      {/* Left Institutional Panel */}
      <aside className="lg:w-[44%] xl:w-[42%] bg-[#142B4A] dark:bg-[#0E1D33] text-white px-8 py-10 lg:px-12 lg:py-14 flex flex-col justify-between">
        <div>
          <NexaLogo variant="light" />

          <div className="mt-12 lg:mt-16 max-w-md">
            <p className="text-xs font-medium text-[#A3B8D4] tracking-wide mb-3">
              Online Banking Transaction & Notification System
            </p>
            <h1 className="text-2xl lg:text-[30px] font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
              Structured digital banking built for clarity, accuracy, and instant auditability.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#C9D6E6]">
              Manage INR accounts, execute verified IMPS, NEFT, and RTGS transfers between
              registered users, inspect running balance statements, and monitor real-time
              security notifications.
            </p>
          </div>

          <div className="mt-10 pt-8 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-md">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="w-4 h-4 text-[#65C4A2]" />
                <span>Double-Entry Ledger</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B2C4DA]">
                Transfers between customers update both balances, UTR receipts, and alert streams atomically in the cloud.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Lock className="w-4 h-4 text-[#65C4A2]" />
                <span>Role-Based Consoles</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B2C4DA]">
                Dedicated Retail Banking Portal for customers and separate Operations Console for administrators.
              </p>
            </div>
          </div>
        </div>

        {/* Cloud Persistence Notice */}
        <div className="mt-10 pt-6 border-t border-white/15">
          <p className="text-xs font-semibold text-white">Centralized Cloud Ledger</p>
          <p className="mt-1 text-xs leading-relaxed text-[#A3B8D4]">
            NexaBank persists accounts, transfers, beneficiaries, and notifications in a
            centralized cloud database so your balances stay synchronized across every device.
          </p>
        </div>
      </aside>

      {/* Right Authentication Workspace */}
      <main className="flex-1 flex items-center justify-center px-6 py-10 lg:px-12">
        <div className="w-full max-w-[440px]">
          <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-7 sm:p-8">
            {/* Mode Switcher */}
            <div className="flex items-center border-b border-[var(--nb-border)] mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`pb-3 pr-5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'border-[var(--nb-brand-text)] text-[var(--nb-brand-text)]'
                    : 'border-transparent text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`pb-3 px-5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'border-[var(--nb-brand-text)] text-[var(--nb-brand-text)]'
                    : 'border-transparent text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
                }`}
              >
                Open Account
              </button>
            </div>

            {mode === 'login' ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-[var(--nb-ink)]">Access your NexaBank portal</h2>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Sign in with your verified Google account to access your balances, transfers, and live notifications across devices.
                  </p>
                </div>

                {error && (
                  <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleLogin}
                  className="w-full py-2.5 px-4 bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 text-white text-sm font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-2.5"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  <span>{submitting ? 'Authenticating...' : 'Sign In with Google'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="pt-4 border-t border-[var(--nb-border)] text-xs text-[var(--nb-muted)] space-y-1.5 leading-relaxed">
                  <p className="font-semibold text-[var(--nb-ink)]">Cross-Device Cloud Access</p>
                  <p>
                    New users signing in for the first time are automatically provisioned an IFSC
                    INR account with ₹25,000.00 opening balance. Use &ldquo;Open Account&rdquo; to
                    customize your profile and account type first.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div>
                  <h2 className="text-lg font-bold text-[var(--nb-ink)]">Create NexaBank account</h2>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Provisions a verified IFSC account with ₹25,000.00 opening balance linked to your Google identity.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Ananya Sharma"
                    className="w-full px-3.5 py-2 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98200 12345"
                      className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Account Type</label>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value as AccountType)}
                      className="w-full px-3 py-2 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                    >
                      <option value="Savings Advantage">Savings Advantage</option>
                      <option value="Salary Account">Salary Account</option>
                      <option value="Current Reserve">Current Reserve</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  />
                </div>

                {registrationsDisabled && (
                  <p className="text-xs text-[var(--nb-warning)] bg-[var(--nb-warning)]/10 border border-[var(--nb-warning)]/25 rounded-md px-3 py-2">
                    New customer onboarding is temporarily paused by Bank Administration.
                  </p>
                )}

                {error && (
                  <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || registrationsDisabled}
                  className="w-full py-2.5 px-4 bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 text-white text-sm font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>{submitting ? 'Opening Account...' : 'Continue with Google & Open Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
