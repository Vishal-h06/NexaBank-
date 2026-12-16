import React, { useEffect, useState } from 'react';
import { Moon, Save, Shield, ShieldCheck, Sun, User as UserIcon, Volume2, VolumeX } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { useTheme } from '../../context/ThemeContext';
import { formatINR, maskAccountNumber, maskAadhaarLast4 } from '../../utils/formatters';

export const SettingsView: React.FC = () => {
  const {
    currentUser,
    userAccounts,
    updateProfile,
    updateSecuritySettings,
    pushToast,
    soundEnabled,
    setSoundEnabled,
  } = useBanking();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(currentUser?.fullName ?? '');
  const [phone, setPhone] = useState(currentUser?.phone ?? '');
  const [address, setAddress] = useState(currentUser?.address ?? '');
  const [city, setCity] = useState(currentUser?.city ?? '');
  const [panNumber, setPanNumber] = useState(currentUser?.panNumber ?? '');
  const [aadhaarLast4, setAadhaarLast4] = useState(currentUser?.aadhaarLast4 ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(currentUser?.dateOfBirth ?? '');
  const [occupation, setOccupation] = useState(currentUser?.occupation ?? '');
  const [nomineeName, setNomineeName] = useState(currentUser?.nomineeName ?? '');
  const [nomineeRelation, setNomineeRelation] = useState(currentUser?.nomineeRelation ?? 'Spouse');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    setFullName(currentUser.fullName ?? '');
    setPhone(currentUser.phone ?? '');
    setAddress(currentUser.address ?? '');
    setCity(currentUser.city ?? '');
    setPanNumber(currentUser.panNumber ?? '');
    setAadhaarLast4(currentUser.aadhaarLast4 ?? '');
    setDateOfBirth(currentUser.dateOfBirth ?? '');
    setOccupation(currentUser.occupation ?? '');
    setNomineeName(currentUser.nomineeName ?? '');
    setNomineeRelation(currentUser.nomineeRelation ?? 'Spouse');
  }, [currentUser]);

  const [twoFactor, setTwoFactor] = useState(currentUser?.twoFactorEnabled ?? true);
  const [loginAlerts, setLoginAlerts] = useState(currentUser?.loginAlertsEnabled ?? true);
  const [emailAlerts, setEmailAlerts] = useState(currentUser?.emailNotificationsEnabled ?? true);
  const [selectedLimitAcc, setSelectedLimitAcc] = useState(userAccounts[0]?.id ?? '');
  const [dailyLimitStr, setDailyLimitStr] = useState(
    String(userAccounts[0]?.dailyTransferLimit ?? 250000)
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [secErr, setSecErr] = useState<string | null>(null);

  if (!currentUser) return null;

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setProfileErr(null);
    setSavingProfile(true);
    try {
      const res = await updateProfile({
        fullName,
        phone,
        address,
        city,
        panNumber,
        aadhaarLast4,
        dateOfBirth,
        occupation,
        nomineeName,
        nomineeRelation,
      });
      if (!res.ok) setProfileErr(res.error ?? 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePreferencesSave = async () => {
    if (savingPrefs) return;
    setSecErr(null);
    setSavingPrefs(true);
    try {
      const parsedLimit = parseFloat(dailyLimitStr);
      const res = await updateSecuritySettings({
        twoFactorEnabled: twoFactor,
        loginAlertsEnabled: loginAlerts,
        emailNotificationsEnabled: emailAlerts,
        accountIdForLimit: selectedLimitAcc,
        newDailyLimit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      });
      if (!res.ok) setSecErr(res.error ?? 'Could not save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleAccountChange = (accId: string) => {
    setSelectedLimitAcc(accId);
    const found = userAccounts.find((a) => a.id === accId);
    if (found) setDailyLimitStr(String(found.dailyTransferLimit));
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">Account Settings</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Manage your appearance preference, sound chimes, profile details, security controls, and daily transfer limits.
        </p>
      </div>

      {/* Appearance: Light & Dark Mode */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Appearance</h3>
            <p className="text-xs text-[var(--nb-muted)] mt-1">
              Choose between Light Mode and Dark Mode across the NexaBank portal. Your choice is saved automatically.
            </p>
          </div>

          <div
            className="inline-flex items-center p-1 bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md self-start sm:self-auto"
            role="radiogroup"
            aria-label="Interface theme"
          >
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'light'}
              onClick={() => {
                if (theme !== 'light') {
                  setTheme('light');
                  pushToast({ type: 'info', title: 'Light mode enabled' });
                }
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                theme === 'light'
                  ? 'bg-[var(--nb-primary)] text-white'
                  : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light Mode</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={theme === 'dark'}
              onClick={() => {
                if (theme !== 'dark') {
                  setTheme('dark');
                  pushToast({ type: 'info', title: 'Dark mode enabled' });
                }
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-[var(--nb-primary)] text-white'
                  : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark Mode</span>
            </button>
          </div>
        </div>

        <div className="mt-5 pt-5 border-t border-[var(--nb-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--nb-ink)]">Notification Sounds</h3>
              <p className="text-xs text-[var(--nb-muted)] mt-1">
                Distinct audio chimes play for deposits, withdrawals, transfers, security updates, and alerts.
              </p>
            </div>

            <div
              className="inline-flex items-center p-1 bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md self-start sm:self-auto"
              role="radiogroup"
              aria-label="Notification sound preference"
            >
              <button
                type="button"
                role="radio"
                aria-checked={soundEnabled}
                onClick={() => {
                  if (!soundEnabled) {
                    setSoundEnabled(true);
                    pushToast({
                      type: 'info',
                      title: 'Notification sound enabled',
                      description: 'Distinct audio chimes will play for banking events.',
                    });
                  }
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  soundEnabled
                    ? 'bg-[var(--nb-primary)] text-white'
                    : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Sound On</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={!soundEnabled}
                onClick={() => {
                  if (soundEnabled) {
                    setSoundEnabled(false);
                    pushToast({ type: 'info', title: 'Notification sound muted' });
                  }
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  !soundEnabled
                    ? 'bg-[var(--nb-primary)] text-white'
                    : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
                }`}
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Muted</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[var(--nb-muted)] mr-1">Preview chimes:</span>
            {[
              { label: 'Deposit', sound: 'deposit' as const, type: 'success' as const, title: 'Deposit chime preview' },
              { label: 'Withdrawal', sound: 'withdraw' as const, type: 'success' as const, title: 'Withdrawal chime preview' },
              { label: 'Transfer', sound: 'transfer' as const, type: 'success' as const, title: 'Transfer chime preview' },
              { label: 'Security', sound: 'security' as const, type: 'info' as const, title: 'Security alert chime preview' },
              { label: 'Error', sound: 'error' as const, type: 'error' as const, title: 'Declined / error chime preview' },
            ].map((item) => (
              <button
                key={item.sound}
                type="button"
                onClick={() => {
                  if (!soundEnabled) setSoundEnabled(true);
                  pushToast({
                    type: item.type,
                    sound: item.sound,
                    title: item.title,
                    description: `Playing ${item.label.toLowerCase()} notification tone.`,
                  });
                }}
                className="px-3 py-1.5 text-xs font-medium text-[var(--nb-brand-text)] bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-hover)] rounded-md transition-colors whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Profile Information */}
        <form
          onSubmit={handleProfileSave}
          className="lg:col-span-6 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--nb-border)]">
            <div className="flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-[var(--nb-brand-text)]" />
              <h3 className="text-sm font-bold text-[var(--nb-ink)]">Personal Profile &amp; KYC Details</h3>
            </div>
            <span className="text-[11px] font-semibold text-[var(--nb-success)]">
              {currentUser.accountTier ? `${currentUser.accountTier} · ` : ''}
              {currentUser.kycStatus === 'pending' ? 'KYC Pending' : 'KYC Verified'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Email (Read-Only)</label>
              <input
                type="email"
                disabled
                value={currentUser.email}
                className="w-full px-3 py-2 text-sm bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md text-[var(--nb-muted)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98204 71290"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">City &amp; State</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Mumbai, Maharashtra 400025"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Residential Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Flat 1402, Sea Breeze Towers, Prabhadevi"
              className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Date of Birth</label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Occupation</label>
              <input
                type="text"
                maxLength={80}
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                placeholder="e.g., Senior Product Architect"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">PAN Card Number</label>
              <input
                type="text"
                maxLength={10}
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                placeholder="ABCPD4829F"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Aadhaar Last 4 Digits ({maskAadhaarLast4(aadhaarLast4)})
              </label>
              <input
                type="text"
                maxLength={4}
                value={aadhaarLast4}
                onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="7842"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Registered Nominee</label>
              <input
                type="text"
                maxLength={120}
                value={nomineeName}
                onChange={(e) => setNomineeName(e.target.value)}
                placeholder="e.g., Meera Deshmukh"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Nominee Relationship</label>
              <select
                value={nomineeRelation}
                onChange={(e) => setNomineeRelation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
              >
                <option value="Spouse">Spouse</option>
                <option value="Parent">Parent</option>
                <option value="Child">Child</option>
                <option value="Sibling">Sibling</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          {profileErr && <p className="text-xs text-[var(--nb-error)]">{profileErr}</p>}

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>

        {/* Security & Transfer Limits */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--nb-border)]">
              <Shield className="w-4 h-4 text-[var(--nb-brand-text)]" />
              <h3 className="text-sm font-bold text-[var(--nb-ink)]">Security & Daily Transfer Limit</h3>
            </div>

            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-[var(--nb-ink)]">Two-Factor OTP Verification</p>
                  <p className="text-[var(--nb-muted)]">Require verification indicators on high-value &amp; security events</p>
                </div>
                <input
                  type="checkbox"
                  checked={twoFactor}
                  onChange={(e) => setTwoFactor(e.target.checked)}
                  className="w-4 h-4 accent-[var(--nb-primary)]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-[var(--nb-ink)]">Transaction &amp; Security Alerts</p>
                  <p className="text-[var(--nb-muted)]">Dispatch an alert to Notification Center on account security events</p>
                </div>
                <input
                  type="checkbox"
                  checked={loginAlerts}
                  onChange={(e) => setLoginAlerts(e.target.checked)}
                  className="w-4 h-4 accent-[var(--nb-primary)]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-[var(--nb-ink)]">Monthly e-Statement Digest</p>
                  <p className="text-[var(--nb-muted)]">Receive monthly INR statement summary notifications</p>
                </div>
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                  className="w-4 h-4 accent-[var(--nb-primary)]"
                />
              </label>
            </div>

            {userAccounts.length > 0 && (
              <div className="pt-3 border-t border-[var(--nb-border)] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                    Account for Daily Limit
                  </label>
                  <select
                    value={selectedLimitAcc}
                    onChange={(e) => handleAccountChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
                  >
                    {userAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountType} ({maskAccountNumber(acc.accountNumber)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                    Daily Limit (₹10,000 – ₹10,00,000)
                  </label>
                  <input
                    type="number"
                    min={10000}
                    max={1000000}
                    step={10000}
                    value={dailyLimitStr}
                    onChange={(e) => setDailyLimitStr(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
                  />
                </div>
              </div>
            )}

            {secErr && <p className="text-xs text-[var(--nb-error)]">{secErr}</p>}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handlePreferencesSave()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
              >
                {savingPrefs ? 'Saving...' : 'Save Security Preferences'}
              </button>
            </div>
          </div>

          {/* Cloud Identity & Sync Box */}
          <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-3">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--nb-border)]">
              <ShieldCheck className="w-4 h-4 text-[var(--nb-success)]" />
              <h3 className="text-sm font-bold text-[var(--nb-ink)]">Identity & Cloud Synchronization</h3>
            </div>
            <p className="text-xs text-[var(--nb-muted)] leading-relaxed">
              Your NexaBank workspace (<span className="font-mono text-[var(--nb-ink)]">{currentUser.email}</span>)
              is connected directly to Firebase Firestore. All account balances ({formatINR(userAccounts.reduce((s, a) => s + a.balance, 0))}),
              beneficiaries, and transaction ledgers are stored permanently in the centralized cloud
              database and sync automatically across your devices.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
