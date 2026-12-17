import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
} from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { CustomerNavId } from '../../types/banking';
import {
  formatDateOnly,
  formatINR,
  maskAadhaarLast4,
  maskAccountNumber,
  maskPAN,
} from '../../utils/formatters';
import { StatusText } from '../shared/StatusText';

interface AccountsViewProps {
  onNavigate: (nav: CustomerNavId) => void;
  onStartTransfer: () => void;
  onOpenCashModal: (mode: 'deposit' | 'withdraw', accountId?: string) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  onNavigate,
  onStartTransfer,
  onOpenCashModal,
}) => {
  const { currentUser, userAccounts, userTransactions } = useBanking();
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(key);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const totalBalance = userAccounts.reduce((sum, a) => sum + a.balance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Accounts & Balances</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Inspect full account routing details, simulate deposits or withdrawals, and review daily limits.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-[var(--nb-muted)]">Total Combined Liquidity</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--nb-brand-text)]">
            {formatINR(totalBalance)}
          </p>
        </div>
      </div>

      {currentUser && (
        <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-[11px] text-[var(--nb-muted)]">Primary Account Holder</p>
            <p className="font-semibold text-[var(--nb-ink)] mt-0.5">{currentUser.fullName}</p>
            <p className="font-mono text-[11px] text-[var(--nb-muted)] mt-0.5">
              {currentUser.customerId} · {currentUser.accountTier ?? 'Imperia'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--nb-muted)]">PAN &amp; Aadhaar KYC</p>
            <p className="font-mono font-medium text-[var(--nb-ink)] mt-0.5">
              {maskPAN(currentUser.panNumber)} · {maskAadhaarLast4(currentUser.aadhaarLast4)}
            </p>
            <p className="text-[var(--nb-success)] font-semibold mt-0.5">
              {currentUser.kycStatus === 'pending' ? 'KYC Pending' : 'Full KYC Verified'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--nb-muted)]">Registered Contact</p>
            <p className="font-mono text-[var(--nb-ink)] mt-0.5">{currentUser.phone || 'Not provided'}</p>
            <p className="text-[var(--nb-muted)] truncate mt-0.5">{currentUser.email}</p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--nb-muted)]">Communication Address &amp; Nominee</p>
            <p className="text-[var(--nb-ink)] truncate mt-0.5">
              {currentUser.address ? `${currentUser.address}, ${currentUser.city}` : currentUser.city}
            </p>
            <p className="text-[var(--nb-muted)] mt-0.5">
              Nominee: {currentUser.nomineeName || 'Not Registered'}
            </p>
          </div>
        </section>
      )}

      {/* Individual Accounts */}
      <div className="space-y-4">
        {userAccounts.map((acc) => {
          const accTxs = userTransactions.filter((t) => t.accountId === acc.id && t.status === 'completed');
          const credits = accTxs.filter((t) => t.type === 'credit').reduce((s, t) => s + t.amount, 0);
          const debits = accTxs.filter((t) => t.type === 'debit').reduce((s, t) => s + t.amount, 0);
          const isRevealed = !!revealedIds[acc.id];

          return (
            <section
              key={acc.id}
              className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden"
            >
              <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-base font-bold text-[var(--nb-ink)]">{acc.accountType}</h3>
                    <span className="text-[var(--nb-border)]" aria-hidden="true">|</span>
                    <StatusText status={acc.status} />
                  </div>

                  <p className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-[var(--nb-brand-text)]">
                    {formatINR(acc.balance)}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[var(--nb-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span>Account No:</span>
                      <span className="font-mono tabular-nums font-medium text-[var(--nb-ink)]">
                        {maskAccountNumber(acc.accountNumber, isRevealed)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleReveal(acc.id)}
                        className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)]"
                        aria-label={isRevealed ? 'Hide account number' : 'Show account number'}
                      >
                        {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(`acct_${acc.id}`, acc.accountNumber)}
                        className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)]"
                        aria-label="Copy account number"
                      >
                        {copiedId === `acct_${acc.id}` ? (
                          <Check className="w-3.5 h-3.5 text-[var(--nb-success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </span>

                    <span className="inline-flex items-center gap-1.5">
                      <span>IFSC:</span>
                      <span className="font-mono font-medium text-[var(--nb-ink)]">{acc.ifscCode}</span>
                      <button
                        type="button"
                        onClick={() => copyText(`ifsc_${acc.id}`, acc.ifscCode)}
                        className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)]"
                        aria-label="Copy IFSC code"
                      >
                        {copiedId === `ifsc_${acc.id}` ? (
                          <Check className="w-3.5 h-3.5 text-[var(--nb-success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </span>

                    <span>
                      MICR: <span className="font-mono font-medium text-[var(--nb-ink)]">400240002</span>
                    </span>

                    <span>
                      Branch: <span className="text-[var(--nb-ink)]">{acc.branchName}</span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onStartTransfer}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md transition-colors whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>Transfer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCashModal('deposit', acc.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5 text-[var(--nb-success)]" />
                    <span>Simulate Deposit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCashModal('withdraw', acc.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-[var(--nb-error)]" />
                    <span>Withdraw</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('transactions')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
                  >
                    <span>Transactions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('statements')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--nb-link)]" />
                    <span>Statement</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[var(--nb-border)] text-xs">
                <div className="px-6 py-3.5">
                  <p className="text-[var(--nb-muted)]">Daily Transfer Limit</p>
                  <p className="font-mono tabular-nums font-semibold text-[var(--nb-ink)] mt-0.5">
                    {formatINR(acc.dailyTransferLimit)}
                  </p>
                </div>
                <div className="px-6 py-3.5">
                  <p className="text-[var(--nb-muted)]">Total Credits</p>
                  <p className="font-mono tabular-nums font-semibold text-[var(--nb-success)] mt-0.5">
                    +{formatINR(credits)}
                  </p>
                </div>
                <div className="px-6 py-3.5">
                  <p className="text-[var(--nb-muted)]">Total Debits</p>
                  <p className="font-mono tabular-nums font-semibold text-[var(--nb-error)] mt-0.5">
                    -{formatINR(debits)}
                  </p>
                </div>
                <div className="px-6 py-3.5">
                  <p className="text-[var(--nb-muted)]">Opened On</p>
                  <p className="font-mono tabular-nums font-medium text-[var(--nb-ink)] mt-0.5">
                    {formatDateOnly(acc.openedAt)}
                  </p>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Institutional Payment Rails Schedule */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--nb-border)]">
          <h3 className="text-[15px] font-bold text-[var(--nb-ink)]">INR Domestic Transfer Rail Reference (RBI / NPCI)</h3>
          <p className="text-xs text-[var(--nb-muted)] mt-0.5">
            Indian clearing rules and zero-fee digital transfer limits active on NexaBank India Ltd.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                <th className="py-2.5 pl-6 pr-3">Payment Rail</th>
                <th className="py-2.5 px-3">Clearing Network &amp; Window</th>
                <th className="py-2.5 px-3">Minimum Amount</th>
                <th className="py-2.5 px-3">Maximum Per Txn</th>
                <th className="py-2.5 pl-3 pr-6">Best Suited For</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nb-border)]">
              <tr>
                <td className="py-3 pl-6 pr-3 font-semibold text-[var(--nb-ink)]">IMPS</td>
                <td className="py-3 px-3 text-[var(--nb-muted)]">NPCI · 24×7 Instant (₹0 Online Fee)</td>
                <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-ink)]">₹1.00</td>
                <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-ink)]">₹5,00,000.00</td>
                <td className="py-3 pl-3 pr-6 text-[var(--nb-muted)]">Immediate person-to-person &amp; utility bill transfers</td>
              </tr>
              <tr>
                <td className="py-3 pl-6 pr-3 font-semibold text-[var(--nb-ink)]">NEFT</td>
                <td className="py-3 px-3 text-[var(--nb-muted)]">RBI · 24×7 Half-Hourly Batches (₹0 Online Fee)</td>
                <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-ink)]">₹1.00</td>
                <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-ink)]">Up to Daily Limit</td>
                <td className="py-3 pl-3 pr-6 text-[var(--nb-muted)]">Routine vendor, salary, and mutual fund SIP remittances</td>
              </tr>
              <tr>
                <td className="py-3 pl-6 pr-3 font-semibold text-[var(--nb-ink)]">RTGS</td>
                <td className="py-3 px-3 text-[var(--nb-muted)]">RBI · 24×7 Real-Time Gross (₹0 Online Fee)</td>
                <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-ink)]">₹2,00,000.00</td>
                <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-ink)]">Up to Daily Limit</td>
                <td className="py-3 pl-3 pr-6 text-[var(--nb-muted)]">High-value institutional and property settlements</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
