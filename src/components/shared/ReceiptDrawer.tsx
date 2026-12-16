import React, { useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { formatDateTime, formatINR, maskAccountNumber } from '../../utils/formatters';
import { NexaLogo } from './NexaLogo';
import { StatusText } from './StatusText';
import { NEXABANK_INSTITUTION } from '../../utils/indianBanks';

export const ReceiptDrawer: React.FC = () => {
  const { selectedReceiptTx, setSelectedReceiptTx, store } = useBanking();
  const [copied, setCopied] = useState(false);

  if (!selectedReceiptTx) return null;

  const account = store.accounts.find((a) => a.id === selectedReceiptTx.accountId);
  const owner = store.users.find((u) => u.id === selectedReceiptTx.userId);

  const handleCopyRef = () => {
    navigator.clipboard?.writeText(selectedReceiptTx.id);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0A1628]/50 dark:bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Transaction Receipt"
      onClick={() => setSelectedReceiptTx(null)}
    >
      <div
        className="w-full max-w-[480px] bg-[var(--nb-surface)] h-full border-l border-[var(--nb-border)] flex flex-col justify-between overflow-y-auto print-container"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--nb-border)] flex items-center justify-between no-print">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--nb-ink)]">Transaction Receipt</h2>
              <p className="text-xs text-[var(--nb-muted)]">Official INR Electronic Payment Advice</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedReceiptTx(null)}
              className="p-2 text-[var(--nb-muted)] hover:text-[var(--nb-ink)] hover:bg-[var(--nb-surface-hover)] rounded-md transition-colors"
              aria-label="Close receipt"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Receipt Body */}
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between pb-5 border-b border-[var(--nb-border)]">
              <NexaLogo size="sm" />
              <StatusText status={selectedReceiptTx.status} />
            </div>

            <div>
              <p className="text-xs text-[var(--nb-muted)] mb-1">
                {selectedReceiptTx.type === 'credit' ? 'Amount Credited' : 'Amount Debited'}
              </p>
              <p
                className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                  selectedReceiptTx.type === 'credit' ? 'text-[var(--nb-success)]' : 'text-[var(--nb-error)]'
                }`}
              >
                {selectedReceiptTx.type === 'credit' ? '+' : '-'}
                {formatINR(selectedReceiptTx.amount)}
              </p>
              <p className="text-xs text-[var(--nb-muted)] mt-1 font-mono tabular-nums">
                {formatDateTime(selectedReceiptTx.timestamp)}
              </p>
            </div>

            <div className="border-t border-b border-[var(--nb-border)] divide-y divide-[var(--nb-border)] text-sm">
              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Reference / UTR</span>
                <span className="inline-flex items-center gap-2 font-mono tabular-nums text-[var(--nb-ink)] font-medium">
                  {selectedReceiptTx.id}
                  <button
                    type="button"
                    onClick={handleCopyRef}
                    className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)] no-print"
                    aria-label="Copy transaction reference"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[var(--nb-success)]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Account Holder</span>
                <span className="text-[var(--nb-ink)] font-medium text-right">{owner?.fullName ?? 'Customer'}</span>
              </div>

              {account && (
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Account</span>
                  <span className="font-mono tabular-nums text-[var(--nb-ink)] text-right">
                    {account.accountType} · {maskAccountNumber(account.accountNumber)}
                  </span>
                </div>
              )}

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Counterparty</span>
                <span className="text-[var(--nb-ink)] font-medium text-right">
                  {selectedReceiptTx.counterpartyName}
                </span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Counterparty Account</span>
                <span className="font-mono tabular-nums text-[var(--nb-ink)] text-right">
                  {selectedReceiptTx.counterpartyAccount} · {selectedReceiptTx.counterpartyIfsc}
                </span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Payment Channel</span>
                <span className="text-[var(--nb-ink)] font-medium">{selectedReceiptTx.rail}</span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Category</span>
                <span className="text-[var(--nb-ink)]">{selectedReceiptTx.category}</span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--nb-muted)]">Balance After Transaction</span>
                <span className="font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                  {formatINR(selectedReceiptTx.balanceAfter)}
                </span>
              </div>

              <div className="py-3">
                <span className="text-[var(--nb-muted)] block mb-1">Description & Remarks</span>
                <p className="text-[var(--nb-ink)] font-medium">{selectedReceiptTx.description}</p>
                {selectedReceiptTx.remarks && (
                  <p className="text-xs text-[var(--nb-muted)] mt-0.5">{selectedReceiptTx.remarks}</p>
                )}
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--nb-muted)]">
              Issued by {NEXABANK_INSTITUTION.legalName}, {NEXABANK_INSTITUTION.registeredOffice}. UTR and
              transaction references follow Indian NPCI IMPS / RBI NEFT &amp; RTGS clearing standards.
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] flex items-center justify-end gap-3 no-print">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--nb-brand-text)] bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)] transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Receipt
          </button>
          <button
            type="button"
            onClick={() => setSelectedReceiptTx(null)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] rounded-md hover:bg-[var(--nb-secondary)] transition-colors whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
