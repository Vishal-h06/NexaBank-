import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { formatINR, maskAccountNumber } from '../../utils/formatters';

interface CashActionModalProps {
  mode: 'deposit' | 'withdraw' | null;
  defaultAccountId?: string;
  onClose: () => void;
}

const PRESETS = [5000, 10000, 25000, 50000];

export const CashActionModal: React.FC<CashActionModalProps> = ({
  mode,
  defaultAccountId,
  onClose,
}) => {
  const { userAccounts, simulateDeposit, simulateWithdrawal, setSelectedReceiptTx } = useBanking();
  const [accountId, setAccountId] = useState(defaultAccountId ?? userAccounts[0]?.id ?? '');
  const [amountStr, setAmountStr] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode) {
      setAccountId(defaultAccountId ?? userAccounts[0]?.id ?? '');
      setAmountStr('');
      setRemarks('');
      setError(null);
      setSubmitting(false);
    }
  }, [mode, defaultAccountId, userAccounts]);

  if (!mode) return null;

  const selectedAccount = userAccounts.find((a) => a.id === accountId) ?? userAccounts[0];
  const parsedAmount = parseFloat(amountStr) || 0;
  const previewBalance = selectedAccount
    ? mode === 'deposit'
      ? selectedAccount.balance + parsedAmount
      : selectedAccount.balance - parsedAmount
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (!selectedAccount) {
      setError('No active account selected.');
      return;
    }
    setSubmitting(true);
    try {
      const res =
        mode === 'deposit'
          ? await simulateDeposit(selectedAccount.id, parsedAmount, remarks)
          : await simulateWithdrawal(selectedAccount.id, parsedAmount, remarks);

      if (!res.ok) {
        setError(res.error ?? 'Unable to complete transaction.');
        return;
      }
      onClose();
      if (res.data) {
        setSelectedReceiptTx(res.data);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1628]/50 dark:bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[var(--nb-border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {mode === 'deposit' ? (
              <ArrowDownLeft className="w-4 h-4 text-[var(--nb-success)]" />
            ) : (
              <ArrowUpRight className="w-4 h-4 text-[var(--nb-error)]" />
            )}
            <h3 className="text-[15px] font-semibold text-[var(--nb-ink)]">
              {mode === 'deposit' ? 'Cash / Branch Deposit' : 'ATM / Branch Withdrawal'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--nb-muted)] hover:text-[var(--nb-ink)] rounded-md"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-[var(--nb-muted)]">
            {mode === 'deposit'
              ? 'Record an instant INR cash or branch deposit into your selected NexaBank account.'
              : 'Record an ATM or branch cash withdrawal from your available INR balance.'}
          </p>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
              Select Account
            </label>
            <select
              value={selectedAccount?.id ?? ''}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
            >
              {userAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.accountType} ({maskAccountNumber(acc.accountNumber)}) — {formatINR(acc.balance)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
              Amount (INR)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-[var(--nb-muted)]">
                ₹
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full pl-8 pr-3 py-2.5 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
              />
            </div>
            <div className="flex flex-wrap gap-2 mt-2">
              {PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmountStr(String(val))}
                  className="px-2.5 py-1 text-xs font-mono tabular-nums text-[var(--nb-link)] bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded hover:border-[var(--nb-link)] transition-colors"
                >
                  {formatINR(val, { whole: true })}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
              Remarks (Optional)
            </label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              maxLength={80}
              placeholder={mode === 'deposit' ? 'e.g., Cash deposit at Bandra branch' : 'e.g., ATM cash withdrawal'}
              className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
            />
          </div>

          {selectedAccount && parsedAmount > 0 && (
            <div className="px-3.5 py-2.5 bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md flex items-center justify-between text-xs">
              <span className="text-[var(--nb-muted)]">Projected Balance</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  previewBalance < 0 ? 'text-[var(--nb-error)]' : 'text-[var(--nb-ink)]'
                }`}
              >
                {formatINR(previewBalance)}
              </span>
            </div>
          )}

          {error && (
            <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[var(--nb-muted)] hover:text-[var(--nb-ink)] border border-[var(--nb-border)] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md transition-colors"
            >
              {submitting
                ? 'Processing...'
                : mode === 'deposit'
                ? 'Confirm Deposit'
                : 'Confirm Withdrawal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
