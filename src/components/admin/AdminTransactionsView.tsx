import React, { useMemo, useState } from 'react';
import { Download, Flag, Search } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { TransferRail } from '../../types/banking';
import {
  exportTransactionsToCSV,
  formatDateTime,
  formatINR,
} from '../../utils/formatters';
import { StatusText } from '../shared/StatusText';

export const AdminTransactionsView: React.FC = () => {
  const { store, setSelectedReceiptTx, adminToggleFlagTransaction, pushToast } = useBanking();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed' | 'flagged'>('all');
  const [railFilter, setRailFilter] = useState<'all' | TransferRail>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.transactions.filter((tx) => {
      if (statusFilter === 'flagged' && !tx.flagged) return false;
      if (statusFilter === 'completed' && tx.status !== 'completed') return false;
      if (statusFilter === 'failed' && tx.status !== 'failed') return false;
      if (railFilter !== 'all' && tx.rail !== railFilter) return false;
      if (!q) return true;
      const owner = store.users.find((u) => u.id === tx.userId);
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.counterpartyName.toLowerCase().includes(q) ||
        (owner?.fullName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [store.transactions, store.users, search, statusFilter, railFilter]);

  const handleExport = () => {
    exportTransactionsToCSV(filtered, `nexabank-admin-ledger-${new Date().toISOString().slice(0, 10)}.csv`);
    pushToast({
      type: 'success',
      sound: 'export',
      title: 'Bank-wide CSV exported',
      description: `${filtered.length} rows downloaded.`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Transaction Monitoring</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Real-time oversight of all customer transfers, deposits, failed attempts, and high-value alerts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md self-start sm:self-auto whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV ({filtered.length})</span>
        </button>
      </div>

      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[var(--nb-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search UTR, customer, payee..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md focus:bg-[var(--nb-input)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={railFilter}
              onChange={(e) => setRailFilter(e.target.value as 'all' | TransferRail)}
              className="px-3 py-1.5 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
              aria-label="Filter by rail"
            >
              <option value="all">All Rails</option>
              <option value="IMPS">IMPS</option>
              <option value="NEFT">NEFT</option>
              <option value="RTGS">RTGS</option>
              <option value="DEPOSIT">DEPOSIT</option>
              <option value="WITHDRAWAL">WITHDRAWAL</option>
              <option value="INTERNAL">INTERNAL</option>
            </select>

            <div className="inline-flex items-center bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md p-0.5">
              {(
                [
                  ['all', 'All'],
                  ['flagged', 'Flagged'],
                  ['failed', 'Failed'],
                  ['completed', 'Completed'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded ${
                    statusFilter === key ? 'bg-[var(--nb-surface)] text-[var(--nb-brand-text)] shadow-xs' : 'text-[var(--nb-muted)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                <th className="py-2.5 pl-6 pr-3">UTR / ID</th>
                <th className="py-2.5 px-3">Date & Time</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Description & Rail</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nb-border)]">
              {filtered.map((tx) => {
                const owner = store.users.find((u) => u.id === tx.userId);
                return (
                  <tr
                    key={tx.id}
                    onClick={() => setSelectedReceiptTx(tx)}
                    className={`hover:bg-[var(--nb-surface-hover)] cursor-pointer ${
                      tx.flagged ? 'bg-[var(--nb-warning)]/6' : ''
                    }`}
                  >
                    <td className="py-3 pl-6 pr-3 font-mono tabular-nums font-medium text-[var(--nb-link)] whitespace-nowrap">
                      {tx.id}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                      {formatDateTime(tx.timestamp)}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[var(--nb-ink)] whitespace-nowrap">
                      {owner?.fullName ?? 'Customer'}
                    </td>
                    <td className="py-3 px-3 max-w-[260px]">
                      <p className="font-medium text-[var(--nb-ink)] truncate">{tx.description}</p>
                      <p className="text-[11px] text-[var(--nb-muted)]">
                        {tx.rail} · {tx.counterpartyName}
                      </p>
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        tx.type === 'credit' ? 'text-[var(--nb-success)]' : 'text-[var(--nb-error)]'
                      }`}
                    >
                      {tx.type === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusText status={tx.status} />
                    </td>
                    <td
                      className="py-3 pl-3 pr-6 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => void adminToggleFlagTransaction(tx.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border ${
                          tx.flagged
                            ? 'text-[var(--nb-warning)] border-[var(--nb-warning)]/40 bg-[var(--nb-surface)]'
                            : 'text-[var(--nb-muted)] border-[var(--nb-border)] hover:text-[var(--nb-ink)]'
                        }`}
                      >
                        <Flag className="w-3 h-3" />
                        <span>{tx.flagged ? 'Clear Flag' : 'Flag'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
