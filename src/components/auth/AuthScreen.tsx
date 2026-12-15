import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { AccountType } from '../../types/banking';
import { NexaLogo } from '../shared/NexaLogo';

export const AuthScreen: React.FC = () => {
  const { login, register } = useBanking();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login form state
  const [email, setEmail] = useState('aarav.mehta@nexabank.demo');
  const [password, setPassword] = useState('Nexa@123');
  const [showPassword, setShowPassword] = useState(false);

  // Register form state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [city, setCity] = useState('Mumbai, Maharashtra');
  const [accountType, setAccountType] = useState<AccountType>('Savings Advantage');

  const [error, setError] = useState<string | null>(null);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = login(email, password);
    if (!res.ok) setError(res.error ?? 'Authentication failed.');
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = register({
      fullName,
      email: regEmail,
      password: regPassword,
      phone,
      city,
      accountType,
    });
    if (!res.ok) setError(res.error ?? 'Registration failed.');
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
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
              registered demo users, inspect running balance statements, and monitor real-time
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
                Transfers between demo customers update both balances, UTR receipts, and alert streams atomically.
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

        {/* Educational Simulation Disclaimer */}
        <div className="mt-10 pt-6 border-t border-white/15">
          <p className="text-xs font-semibold text-white">Educational Simulation Environment</p>
          <p className="mt-1 text-xs leading-relaxed text-[#A3B8D4]">
            NexaBank is an academic fintech demonstration using simulated INR balances stored in
            your browser&apos;s local storage. Never enter real bank credentials or sensitive financial data.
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
                Open Demo Account
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[var(--nb-ink)]">Access your NexaBank portal</h2>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Enter your registered demo email and password to continue.
                  </p>
                </div>

                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@nexabank.demo"
                    className="w-full px-3.5 py-2.5 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)] focus:border-[var(--nb-link)]"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)] focus:border-[var(--nb-link)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--nb-muted)] hover:text-[var(--nb-ink)]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] text-white text-sm font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>Sign In to Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div>
                  <h2 className="text-lg font-bold text-[var(--nb-ink)]">Create educational bank account</h2>
                  <p className="text-xs text-[var(--nb-muted)] mt-1">
                    Automatically provisions an IFSC account with ₹25,000.00 simulated balance.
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

                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="ananya@example.com"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min. 6 characters"
                      className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] text-white text-sm font-semibold rounded-md transition-colors"
                >
                  Open Simulated Account
                </button>
              </form>
            )}

            {/* Quick Demo Credential Fill */}
            <div className="mt-6 pt-5 border-t border-[var(--nb-border)]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--nb-ink)] mb-2.5">
                <UserCheck className="w-3.5 h-3.5 text-[var(--nb-link)]" />
                <span>Quick Demo Credentials (One-Click Fill)</span>
              </div>
              <div className="divide-y divide-[var(--nb-border)] border border-[var(--nb-border)] rounded-md overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => fillDemo('aarav.mehta@nexabank.demo', 'Nexa@123')}
                  className="w-full px-3 py-2.5 bg-[var(--nb-surface-subtle)] hover:bg-[var(--nb-surface-hover)] flex items-center justify-between text-left transition-colors"
                >
                  <div>
                    <span className="font-semibold text-[var(--nb-ink)] block">Aarav Mehta</span>
                    <span className="text-[var(--nb-muted)] font-mono text-[11px]">aarav.mehta@nexabank.demo</span>
                  </div>
                  <span className="text-[var(--nb-link)] font-semibold">Retail Customer</span>
                </button>

                <button
                  type="button"
                  onClick={() => fillDemo('priya.nair@nexabank.demo', 'Nexa@123')}
                  className="w-full px-3 py-2.5 bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] flex items-center justify-between text-left transition-colors"
                >
                  <div>
                    <span className="font-semibold text-[var(--nb-ink)] block">Priya Nair</span>
                    <span className="text-[var(--nb-muted)] font-mono text-[11px]">priya.nair@nexabank.demo</span>
                  </div>
                  <span className="text-[var(--nb-link)] font-semibold">Retail Customer</span>
                </button>

                <button
                  type="button"
                  onClick={() => fillDemo('admin@nexabank.demo', 'Admin@123')}
                  className="w-full px-3 py-2.5 bg-[var(--nb-surface-subtle)] hover:bg-[var(--nb-surface-hover)] flex items-center justify-between text-left transition-colors"
                >
                  <div>
                    <span className="font-semibold text-[var(--nb-ink)] block">Vikram Deshmukh</span>
                    <span className="text-[var(--nb-muted)] font-mono text-[11px]">admin@nexabank.demo</span>
                  </div>
                  <span className="text-[var(--nb-brand-text)] font-semibold">Bank Admin</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
