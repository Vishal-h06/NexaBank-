import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import {
  exportTransactionsToCSV,
  formatDateOnly,
  formatDateTime,
  formatINR,
  maskAccountNumber,
  maskPAN,
} from '../../utils/formatters';
import { NexaLogo } from '../shared/NexaLogo';
import { NEXABANK_INSTITUTION } from '../../utils/indianBanks';

type PeriodPreset = '30d' | '90d' | '180d' | 'all' | 'custom';

export const StatementsView: React.FC = () => {
  const { currentUser, userAccounts, userTransactions, pushToast } = useBanking();
  const [accountId, setAccountId] = useState(userAccounts[0]?.id ?? '');
  const [preset, setPreset] = useState<PeriodPreset>('90d');
  const [customFrom, setCustomFrom] = useState('2026-09-01');
  const [customTo, setCustomTo] = useState('2026-12-31');

  const selectedAccount = userAccounts.find((a) => a.id === accountId) ?? userAccounts[0];

  const { statementTxs, openingBalance, closingBalance, totalCredits, totalDebits, periodLabel } =
    useMemo(() => {
      if (!selectedAccount) {
        return {
          statementTxs: [],
          openingBalance: 0,
          closingBalance: 0,
          totalCredits: 0,
          totalDebits: 0,
          periodLabel: '',
        };
      }

      const anchor = Date.now();
      const dayMs = 86400000;
      let startMs = 0;
      let endMs = anchor + dayMs;
      let label = 'All Available History';

      if (preset === '30d') {
        startMs = anchor - 30 * dayMs;
        label = 'Last 30 Days';
      } else if (preset === '90d') {
        startMs = anchor - 90 * dayMs;
        label = 'Last 90 Days';
      } else if (preset === '180d') {
        startMs = anchor - 180 * dayMs;
        label = 'Last 6 Months';
      } else if (preset === 'custom') {
        startMs = new Date(`${customFrom}T00:00:00Z`).getTime();
        endMs = new Date(`${customTo}T23:59:59Z`).getTime();
        label = `${customFrom} to ${customTo}`;
      }

      const accTxsAsc = userTransactions
        .filter((t) => t.accountId === selectedAccount.id && t.status === 'completed')
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      const inWindow = accTxsAsc.filter((t) => {
        const ts = new Date(t.timestamp).getTime();
        return ts >= startMs && ts <= endMs;
      });

      const credits = inWindow
        .filter((t) => t.type === 'credit')
        .reduce((s, t) => s + t.amount, 0);
      const debits = inWindow
        .filter((t) => t.type === 'debit')
        .reduce((s, t) => s + t.amount, 0);

      let closing = selectedAccount.balance;
      if (inWindow.length > 0) {
        closing = inWindow[inWindow.length - 1].balanceAfter;
      }
      const opening = Math.round((closing - credits + debits) * 100) / 100;

      return {
        statementTxs: [...inWindow].reverse(),
        openingBalance: opening,
        closingBalance: closing,
        totalCredits: credits,
        totalDebits: debits,
        periodLabel: label,
      };
    }, [selectedAccount, userTransactions, preset, customFrom, customTo]);

  if (!currentUser || !selectedAccount) return null;

  const handleDownloadCSV = () => {
    if (statementTxs.length === 0) {
      pushToast({ type: 'warning', title: 'No settled transactions in selected period' });
      return;
    }
    exportTransactionsToCSV(
      statementTxs,
      `nexabank-statement-${selectedAccount.accountNumber.slice(-4)}-${preset}.csv`
    );
    pushToast({
      type: 'success',
      sound: 'export',
      title: 'Statement CSV downloaded',
      description: `${statementTxs.length} settled ledger rows exported.`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Account Statements</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Generate reconciled INR account statements for printing or CSV bookkeeping export.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-hover)] rounded-md whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Statement</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCSV}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      {/* Statement Controls */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedAccount.id}
            onChange={(e) => setAccountId(e.target.value)}
            className="px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
            aria-label="Select account for statement"
          >
            {userAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.accountType} ({maskAccountNumber(acc.accountNumber)})
              </option>
            ))}
          </select>

          <div className="inline-flex items-center bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md p-0.5">
            {(
              [
                ['30d', '30 Days'],
                ['90d', '90 Days'],
                ['180d', '6 Months'],
                ['all', 'All Time'],
                ['custom', 'Custom'],
              ] as [PeriodPreset, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  preset === key ? 'bg-[var(--nb-surface)] text-[var(--nb-brand-text)] shadow-xs' : 'text-[var(--nb-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2.5 py-1.5 font-mono border border-[var(--nb-border)] rounded-md"
            />
            <span className="text-[var(--nb-muted)]">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2.5 py-1.5 font-mono border border-[var(--nb-border)] rounded-md"
            />
          </div>
        )}
      </section>

      {/* Printable Institutional Statement Document */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden print-container">
        {/* Letterhead */}
        <div className="p-6 border-b border-[var(--nb-border)] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <NexaLogo size="sm" />
            <p className="text-xs text-[var(--nb-muted)] mt-2">
              {NEXABANK_INSTITUTION.legalName} · {selectedAccount.branchName} · IFSC {selectedAccount.ifscCode} · MICR {NEXABANK_INSTITUTION.defaultMicr}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">
              Regd. Office: {NEXABANK_INSTITUTION.registeredOffice}
            </p>
          </div>
          <div className="text-left sm:text-right text-xs">
            <p className="font-bold text-[var(--nb-ink)] text-sm">Statement of Account (INR)</p>
            <p className="text-[var(--nb-muted)] mt-0.5">Period: {periodLabel}</p>
            <p className="text-[var(--nb-muted)] font-mono tabular-nums mt-0.5">
              Generated {formatDateOnly(new Date().toISOString())}
            </p>
          </div>
        </div>

        {/* Account Holder Metadata */}
        <div className="px-6 py-4 border-b border-[var(--nb-border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-[var(--nb-muted)]">Account Holder</p>
            <p className="font-semibold text-[var(--nb-ink)] mt-0.5">{currentUser.fullName}</p>
            {currentUser.address && (
              <p className="text-[var(--nb-muted)]">{currentUser.address}</p>
            )}
            <p className="text-[var(--nb-muted)]">{currentUser.city}</p>
            {currentUser.phone && (
              <p className="font-mono text-[11px] text-[var(--nb-muted)] mt-0.5">{currentUser.phone}</p>
            )}
          </div>
          <div>
            <p className="text-[var(--nb-muted)]">Customer ID &amp; PAN</p>
            <p className="font-mono font-semibold text-[var(--nb-ink)] mt-0.5">{currentUser.customerId}</p>
            <p className="font-mono text-[11px] text-[var(--nb-muted)] mt-0.5">
              PAN: {maskPAN(currentUser.panNumber)}
            </p>
          </div>
          <div>
            <p className="text-[var(--nb-muted)]">Account Number</p>
            <p className="font-mono tabular-nums font-semibold text-[var(--nb-ink)] mt-0.5">
              {maskAccountNumber(selectedAccount.accountNumber, true)}
            </p>
          </div>
          <div>
            <p className="text-[var(--nb-muted)]">Account Type &amp; Nominee</p>
            <p className="font-semibold text-[var(--nb-ink)] mt-0.5">{selectedAccount.accountType}</p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-0.5">
              Nominee:{' '}
              {currentUser.nomineeName
                ? `${currentUser.nomineeName}${currentUser.nomineeRelation ? ` (${currentUser.nomineeRelation})` : ''}`
                : 'Not Registered'}
            </p>
          </div>
        </div>

        {/* Reconciliation Strip */}
        <div className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[var(--nb-border)] text-xs">
          <div className="px-6 py-3.5">
            <p className="text-[var(--nb-muted)]">Opening Balance</p>
            <p className="font-mono tabular-nums font-bold text-[var(--nb-ink)] text-sm mt-0.5">
              {formatINR(openingBalance)}
            </p>
          </div>
          <div className="px-6 py-3.5">
            <p className="text-[var(--nb-muted)]">Total Credits</p>
            <p className="font-mono tabular-nums font-bold text-[var(--nb-success)] text-sm mt-0.5">
              +{formatINR(totalCredits)}
            </p>
          </div>
          <div className="px-6 py-3.5">
            <p className="text-[var(--nb-muted)]">Total Debits</p>
            <p className="font-mono tabular-nums font-bold text-[var(--nb-error)] text-sm mt-0.5">
              -{formatINR(totalDebits)}
            </p>
          </div>
          <div className="px-6 py-3.5">
            <p className="text-[var(--nb-muted)]">Closing Balance</p>
            <p className="font-mono tabular-nums font-bold text-[var(--nb-brand-text)] text-sm mt-0.5">
              {formatINR(closingBalance)}
            </p>
          </div>
        </div>

        {/* Itemized Statement Ledger */}
        {statementTxs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--nb-muted)]">
            No settled transactions fall within the selected statement period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                  <th className="py-2.5 pl-6 pr-3">Date & Time</th>
                  <th className="py-2.5 px-3">Ref / UTR</th>
                  <th className="py-2.5 px-3">Particulars</th>
                  <th className="py-2.5 px-3 text-right">Debit</th>
                  <th className="py-2.5 px-3 text-right">Credit</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nb-border)]">
                {statementTxs.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pl-6 pr-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                      {formatDateTime(tx.timestamp)}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[var(--nb-link)] whitespace-nowrap">
                      {tx.id}
                    </td>
                    <td className="py-3 px-3 max-w-[300px]">
                      <p className="font-medium text-[var(--nb-ink)]">{tx.description}</p>
                      <p className="text-[11px] text-[var(--nb-muted)]">
                        {tx.rail} · {tx.remarks}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--nb-error)] whitespace-nowrap">
                      {tx.type === 'debit' ? formatINR(tx.amount) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--nb-success)] whitespace-nowrap">
                      {tx.type === 'credit' ? formatINR(tx.amount) : '—'}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right font-mono tabular-nums font-medium text-[var(--nb-ink)] whitespace-nowrap">
                      {formatINR(tx.balanceAfter)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-6 py-3.5 border-t border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] text-[var(--nb-muted)]">
          {NEXABANK_INSTITUTION.legalName} · Regd. Office: {NEXABANK_INSTITUTION.registeredOffice} · Customer Care: {NEXABANK_INSTITUTION.tollFree} · RBI / NPCI Clearing Statement Format (INR)
        </div>
      </section>
    </div>
  );
};
