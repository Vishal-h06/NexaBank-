import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Printer,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { InternalAccountLookup, useBanking } from '../../context/BankingContext';
import {
  CustomerNavId,
  Transaction,
  TransactionCategory,
  TransferPrefill,
  TransferRail,
} from '../../types/banking';
import {
  formatDateTime,
  formatINR,
  maskAccountNumber,
  validateIFSC,
} from '../../utils/formatters';
import { NexaLogo } from '../shared/NexaLogo';
import { StatusText } from '../shared/StatusText';
import { lookupIndianBankByIfsc } from '../../utils/indianBanks';

interface TransferViewProps {
  prefill?: TransferPrefill | null;
  onClearPrefill: () => void;
  onNavigate: (nav: CustomerNavId) => void;
}

const CATEGORIES: TransactionCategory[] = [
  'Fund Transfer',
  'Rent & Housing',
  'Utilities & Bills',
  'Investments & SIP',
  'Dining & Retail',
  'General',
];

export const TransferView: React.FC<TransferViewProps> = ({
  prefill,
  onClearPrefill,
  onNavigate,
}) => {
  const { userAccounts, userBeneficiaries, lookupInternalAccount, executeTransfer } =
    useBanking();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fromAccountId, setFromAccountId] = useState(userAccounts[0]?.id ?? '');
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<string>('');
  const [recipientName, setRecipientName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('NEXA0001042');
  const [bankName, setBankName] = useState('NexaBank India');
  const [rail, setRail] = useState<TransferRail>('IMPS');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('Fund Transfer');
  const [remarks, setRemarks] = useState('');
  const [saveBeneficiary, setSaveBeneficiary] = useState(false);

  const [internalMatch, setInternalMatch] = useState<InternalAccountLookup | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [copiedUtr, setCopiedUtr] = useState(false);

  useEffect(() => {
    if (prefill) {
      setStep(1);
      setReceiptTx(null);
      setSelectedBeneficiaryId(prefill.beneficiaryId ?? '');
      setRecipientName(prefill.recipientName ?? '');
      setAccountNumber(prefill.accountNumber ?? '');
      setIfscCode(prefill.ifscCode ?? 'NEXA0001042');
      setBankName(prefill.bankName ?? 'NexaBank India');
      setError(null);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  const sourceAccount = userAccounts.find((a) => a.id === fromAccountId) ?? userAccounts[0];
  const parsedAmount = parseFloat(amountStr) || 0;
  const detectedIfscBank = useMemo(
    () => (validateIFSC(ifscCode) ? lookupIndianBankByIfsc(ifscCode) : null),
    [ifscCode]
  );

  useEffect(() => {
    const clean = accountNumber.replace(/\D/g, '');
    if (clean.length < 9) {
      setInternalMatch(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void lookupInternalAccount(clean).then((match) => {
        if (cancelled) return;
        setInternalMatch(match);
        if (match && !selectedBeneficiaryId) {
          setRecipientName(match.ownerName);
          setIfscCode(match.ifscCode);
          setBankName('NexaBank India');
        }
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accountNumber, lookupInternalAccount, selectedBeneficiaryId]);

  const otherOwnAccounts = useMemo(
    () => userAccounts.filter((a) => a.id !== sourceAccount?.id),
    [userAccounts, sourceAccount?.id]
  );

  const handleSelectBeneficiary = (benId: string) => {
    setSelectedBeneficiaryId(benId);
    setError(null);
    const ben = userBeneficiaries.find((b) => b.id === benId);
    if (!ben) return;
    setRecipientName(ben.name);
    setAccountNumber(ben.accountNumber);
    setIfscCode(ben.ifscCode);
    setBankName(ben.bankName);
  };

  const handleAccountNumberChange = (val: string) => {
    const cleaned = val.replace(/[^\d]/g, '').slice(0, 18);
    setAccountNumber(cleaned);
    setSelectedBeneficiaryId('');
  };

  const handleIfscChange = (val: string) => {
    const upper = val.toUpperCase();
    setIfscCode(upper);
    if (!internalMatch) {
      const matchedBank = lookupIndianBankByIfsc(upper);
      if (matchedBank) {
        setBankName(matchedBank);
      }
    }
  };

  const handleProceedReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!sourceAccount) {
      setError('Select a source account.');
      return;
    }
    const cleanAcct = accountNumber.replace(/\D/g, '');
    if (cleanAcct.length < 9 || cleanAcct.length > 18) {
      setError('Enter a valid recipient account number (9 to 18 digits).');
      return;
    }
    if (cleanAcct === sourceAccount.accountNumber) {
      setError('You cannot transfer to the exact same account number.');
      return;
    }
    if (!validateIFSC(ifscCode)) {
      setError('Enter a valid 11-character IFSC code (for example, NEXA0001042 or HDFC0000240).');
      return;
    }
    if (!recipientName.trim()) {
      setError('Enter the beneficiary account holder name.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid transfer amount greater than ₹0.00.');
      return;
    }
    if (rail === 'RTGS' && parsedAmount < 200000) {
      setError('RTGS requires a minimum transfer of ₹2,00,000.00. Switch to IMPS or NEFT.');
      return;
    }
    if (rail === 'IMPS' && parsedAmount > 500000) {
      setError('IMPS transfers cannot exceed ₹5,00,000.00. Switch to NEFT or RTGS.');
      return;
    }
    if (parsedAmount > sourceAccount.dailyTransferLimit) {
      setError(`Transfer exceeds your daily account limit of ${formatINR(sourceAccount.dailyTransferLimit)}.`);
      return;
    }

    setIdempotencyKey(`tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    setStep(2);
  };

  const handleConfirmTransfer = async () => {
    if (!sourceAccount || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await executeTransfer({
        fromAccountId: sourceAccount.id,
        recipientAccountNumber: accountNumber,
        recipientIfsc: ifscCode,
        recipientName: internalMatch ? internalMatch.ownerName : recipientName,
        rail,
        amount: parsedAmount,
        category,
        remarks,
        saveBeneficiary,
        beneficiaryBankName: bankName,
        idempotencyKey,
      });

      if (!res.ok) {
        setError(res.error ?? 'Transfer could not be completed.');
        return;
      }
      if (res.data) {
        setReceiptTx(res.data);
        setStep(3);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedBeneficiaryId('');
    setRecipientName('');
    setAccountNumber('');
    setIfscCode('NEXA0001042');
    setBankName('NexaBank India');
    setAmountStr('');
    setRemarks('');
    setSaveBeneficiary(false);
    setInternalMatch(null);
    setIdempotencyKey('');
    setError(null);
    setReceiptTx(null);
  };

  const stepsMeta = [
    { num: 1, label: 'Transfer Details' },
    { num: 2, label: 'Review & Verify' },
    { num: 3, label: 'Confirmation Receipt' },
  ] as const;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">Transfer Money</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Send domestic INR funds via IMPS, NEFT, or RTGS with instant verification for registered NexaBank accounts.
        </p>
      </div>

      {/* Step Indicator */}
      <nav
        aria-label="Transfer steps"
        className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg px-5 py-3.5 flex flex-wrap items-center gap-4 sm:gap-8 no-print"
      >
        {stepsMeta.map((s) => {
          const isCurrent = step === s.num;
          const isDone = step > s.num;
          return (
            <div key={s.num} className="inline-flex items-center gap-2.5 text-xs">
              <span
                className={`w-6 h-6 rounded-full font-mono text-[11px] font-semibold flex items-center justify-center ${
                  isDone
                    ? 'bg-[var(--nb-success)] text-white'
                    : isCurrent
                    ? 'bg-[var(--nb-primary)] text-white'
                    : 'bg-[var(--nb-surface-subtle)] text-[var(--nb-muted)] border border-[var(--nb-border)]'
                }`}
              >
                {isDone ? <Check className="w-3.5 h-3.5" /> : s.num}
              </span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  isCurrent || isDone ? 'text-[var(--nb-ink)]' : 'text-[var(--nb-muted)]'
                }`}
              >
                {s.label}
              </span>
            </div>
          );
        })}
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Step Column */}
        <div className="lg:col-span-8">
          {step === 1 && (
            <form
              onSubmit={handleProceedReview}
              className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-5"
            >
              {/* Source Account */}
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                  Debit From Account
                </label>
                <select
                  value={sourceAccount?.id ?? ''}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                >
                  {userAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountType} ({maskAccountNumber(acc.accountNumber)}) — Available{' '}
                      {formatINR(acc.balance)} {acc.status === 'frozen' ? '[FROZEN]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Saved Beneficiary Picker */}
              {userBeneficiaries.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Select Saved Beneficiary (Optional)
                  </label>
                  <select
                    value={selectedBeneficiaryId}
                    onChange={(e) => handleSelectBeneficiary(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  >
                    <option value="">— Enter account details manually —</option>
                    {userBeneficiaries.map((ben) => (
                      <option key={ben.id} value={ben.id}>
                        {ben.name} ({ben.nickname}) · {maskAccountNumber(ben.accountNumber)} · {ben.ifscCode}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Recipient Account & IFSC */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Recipient Account Number
                  </label>
                  <input
                    type="text"
                    required
                    value={accountNumber}
                    onChange={(e) => handleAccountNumberChange(e.target.value)}
                    placeholder="e.g., 409277315219"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={11}
                    value={ifscCode}
                    onChange={(e) => handleIfscChange(e.target.value)}
                    placeholder="NEXA0001042"
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  />
                </div>
              </div>

              {internalMatch ? (
                <div className="px-3.5 py-2.5 bg-[var(--nb-success)]/8 border border-[var(--nb-success)]/25 rounded-md flex items-center gap-2 text-xs text-[var(--nb-success)]">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Verified NexaBank Account: <strong className="font-semibold">{internalMatch.ownerName}</strong>{' '}
                    ({internalMatch.ifscCode}) — funds will credit immediately.
                  </span>
                </div>
              ) : detectedIfscBank ? (
                <div className="px-3.5 py-2.5 bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md flex items-center gap-2 text-xs text-[var(--nb-ink)]">
                  <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--nb-brand-text)]" />
                  <span>
                    Indian Clearing Bank Identified: <strong className="font-semibold">{detectedIfscBank}</strong>{' '}
                    ({ifscCode}) — routed via RBI / NPCI {rail}.
                  </span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Recipient Account Holder Name
                  </label>
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Full name as on bank record"
                    className="w-full px-3.5 py-2.5 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Payment Rail
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md">
                    {(['IMPS', 'NEFT', 'RTGS'] as TransferRail[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRail(r)}
                        className={`py-1.5 text-xs font-semibold rounded transition-colors ${
                          rail === r
                            ? 'bg-[var(--nb-primary)] text-white'
                            : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Amount & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Transfer Amount (INR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-[var(--nb-muted)]">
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
                      className="w-full pl-8 pr-3.5 py-2.5 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[1000, 5000, 15000, 50000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmountStr(String(val))}
                        className="px-2 py-0.5 text-[11px] font-mono tabular-nums bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] text-[var(--nb-link)] rounded hover:border-[var(--nb-link)]"
                      >
                        {formatINR(val, { whole: true })}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                    Transaction Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1.5">
                  Transaction Remarks
                </label>
                <input
                  type="text"
                  maxLength={90}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g., Monthly house rent / Vendor invoice payment"
                  className="w-full px-3.5 py-2.5 text-sm border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)]"
                />
              </div>

              {!selectedBeneficiaryId && (
                <label className="inline-flex items-center gap-2 text-xs text-[var(--nb-ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveBeneficiary}
                    onChange={(e) => setSaveBeneficiary(e.target.checked)}
                    className="rounded border-[var(--nb-border)] accent-[var(--nb-primary)]"
                  />
                  <span>Save recipient to my Beneficiaries list after transfer</span>
                </label>
              )}

              {error && (
                <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <div className="pt-2 border-t border-[var(--nb-border)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2 text-xs font-semibold text-[var(--nb-muted)] hover:text-[var(--nb-ink)] border border-[var(--nb-border)] rounded-md"
                >
                  Clear Form
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md transition-colors"
                >
                  <span>Review Transfer</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          {step === 2 && sourceAccount && (
            <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-5">
              <div>
                <h3 className="text-base font-bold text-[var(--nb-ink)]">Review Transfer Details</h3>
                <p className="text-xs text-[var(--nb-muted)] mt-0.5">
                  Verify recipient credentials and amount carefully before authorizing settlement.
                </p>
              </div>

              <div className="border-t border-b border-[var(--nb-border)] divide-y divide-[var(--nb-border)] text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">From Account</span>
                  <span className="font-mono tabular-nums text-[var(--nb-ink)] font-medium text-right">
                    {sourceAccount.accountType} ({maskAccountNumber(sourceAccount.accountNumber)})
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Recipient Name</span>
                  <span className="font-semibold text-[var(--nb-ink)] text-right">
                    {internalMatch ? internalMatch.ownerName : recipientName}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Recipient Account & IFSC</span>
                  <span className="font-mono tabular-nums text-[var(--nb-ink)] text-right">
                    {accountNumber} · {ifscCode}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Payment Channel</span>
                  <span className="text-[var(--nb-ink)] font-medium">
                    {rail} {internalMatch ? '(NexaBank Internal Instant)' : '(Inter-Bank Clearing)'}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Category & Remarks</span>
                  <span className="text-[var(--nb-ink)] text-right">
                    {category} {remarks ? `· ${remarks}` : ''}
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4 bg-[var(--nb-surface-subtle)] -mx-6 px-6">
                  <span className="font-semibold text-[var(--nb-ink)]">Transfer Amount</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-[var(--nb-brand-text)]">
                    {formatINR(parsedAmount)}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Projected Balance After Transfer</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      sourceAccount.balance - parsedAmount < 0 ? 'text-[var(--nb-error)]' : 'text-[var(--nb-ink)]'
                    }`}
                  >
                    {formatINR(sourceAccount.balance - parsedAmount)}
                  </span>
                </div>
              </div>

              {error && (
                <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setStep(1);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit Details</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmTransfer()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{submitting ? 'Authorizing...' : 'Confirm & Authorize Transfer'}</span>
                </button>
              </div>
            </div>
          )}

          {step === 3 && receiptTx && (
            <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 sm:p-7 space-y-6 print-container">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--nb-border)]">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[var(--nb-success)] shrink-0" />
                  <div>
                    <h3 className="text-base font-bold text-[var(--nb-ink)]">Transfer Completed</h3>
                    <p className="text-xs text-[var(--nb-muted)]">
                      Funds settled and automated notifications dispatched.
                    </p>
                  </div>
                </div>
                <NexaLogo size="sm" />
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-[var(--nb-muted)]">Amount Transferred</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[var(--nb-brand-text)] mt-0.5">
                    {formatINR(receiptTx.amount)}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <StatusText status={receiptTx.status} />
                  <p className="text-xs font-mono tabular-nums text-[var(--nb-muted)] mt-1">
                    {formatDateTime(receiptTx.timestamp)}
                  </p>
                </div>
              </div>

              <div className="border-t border-b border-[var(--nb-border)] divide-y divide-[var(--nb-border)] text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Transaction Reference (UTR)</span>
                  <span className="inline-flex items-center gap-2 font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                    {receiptTx.id}
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(receiptTx.id);
                        setCopiedUtr(true);
                        window.setTimeout(() => setCopiedUtr(false), 1600);
                      }}
                      className="text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)] no-print"
                      aria-label="Copy UTR"
                    >
                      {copiedUtr ? (
                        <Check className="w-3.5 h-3.5 text-[var(--nb-success)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Paid To</span>
                  <span className="font-semibold text-[var(--nb-ink)]">{receiptTx.counterpartyName}</span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Beneficiary Account</span>
                  <span className="font-mono tabular-nums text-[var(--nb-ink)]">
                    {receiptTx.counterpartyAccount} · {receiptTx.counterpartyIfsc}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Payment Mode</span>
                  <span className="text-[var(--nb-ink)]">{receiptTx.rail}</span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Remarks</span>
                  <span className="text-[var(--nb-ink)]">{receiptTx.remarks}</span>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[var(--nb-muted)]">Updated Account Balance</span>
                  <span className="font-mono tabular-nums font-bold text-[var(--nb-ink)]">
                    {formatINR(receiptTx.balanceAfter)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--nb-ink)] bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('transactions')}
                    className="px-4 py-2 text-xs font-semibold text-[var(--nb-link)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)]"
                  >
                    View Ledger
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md"
                  >
                    New Transfer
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Side Panel: Saved Payees & Transfer Guidance */}
        <aside className="lg:col-span-4 space-y-4 no-print">
          <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-5">
            <h3 className="text-xs font-bold text-[var(--nb-ink)]">Quick Payee Directory</h3>
            <p className="text-xs text-[var(--nb-muted)] mt-1 leading-relaxed">
              Select a saved beneficiary or enter any NexaBank account number to verify and credit
              the recipient in real time.
            </p>
            {userBeneficiaries.length === 0 && otherOwnAccounts.length === 0 ? (
              <p className="text-xs text-[var(--nb-muted)] mt-3 pt-3 border-t border-[var(--nb-border)]">
                No saved payees yet. Check &ldquo;Save recipient&rdquo; on any transfer to add one here.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--nb-border)] border-t border-[var(--nb-border)]">
                {userBeneficiaries.slice(0, 6).map((ben) => (
                  <button
                    key={ben.id}
                    type="button"
                    onClick={() => {
                      setStep(1);
                      handleSelectBeneficiary(ben.id);
                    }}
                    className="w-full py-2.5 text-left hover:bg-[var(--nb-surface-hover)] px-2 -mx-2 rounded transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--nb-ink)] truncate">{ben.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-[var(--nb-muted)]">
                        {maskAccountNumber(ben.accountNumber)} · {ben.ifscCode}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--nb-link)] shrink-0">Use</span>
                  </button>
                ))}
                {otherOwnAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setSelectedBeneficiaryId('');
                      setAccountNumber(acc.accountNumber);
                      setIfscCode(acc.ifscCode);
                      setBankName('NexaBank India');
                      setError(null);
                    }}
                    className="w-full py-2.5 text-left hover:bg-[var(--nb-surface-hover)] px-2 -mx-2 rounded transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--nb-ink)] truncate">{acc.accountType} (Self)</p>
                      <p className="text-[11px] font-mono tabular-nums text-[var(--nb-muted)]">
                        {maskAccountNumber(acc.accountNumber)} · {acc.ifscCode}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--nb-link)] shrink-0">Use</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-5 text-xs space-y-2.5">
            <h3 className="font-bold text-[var(--nb-ink)]">Transfer Safeguards</h3>
            <p className="text-[var(--nb-muted)] leading-relaxed">
              • Daily transfer limit on selected account:{' '}
              <span className="font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                {sourceAccount ? formatINR(sourceAccount.dailyTransferLimit) : '—'}
              </span>
            </p>
            <p className="text-[var(--nb-muted)] leading-relaxed">
              • Attempting a transfer above your available balance logs a Failed Transaction alert
              in your Notification Center for audit review.
            </p>
            <p className="text-[var(--nb-muted)] leading-relaxed">
              • Transfers of ₹1,00,000 or more are automatically flagged for administrative monitoring.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
