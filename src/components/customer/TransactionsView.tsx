import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Download, RotateCcw, Search } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { TransactionCategory, TransactionStatus } from '../../types/banking';
import {
  exportTransactionsToCSV,
  formatDateOnly,
  formatDateTime,
  formatINR,
  maskAccountNumber,
} from '../../utils/formatters';
import { StatusText } from '../shared/StatusText';

type SortKey = 'timestamp' | 'amount' | 'balanceAfter';

export const TransactionsView: React.FC = () => {
  const { userAccounts, userTransactions, setSelectedReceiptTx, pushToast } = useBanking();

  const [search, setSearch] = useState('');
  const [accountId, setAccountId] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState<'all' | 'credit' | 'debit'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TransactionCategory>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const categories = useMemo(() => {
    return Array.from(new Set(userTransactions.map((t) => t.category))).sort();
  }, [userTransactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = userTransactions.filter((tx) => {
      if (accountId !== 'ALL' && tx.accountId !== accountId) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (fromDate && tx.timestamp.slice(0, 10) < fromDate) return false;
      if (toDate && tx.timestamp.slice(0, 10) > toDate) return false;
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.counterpartyName.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        tx.remarks.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'timestamp') {
        return (new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()) * mul;
      }
      return (a[sortKey] - b[sortKey]) * mul;
    });

    return list;
  }, [
    userTransactions,
    search,
    accountId,
    typeFilter,
    statusFilter,
    categoryFilter,
    fromDate,
    toDate,
    sortKey,
    sortDir,
  ]);

  const summary = useMemo(() => {
    let credits = 0;
    let debits = 0;
    for (const tx of filtered) {
      if (tx.status !== 'completed') continue;
      if (tx.type === 'credit') credits += tx.amount;
      else debits += tx.amount;
    }
    return { credits, debits, net: credits - debits };
  }, [filtered]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setAccountId('ALL');
    setTypeFilter('all');
    setStatusFilter('all');
    setCategoryFilter('all');
    setFromDate('');
    setToDate('');
    setSortKey('timestamp');
    setSortDir('desc');
  };

  const handleExportCSV = () => {
    if (filtered.length === 0) {
      pushToast({ type: 'warning', title: 'No transactions to export' });
      return;
    }
    exportTransactionsToCSV(filtered, `nexabank-transactions-${new Date().toISOString().slice(0, 10)}.csv`);
    pushToast({
      type: 'success',
      sound: 'export',
      title: 'CSV exported',
      description: `${filtered.length} transaction records downloaded.`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Transaction History</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Search, filter, sort, inspect receipts, or export your complete INR account ledger.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV ({filtered.length})</span>
        </button>
      </div>

      {/* Filters & Summary Container */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-4 space-y-3 border-b border-[var(--nb-border)]">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search UTR, payee, description..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)] focus:bg-[var(--nb-input)]"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                aria-label="Filter by account"
              >
                <option value="ALL">All Accounts</option>
                {userAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountType} ({maskAccountNumber(acc.accountNumber)})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | 'credit' | 'debit')}
                className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                aria-label="Filter by debit or credit"
              >
                <option value="all">All Types</option>
                <option value="credit">Credits Only</option>
                <option value="debit">Debits Only</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | TransactionCategory)}
                className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                aria-label="Filter by category"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | TransactionStatus)}
                className="px-3 py-1.5 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                aria-label="Filter by status"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
              </select>

              <div className="inline-flex items-center gap-1.5">
                <span className="text-[var(--nb-muted)]">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                />
              </div>
              <div className="inline-flex items-center gap-1.5">
                <span className="text-[var(--nb-muted)]">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                />
              </div>

              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--nb-muted)] hover:text-[var(--nb-ink)]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <span className="text-[var(--nb-muted)]">
                Credits: <strong className="text-[var(--nb-success)]">+{formatINR(summary.credits)}</strong>
              </span>
              <span className="text-[var(--nb-muted)]">
                Debits: <strong className="text-[var(--nb-error)]">-{formatINR(summary.debits)}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Table / Mobile Cards */}
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[var(--nb-ink)]">No matching transactions</p>
            <p className="text-xs text-[var(--nb-muted)] mt-1">
              Try clearing your search query or adjusting the date and status filters.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 px-3.5 py-1.5 text-xs font-semibold text-[var(--nb-brand-text)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)]"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                    <th className="py-2.5 pl-6 pr-3">Transaction ID</th>
                    <th className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('timestamp')}
                        className="inline-flex items-center gap-1 hover:text-[var(--nb-ink)]"
                      >
                        <span>Date & Time</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('amount')}
                        className="inline-flex items-center gap-1 hover:text-[var(--nb-ink)]"
                      >
                        <span>Debit</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">Credit</th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('balanceAfter')}
                        className="inline-flex items-center gap-1 hover:text-[var(--nb-ink)]"
                      >
                        <span>Balance After</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 pl-3 pr-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nb-border)]">
                  {filtered.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedReceiptTx(tx)}
                      className="hover:bg-[var(--nb-surface-hover)] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-6 pr-3 font-mono tabular-nums font-medium text-[var(--nb-link)] whitespace-nowrap">
                        {tx.id}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                        {formatDateTime(tx.timestamp)}
                      </td>
                      <td className="py-3 px-3 max-w-[290px]">
                        <p className="font-medium text-[var(--nb-ink)] truncate">{tx.description}</p>
                        <p className="text-[11px] text-[var(--nb-muted)] truncate">
                          {tx.rail} · {tx.counterpartyName} ({tx.counterpartyIfsc})
                        </p>
                      </td>
                      <td className="py-3 px-3 text-[var(--nb-muted)] whitespace-nowrap">{tx.category}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[var(--nb-error)] whitespace-nowrap">
                        {tx.type === 'debit' ? formatINR(tx.amount) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[var(--nb-success)] whitespace-nowrap">
                        {tx.type === 'credit' ? formatINR(tx.amount) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--nb-ink)] whitespace-nowrap">
                        {formatINR(tx.balanceAfter)}
                      </td>
                      <td className="py-3 pl-3 pr-6 text-right">
                        <StatusText status={tx.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Tablet/Mobile Responsive List */}
            <div className="lg:hidden divide-y divide-[var(--nb-border)]">
              {filtered.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setSelectedReceiptTx(tx)}
                  className="w-full text-left px-4 py-3.5 hover:bg-[var(--nb-surface-hover)] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--nb-ink)] truncate">{tx.description}</p>
                    <p className="text-[11px] font-mono text-[var(--nb-muted)] mt-0.5 truncate">
                      {tx.id} · {formatDateOnly(tx.timestamp)}
                    </p>
                    <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">
                      {tx.category} · {tx.rail}
                    </p>
                    <div className="mt-1">
                      <StatusText status={tx.status} />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        tx.type === 'credit' ? 'text-[var(--nb-success)]' : 'text-[var(--nb-error)]'
                      }`}
                    >
                      {tx.type === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-[var(--nb-muted)] mt-1">
                      Bal {formatINR(tx.balanceAfter)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
