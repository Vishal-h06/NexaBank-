import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Flag, Save, Settings } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { AdminNavId } from '../../types/banking';
import { formatDateOnly, formatDateTime, formatINR } from '../../utils/formatters';
import { MonthlyActivityChart } from '../shared/MonthlyActivityChart';
import { StatusText } from '../shared/StatusText';

interface AdminOverviewViewProps {
  onNavigate: (nav: AdminNavId) => void;
}

export const AdminOverviewView: React.FC<AdminOverviewViewProps> = ({ onNavigate }) => {
  const {
    store,
    systemSettings,
    setSelectedReceiptTx,
    adminUpdateTicketStatus,
    adminUpdateSystemSettings,
  } = useBanking();

  const [defaultLimitStr, setDefaultLimitStr] = useState(
    String(systemSettings?.defaultDailyLimit ?? 200000)
  );
  const [maxTransferStr, setMaxTransferStr] = useState(
    String(systemSettings?.maxSingleTransfer ?? 1000000)
  );
  const [maintenanceBanner, setMaintenanceBanner] = useState(
    systemSettings?.maintenanceBanner ?? ''
  );
  const [allowNewRegistrations, setAllowNewRegistrations] = useState(
    systemSettings?.allowNewRegistrations ?? true
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    if (!systemSettings) return;
    setDefaultLimitStr(String(systemSettings.defaultDailyLimit));
    setMaxTransferStr(String(systemSettings.maxSingleTransfer));
    setMaintenanceBanner(systemSettings.maintenanceBanner ?? '');
    setAllowNewRegistrations(systemSettings.allowNewRegistrations);
  }, [systemSettings]);

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSettingsError(null);
    setSavingSettings(true);
    try {
      const res = await adminUpdateSystemSettings({
        defaultDailyLimit: parseFloat(defaultLimitStr) || 200000,
        maxSingleTransfer: parseFloat(maxTransferStr) || 1000000,
        maintenanceBanner: maintenanceBanner.trim(),
        allowNewRegistrations,
      });
      if (!res.ok) setSettingsError(res.error ?? 'Failed to save system settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const metrics = useMemo(() => {
    const customers = store.users.filter((u) => u.role === 'customer');
    const activeCustomers = customers.filter((u) => u.status === 'active').length;
    const totalDeposits = store.accounts.reduce((sum, a) => sum + a.balance, 0);
    const frozenAccounts = store.accounts.filter((a) => a.status === 'frozen').length;
    const settledTxs = store.transactions.filter((t) => t.status === 'completed');
    const totalVolume = settledTxs.reduce((sum, t) => sum + t.amount, 0);
    const flaggedCount = store.transactions.filter((t) => t.flagged).length;
    const failedCount = store.transactions.filter((t) => t.status === 'failed').length;

    return {
      totalCustomers: customers.length,
      activeCustomers,
      totalDeposits,
      totalAccounts: store.accounts.length,
      frozenAccounts,
      settledCount: settledTxs.length,
      totalVolume,
      flaggedCount,
      failedCount,
    };
  }, [store]);

  const flaggedTxs = useMemo(
    () => store.transactions.filter((t) => t.flagged || t.status === 'failed').slice(0, 5),
    [store.transactions]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">System Overview</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Consolidated bank-wide deposits, retail account health, settlement throughput, and compliance queues.
        </p>
      </div>

      {/* Unified Institutional KPI Strip */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--nb-border)]">
          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Total Retail Deposits</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-brand-text)] mt-1">
              {formatINR(metrics.totalDeposits)}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1">
              Across {metrics.totalAccounts} ledger accounts ({metrics.frozenAccounts} frozen)
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Registered Customers</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-ink)] mt-1">
              {metrics.totalCustomers}
            </p>
            <p className="text-[11px] text-[var(--nb-success)] mt-1">
              {metrics.activeCustomers} active · {metrics.totalCustomers - metrics.activeCustomers} suspended
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Settled Ledger Volume</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-ink)] mt-1">
              {formatINR(metrics.totalVolume, { compact: true })}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1 font-mono tabular-nums">
              {metrics.settledCount} completed entries
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Alerts & Exceptions</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-error)] mt-1">
              {metrics.flaggedCount + metrics.failedCount}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1">
              {metrics.flaggedCount} flagged · {metrics.failedCount} failed attempts
            </p>
          </div>
        </div>
      </section>

      {/* Bank-wide Monthly Activity + Compliance Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[var(--nb-ink)]">Bank-Wide Transaction Throughput</h3>
              <p className="text-xs text-[var(--nb-muted)] mt-0.5">
                Aggregate settled credits and debits across all retail accounts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin_statistics')}
              className="text-xs font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Detailed Analytics</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MonthlyActivityChart transactions={store.transactions} />
        </section>

        <section className="lg:col-span-4 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[var(--nb-border)] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Flagged & Failed Queue</h3>
            <button
              type="button"
              onClick={() => onNavigate('admin_transactions')}
              className="text-xs font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
            >
              Monitor All
            </button>
          </div>
          <div className="divide-y divide-[var(--nb-border)] flex-1">
            {flaggedTxs.length === 0 ? (
              <p className="p-5 text-xs text-[var(--nb-muted)]">No flagged or failed transactions.</p>
            ) : (
              flaggedTxs.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setSelectedReceiptTx(tx)}
                  className="w-full text-left px-5 py-3.5 hover:bg-[var(--nb-surface-hover)] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-[var(--nb-link)]">{tx.id}</span>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                      {formatINR(tx.amount)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--nb-ink)] truncate mt-0.5">{tx.description}</p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--nb-muted)]">
                    <span>{formatDateTime(tx.timestamp)}</span>
                    {tx.flagged ? (
                      <span className="inline-flex items-center gap-1 text-[var(--nb-warning)] font-medium">
                        <Flag className="w-3 h-3" />
                        <span>Flagged</span>
                      </span>
                    ) : (
                      <StatusText status={tx.status} />
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Customer Support Cases */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--nb-border)] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Customer Support Queue</h3>
            <p className="text-xs text-[var(--nb-muted)] mt-0.5">
              Service requests logged by retail customers via Help & Support
            </p>
          </div>
        </div>
        <div className="divide-y divide-[var(--nb-border)]">
          {store.supportTickets.map((tkt) => (
            <div
              key={tkt.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-[var(--nb-link)]">{tkt.id}</span>
                  <span className="text-[var(--nb-ink)] font-medium">· {tkt.userName}</span>
                  <span className="text-[var(--nb-muted)]">· {tkt.category}</span>
                  <span className="text-[var(--nb-muted)] font-mono">· {formatDateOnly(tkt.createdAt)}</span>
                </div>
                <p className="text-sm font-semibold text-[var(--nb-ink)] mt-0.5">{tkt.subject}</p>
                <p className="text-xs text-[var(--nb-muted)] mt-0.5">{tkt.message}</p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <StatusText status={tkt.status} />
                {tkt.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() =>
                      void adminUpdateTicketStatus(
                        tkt.id,
                        tkt.status === 'open' ? 'in_review' : 'resolved'
                      )
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-[var(--nb-brand-text)] bg-[var(--nb-surface)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-hover)] rounded whitespace-nowrap"
                  >
                    {tkt.status === 'open' ? 'Start Review' : 'Mark Resolved'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Admin Dashboard Settings */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6">
        <div className="flex items-center gap-2 pb-3 border-b border-[var(--nb-border)]">
          <Settings className="w-4 h-4 text-[var(--nb-brand-text)]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Admin Dashboard &amp; Policy Settings</h3>
            <p className="text-xs text-[var(--nb-muted)]">
              Global banking limits, portal announcement banner, and customer registration controls saved permanently to the database.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSystemSettings} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Default Daily Limit (INR)
              </label>
              <input
                type="number"
                min={10000}
                max={5000000}
                step={10000}
                required
                value={defaultLimitStr}
                onChange={(e) => setDefaultLimitStr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Max Single Transfer (INR)
              </label>
              <input
                type="number"
                min={10000}
                max={10000000}
                step={10000}
                required
                value={maxTransferStr}
                onChange={(e) => setMaxTransferStr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--nb-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowNewRegistrations}
                  onChange={(e) => setAllowNewRegistrations(e.target.checked)}
                  className="w-4 h-4 accent-[var(--nb-primary)]"
                />
                <span>Allow New Customer Registrations</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
              Global Announcement / Maintenance Banner (Optional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={maintenanceBanner}
              onChange={(e) => setMaintenanceBanner(e.target.value)}
              placeholder="Leave blank for normal operation, or enter a bank-wide notice..."
              className="w-full px-3 py-2 text-xs border border-[var(--nb-border)] rounded-md"
            />
          </div>

          {settingsError && <p className="text-xs text-[var(--nb-error)]">{settingsError}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Saving...' : 'Save System Settings'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
