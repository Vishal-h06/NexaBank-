import React, { useMemo, useState } from 'react';
import { Lock, Search, SlidersHorizontal, Unlock, X } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { BankAccount } from '../../types/banking';
import { formatINR, maskAccountNumber } from '../../utils/formatters';
import { StatusText } from '../shared/StatusText';

export const AdminAccountsView: React.FC = () => {
  const {
    store,
    adminToggleAccountFreeze,
    adminUpdateAccountLimit,
    adminPostAdjustment,
  } = useBanking();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'frozen'>('all');
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [limitStr, setLimitStr] = useState('');
  const [adjType, setAdjType] = useState<'credit' | 'debit'>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjRemarks, setAdjRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const accounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.accounts
      .map((acc) => ({
        acc,
        owner: store.users.find((u) => u.id === acc.userId),
      }))
      .filter(({ acc }) => (statusFilter === 'all' ? true : acc.status === statusFilter))
      .filter(({ acc, owner }) => {
        if (!q) return true;
        return (
          acc.accountNumber.includes(q) ||
          acc.accountType.toLowerCase().includes(q) ||
          (owner?.fullName.toLowerCase().includes(q) ?? false)
        );
      });
  }, [store.accounts, store.users, search, statusFilter]);

  const openManageModal = (acc: BankAccount) => {
    setEditingAccount(acc);
    setLimitStr(String(acc.dailyTransferLimit));
    setAdjType('credit');
    setAdjAmount('');
    setAdjRemarks('');
    setModalError(null);
    setSubmitting(false);
  };

  const handleSaveLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || submitting) return;
    setModalError(null);
    setSubmitting(true);
    try {
      const res = await adminUpdateAccountLimit(editingAccount.id, parseFloat(limitStr));
      if (!res.ok) {
        setModalError(res.error ?? 'Failed to update limit.');
        return;
      }
      setEditingAccount(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || submitting) return;
    setModalError(null);
    setSubmitting(true);
    try {
      const res = await adminPostAdjustment(
        editingAccount.id,
        adjType,
        parseFloat(adjAmount) || 0,
        adjRemarks
      );
      if (!res.ok) {
        setModalError(res.error ?? 'Failed to post adjustment.');
        return;
      }
      setEditingAccount(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">Account Management</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Control account freeze states, adjust daily transfer ceilings, and post audited credit or debit adjustments.
        </p>
      </div>

      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[var(--nb-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search account number or holder..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md focus:bg-[var(--nb-input)]"
            />
          </div>

          <div className="inline-flex items-center bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md p-0.5 self-start sm:self-auto">
            {(['all', 'active', 'frozen'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded capitalize ${
                  statusFilter === st ? 'bg-[var(--nb-surface)] text-[var(--nb-brand-text)] shadow-xs' : 'text-[var(--nb-muted)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                <th className="py-2.5 pl-6 pr-3">Account Number</th>
                <th className="py-2.5 px-3">Account Holder</th>
                <th className="py-2.5 px-3">Type & IFSC</th>
                <th className="py-2.5 px-3 text-right">Available Balance</th>
                <th className="py-2.5 px-3 text-right">Daily Limit</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nb-border)]">
              {accounts.map(({ acc, owner }) => (
                <tr key={acc.id} className="hover:bg-[var(--nb-surface-hover)]">
                  <td className="py-3.5 pl-6 pr-3 font-mono tabular-nums font-semibold text-[var(--nb-brand-text)] whitespace-nowrap">
                    {maskAccountNumber(acc.accountNumber, true)}
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <p className="font-semibold text-[var(--nb-ink)]">{owner?.fullName ?? 'Unknown'}</p>
                    <p className="text-[11px] text-[var(--nb-muted)]">{owner?.customerId}</p>
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <p className="text-[var(--nb-ink)]">{acc.accountType}</p>
                    <p className="text-[11px] font-mono text-[var(--nb-muted)]">{acc.ifscCode}</p>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--nb-ink)] whitespace-nowrap">
                    {formatINR(acc.balance)}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                    {formatINR(acc.dailyTransferLimit, { whole: true })}
                  </td>
                  <td className="py-3.5 px-3">
                    <StatusText status={acc.status} />
                  </td>
                  <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openManageModal(acc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--nb-brand-text)] bg-[var(--nb-surface)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-hover)] rounded"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>Manage</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void adminToggleAccountFreeze(acc.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded border ${
                          acc.status === 'active'
                            ? 'text-[var(--nb-error)] border-[var(--nb-error)]/35 hover:bg-[var(--nb-error)]/5'
                            : 'text-[var(--nb-success)] border-[var(--nb-success)]/35 hover:bg-[var(--nb-success)]/5'
                        }`}
                      >
                        {acc.status === 'active' ? (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Freeze</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3" />
                            <span>Unfreeze</span>
                          </>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Manage Account Limit / Adjustment Modal */}
      {editingAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1628]/50 dark:bg-black/65 backdrop-blur-[1px]"
          onClick={() => setEditingAccount(null)}
        >
          <div
            className="w-full max-w-lg bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[var(--nb-border)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--nb-ink)]">
                  Manage Account · {maskAccountNumber(editingAccount.accountNumber, true)}
                </h3>
                <p className="text-xs text-[var(--nb-muted)]">
                  Current Balance:{' '}
                  <span className="font-mono font-semibold text-[var(--nb-ink)]">
                    {formatINR(editingAccount.balance)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="p-1 text-[var(--nb-muted)] hover:text-[var(--nb-ink)]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Update Daily Limit */}
              <form onSubmit={handleSaveLimit} className="space-y-3 pb-5 border-b border-[var(--nb-border)]">
                <h4 className="text-xs font-bold text-[var(--nb-ink)]">Update Daily Transfer Limit</h4>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={10000}
                    max={2500000}
                    step={10000}
                    value={limitStr}
                    onChange={(e) => setLimitStr(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md whitespace-nowrap"
                  >
                    {submitting ? 'Saving...' : 'Save Limit'}
                  </button>
                </div>
              </form>

              {/* Audited Ledger Adjustment */}
              <form onSubmit={handlePostAdjustment} className="space-y-3">
                <h4 className="text-xs font-bold text-[var(--nb-ink)]">Post Audited Ledger Adjustment</h4>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as 'credit' | 'debit')}
                    className="px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
                  >
                    <option value="credit">Credit Account (+)</option>
                    <option value="debit">Debit Account (-)</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    placeholder="Amount (INR)"
                    className="px-3 py-2 text-xs font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={adjRemarks}
                  onChange={(e) => setAdjRemarks(e.target.value)}
                  placeholder="Audit justification (e.g., Interest credit / Fee reversal)"
                  className="w-full px-3 py-2 text-xs border border-[var(--nb-border)] rounded-md"
                />
                {modalError && <p className="text-xs text-[var(--nb-error)]">{modalError}</p>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setEditingAccount(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-[var(--nb-muted)] border border-[var(--nb-border)] rounded-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
                  >
                    {submitting ? 'Posting...' : 'Post Adjustment'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
