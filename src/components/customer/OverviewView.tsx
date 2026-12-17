import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
} from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { CustomerNavId, TransferPrefill } from '../../types/banking';
import {
  formatDateOnly,
  formatDateTime,
  formatINR,
  getGreeting,
  maskAadhaarLast4,
  maskAccountNumber,
  maskPAN,
} from '../../utils/formatters';
import { MonthlyActivityChart } from '../shared/MonthlyActivityChart';
import { StatusText } from '../shared/StatusText';

interface OverviewViewProps {
  onNavigate: (nav: CustomerNavId) => void;
  onStartTransfer: (prefill?: TransferPrefill) => void;
  onOpenCashModal: (mode: 'deposit' | 'withdraw', accountId?: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  onNavigate,
  onStartTransfer,
  onOpenCashModal,
}) => {
  const { currentUser, userAccounts, userTransactions, userBeneficiaries, setSelectedReceiptTx } =
    useBanking();

  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');
  const [revealAcct, setRevealAcct] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const primaryAccount = userAccounts[0];
  const activeAccount =
    selectedAccountId === 'ALL'
      ? primaryAccount
      : userAccounts.find((a) => a.id === selectedAccountId) ?? primaryAccount;

  const scopedTransactions = useMemo(() => {
    if (selectedAccountId === 'ALL') return userTransactions;
    return userTransactions.filter((t) => t.accountId === selectedAccountId);
  }, [userTransactions, selectedAccountId]);

  const metrics = useMemo(() => {
    const totalAvailable =
      selectedAccountId === 'ALL'
        ? userAccounts.reduce((sum, a) => sum + a.balance, 0)
        : activeAccount?.balance ?? 0;

    let totalReceived = 0;
    let totalTransferred = 0;
    let completedCount = 0;

    for (const tx of scopedTransactions) {
      if (tx.status !== 'completed') continue;
      completedCount += 1;
      if (tx.type === 'credit') totalReceived += tx.amount;
      else totalTransferred += tx.amount;
    }

    return { totalAvailable, totalReceived, totalTransferred, completedCount };
  }, [userAccounts, activeAccount, selectedAccountId, scopedTransactions]);

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  if (!currentUser) return null;
  if (!activeAccount) {
    return (
      <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-8 text-center space-y-2">
        <p className="text-sm font-semibold text-[var(--nb-ink)]">Loading your bank account</p>
        <p className="text-xs text-[var(--nb-muted)]">
          Fetching your active INR account balances from the cloud ledger...
        </p>
      </div>
    );
  }

  const firstName = currentUser.fullName.split(' ')[0];
  const favoriteBeneficiaries = userBeneficiaries.filter((b) => b.isFavorite).slice(0, 3);
  const recentTxs = scopedTransactions.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Personalized Greeting & Account Scope Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-[22px] font-bold text-[var(--nb-ink)] tracking-tight">
            {getGreeting()}, {firstName}
          </h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Customer ID <span className="font-mono text-[var(--nb-ink)]">{currentUser.customerId}</span>
            {currentUser.accountTier && (
              <>
                <span className="mx-2" aria-hidden="true">·</span>
                <span className="font-semibold text-[var(--nb-brand-text)]">{currentUser.accountTier}</span>
              </>
            )}
            <span className="mx-2" aria-hidden="true">·</span>
            Branch <span className="text-[var(--nb-ink)]">{activeAccount.branchName}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            Updated {formatDateOnly(currentUser.lastLoginAt)}
          </p>
        </div>

        {userAccounts.length > 1 && (
          <div className="inline-flex items-center bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSelectedAccountId('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                selectedAccountId === 'ALL'
                  ? 'bg-[var(--nb-primary)] text-white'
                  : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
              }`}
            >
              All Accounts ({userAccounts.length})
            </button>
            {userAccounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => setSelectedAccountId(acc.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  selectedAccountId === acc.id
                    ? 'bg-[var(--nb-primary)] text-white'
                    : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
                }`}
              >
                {acc.accountType.split(' ')[0]} · {acc.accountNumber.slice(-4)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Unified Institutional Account Summary Surface */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Balance Anchor */}
          <div>
            <p className="text-xs font-medium text-[var(--nb-muted)]">
              {selectedAccountId === 'ALL'
                ? 'Total Available Balance (Combined)'
                : `Available Balance · ${activeAccount.accountType}`}
            </p>
            <p className="text-3xl sm:text-[34px] font-bold font-mono tabular-nums text-[var(--nb-brand-text)] tracking-tight mt-1">
              {formatINR(metrics.totalAvailable)}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--nb-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span>Account:</span>
                <span className="font-mono tabular-nums font-medium text-[var(--nb-ink)]">
                  {maskAccountNumber(activeAccount.accountNumber, revealAcct)}
                </span>
                <button
                  type="button"
                  onClick={() => setRevealAcct((v) => !v)}
                  className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)] p-0.5"
                  aria-label={revealAcct ? 'Mask account number' : 'Reveal account number'}
                >
                  {revealAcct ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('acct', activeAccount.accountNumber)}
                  className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)] p-0.5"
                  aria-label="Copy account number"
                >
                  {copiedKey === 'acct' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--nb-success)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </span>

              <span aria-hidden="true" className="hidden sm:inline text-[var(--nb-border)]">|</span>

              <span>
                Type: <span className="font-medium text-[var(--nb-ink)]">{activeAccount.accountType}</span>
              </span>

              <span aria-hidden="true" className="hidden sm:inline text-[var(--nb-border)]">|</span>

              <span className="inline-flex items-center gap-1.5">
                <span>IFSC:</span>
                <span className="font-mono font-medium text-[var(--nb-ink)]">{activeAccount.ifscCode}</span>
                <button
                  type="button"
                  onClick={() => handleCopy('ifsc', activeAccount.ifscCode)}
                  className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)] p-0.5"
                  aria-label="Copy IFSC code"
                >
                  {copiedKey === 'ifsc' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--nb-success)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </span>

              <span aria-hidden="true" className="hidden sm:inline text-[var(--nb-border)]">|</span>

              <StatusText status={activeAccount.status} />
            </div>
          </div>

          {/* Primary Quick Banking Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onStartTransfer()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md transition-colors whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Transfer Money</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCashModal('deposit', activeAccount.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
            >
              <ArrowDownLeft className="w-3.5 h-3.5 text-[var(--nb-success)]" />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCashModal('withdraw', activeAccount.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--nb-error)]" />
              <span>Withdraw</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('statements')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] hover:bg-[var(--nb-surface-hover)] border border-[var(--nb-border)] rounded-md transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--nb-link)]" />
              <span>Statement</span>
            </button>
          </div>
        </div>

        {/* Divided Horizontal Metric Strip */}
        <div className="border-t border-[var(--nb-border)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--nb-border)] bg-[var(--nb-surface-subtle)]">
          <div className="px-6 py-4">
            <p className="text-xs text-[var(--nb-muted)]">Available Funds</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--nb-ink)] mt-0.5">
              {formatINR(metrics.totalAvailable)}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">
              Daily transfer limit {formatINR(activeAccount.dailyTransferLimit, { whole: true })}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs text-[var(--nb-muted)]">Total Money Received</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--nb-success)] mt-0.5">
              +{formatINR(metrics.totalReceived)}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">All settled credits across ledger</p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs text-[var(--nb-muted)]">Total Money Transferred</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--nb-error)] mt-0.5">
              -{formatINR(metrics.totalTransferred)}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">All settled debits & bill payments</p>
          </div>
        </div>
      </section>

      {/* Customer Profile & KYC Details */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--nb-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--nb-ink)]">Customer Profile &amp; KYC Details</h3>
            <p className="text-xs text-[var(--nb-muted)] mt-0.5">
              CIF <span className="font-mono text-[var(--nb-ink)]">{currentUser.customerId}</span>
              {currentUser.accountTier && (
                <>
                  {' '}
                  · <span className="font-semibold text-[var(--nb-brand-text)]">{currentUser.accountTier}</span>{' '}
                  Relationship
                </>
              )}{' '}
              ·{' '}
              <span className="font-semibold text-[var(--nb-success)]">
                {currentUser.kycStatus === 'pending' ? 'KYC Pending' : 'Full KYC Verified'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="text-xs font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)] inline-flex items-center gap-1 self-start sm:self-auto whitespace-nowrap"
          >
            <span>Edit Profile &amp; KYC</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
          <div>
            <p className="text-[11px] font-medium text-[var(--nb-muted)]">Account Holder</p>
            <p className="font-semibold text-[var(--nb-ink)] mt-1">{currentUser.fullName}</p>
            <p className="text-[var(--nb-muted)] mt-0.5">
              {currentUser.occupation || 'Retail Banking Customer'}
              {currentUser.dateOfBirth ? ` · DOB ${formatDateOnly(currentUser.dateOfBirth)}` : ''}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-[var(--nb-muted)]">Registered Contact</p>
            <p className="font-mono font-medium text-[var(--nb-ink)] mt-1">{currentUser.phone || 'Not provided'}</p>
            <p className="text-[var(--nb-muted)] mt-0.5 truncate">{currentUser.email}</p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-[var(--nb-muted)]">Communication Address</p>
            <p className="font-medium text-[var(--nb-ink)] mt-1">
              {currentUser.address || 'Not provided'}
            </p>
            <p className="text-[var(--nb-muted)] mt-0.5">{currentUser.city || 'India'}</p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-[var(--nb-muted)]">Statutory KYC &amp; Nominee</p>
            <p className="font-mono font-medium text-[var(--nb-ink)] mt-1">
              PAN {maskPAN(currentUser.panNumber)} · Aadhaar {maskAadhaarLast4(currentUser.aadhaarLast4)}
            </p>
            <p className="text-[var(--nb-muted)] mt-0.5">
              Nominee:{' '}
              <span className="text-[var(--nb-ink)] font-medium">
                {currentUser.nomineeName
                  ? `${currentUser.nomineeName}${currentUser.nomineeRelation ? ` (${currentUser.nomineeRelation})` : ''}`
                  : 'Not registered'}
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Analytical Section: Monthly Activity Chart + Account Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[var(--nb-ink)]">Monthly Financial Activity</h3>
              <p className="text-xs text-[var(--nb-muted)] mt-0.5">
                Six-month comparison of settled inflows and outflows (INR)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('statements')}
              className="text-xs font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Full Statement</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MonthlyActivityChart transactions={scopedTransactions} />
        </section>

        <section className="lg:col-span-4 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--nb-ink)]">Account Activity Summary</h3>
            <p className="text-xs text-[var(--nb-muted)] mt-0.5">
              Snapshot of settlement metrics and quick payees
            </p>

            <dl className="mt-4 divide-y divide-[var(--nb-border)] text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">Settled Transactions</dt>
                <dd className="font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                  {metrics.completedCount}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">Net Position Change</dt>
                <dd
                  className={`font-mono tabular-nums font-semibold ${
                    metrics.totalReceived - metrics.totalTransferred >= 0
                      ? 'text-[var(--nb-success)]'
                      : 'text-[var(--nb-error)]'
                  }`}
                >
                  {metrics.totalReceived - metrics.totalTransferred >= 0 ? '+' : ''}
                  {formatINR(metrics.totalReceived - metrics.totalTransferred)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">Home Branch</dt>
                <dd className="text-[var(--nb-ink)] font-medium text-right truncate max-w-[180px]">
                  {activeAccount.branchName.split(',')[0]}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">MICR &amp; Clearing</dt>
                <dd className="font-mono text-[var(--nb-ink)] text-right">
                  400240002 · RBI / NPCI
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">PAN &amp; KYC Status</dt>
                <dd className="font-mono text-[var(--nb-ink)] text-right">
                  {maskPAN(currentUser.panNumber)} ·{' '}
                  <span className="text-[var(--nb-success)] font-sans font-semibold">
                    {currentUser.kycStatus === 'pending' ? 'Pending' : 'Verified'}
                  </span>
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">Registered Beneficiaries</dt>
                <dd className="font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                  {userBeneficiaries.length}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <dt className="text-[var(--nb-muted)]">Registered Nominee</dt>
                <dd className="text-[var(--nb-ink)] font-medium text-right truncate max-w-[180px]">
                  {currentUser.nomineeName
                    ? `${currentUser.nomineeName}${currentUser.nomineeRelation ? ` (${currentUser.nomineeRelation})` : ''}`
                    : 'Not Registered'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--nb-border)]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-[var(--nb-ink)]">
                Quick Transfer Payees ({userBeneficiaries.length})
              </span>
              <button
                type="button"
                onClick={() => onNavigate('beneficiaries')}
                className="text-[11px] font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
              >
                Manage
              </button>
            </div>
            {favoriteBeneficiaries.length === 0 ? (
              <p className="text-xs text-[var(--nb-muted)]">
                Mark frequent payees as favorites to send transfers in one click.
              </p>
            ) : (
              <div className="space-y-1.5">
                {favoriteBeneficiaries.map((ben) => (
                  <button
                    key={ben.id}
                    type="button"
                    onClick={() =>
                      onStartTransfer({
                        beneficiaryId: ben.id,
                        recipientName: ben.name,
                        accountNumber: ben.accountNumber,
                        ifscCode: ben.ifscCode,
                        bankName: ben.bankName,
                      })
                    }
                    className="w-full px-3 py-2 bg-[var(--nb-surface-subtle)] hover:bg-[var(--nb-surface-hover)] rounded-md flex items-center justify-between text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--nb-ink)] truncate">{ben.name}</p>
                      <p className="text-[11px] font-mono text-[var(--nb-muted)] truncate">
                        {maskAccountNumber(ben.accountNumber)} · {ben.ifscCode}
                      </p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--nb-link)] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Recent Transactions Table */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--nb-border)] flex items-center justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--nb-ink)]">Recent Transactions</h3>
            <p className="text-xs text-[var(--nb-muted)] mt-0.5">
              Select any entry to inspect or print the official transaction voucher
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="text-xs font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)] inline-flex items-center gap-1 whitespace-nowrap"
          >
            <span>All Transactions</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentTxs.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[var(--nb-ink)]">No transactions recorded yet</p>
            <p className="text-xs text-[var(--nb-muted)] mt-1">
              Initiate a transfer or cash/branch deposit to see ledger activity here.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                    <th className="py-2.5 pl-6 pr-3">Transaction ID</th>
                    <th className="py-2.5 px-3">Date & Time</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">Debit</th>
                    <th className="py-2.5 px-3 text-right">Credit</th>
                    <th className="py-2.5 px-3 text-right">Balance</th>
                    <th className="py-2.5 pl-3 pr-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nb-border)] text-xs">
                  {recentTxs.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedReceiptTx(tx)}
                      className="hover:bg-[var(--nb-surface-hover)] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-6 pr-3 font-mono tabular-nums text-[var(--nb-link)] font-medium whitespace-nowrap">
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

            {/* Mobile Stacked List */}
            <div className="md:hidden divide-y divide-[var(--nb-border)]">
              {recentTxs.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setSelectedReceiptTx(tx)}
                  className="w-full text-left px-4 py-3.5 hover:bg-[var(--nb-surface-hover)] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--nb-ink)] truncate">{tx.description}</p>
                    <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">
                      {tx.category} · {formatDateOnly(tx.timestamp)}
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
                    <p className="text-[11px] font-mono tabular-nums text-[var(--nb-muted)] mt-0.5">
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
