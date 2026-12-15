import React, { useMemo } from 'react';
import { ArrowRight, Flag } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { AdminNavId } from '../../types/banking';
import { formatDateOnly, formatDateTime, formatINR } from '../../utils/formatters';
import { MonthlyActivityChart } from '../shared/MonthlyActivityChart';
import { StatusText } from '../shared/StatusText';

interface AdminOverviewViewProps {
  onNavigate: (nav: AdminNavId) => void;
}

export const AdminOverviewView: React.FC<AdminOverviewViewProps> = ({ onNavigate }) => {
  const { store, setSelectedReceiptTx, adminUpdateTicketStatus } = useBanking();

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
                      adminUpdateTicketStatus(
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
    </div>
  );
};
