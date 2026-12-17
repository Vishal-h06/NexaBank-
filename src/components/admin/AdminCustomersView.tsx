import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, X } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { AccountType } from '../../types/banking';
import {
  formatDateOnly,
  formatDateTime,
  formatINR,
  maskAccountNumber,
  maskAadhaarLast4,
  maskPAN,
} from '../../utils/formatters';
import { Avatar } from '../shared/Avatar';
import { StatusText } from '../shared/StatusText';

export const AdminCustomersView: React.FC = () => {
  const { store, adminToggleUserStatus, adminCreateCustomer, setSelectedReceiptTx } = useBanking();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Mumbai, Maharashtra');
  const [panNumber, setPanNumber] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [occupation, setOccupation] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelation, setNomineeRelation] = useState('Spouse');
  const [accountTier, setAccountTier] = useState<'Classic' | 'Preferred' | 'Imperia'>('Preferred');
  const [accountType, setAccountType] = useState<AccountType>('Savings Advantage');
  const [openingBalance, setOpeningBalance] = useState('50000');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.users
      .filter((u) => u.role === 'customer')
      .filter((u) => (statusFilter === 'all' ? true : u.status === statusFilter))
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.customerId.toLowerCase().includes(q) ||
          u.city.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          (u.panNumber ?? '').toLowerCase().includes(q)
        );
      });
  }, [store.users, search, statusFilter]);

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await adminCreateCustomer({
        fullName,
        email,
        phone,
        address,
        city,
        panNumber,
        aadhaarLast4,
        dateOfBirth,
        occupation,
        nomineeName,
        nomineeRelation,
        accountTier,
        accountType,
        openingBalance: parseFloat(openingBalance) || 0,
      });
      if (!res.ok) {
        setError(res.error ?? 'Could not create customer.');
        return;
      }
      setFullName('');
      setEmail('');
      setPhone('+91 ');
      setAddress('');
      setPanNumber('');
      setAadhaarLast4('');
      setDateOfBirth('');
      setOccupation('');
      setNomineeName('');
      setNomineeRelation('Spouse');
      setOpeningBalance('50000');
      setShowCreate(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Customer Management</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Inspect retail profiles, onboard customers, and enforce account access status.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreate((v) => !v);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md self-start sm:self-auto whitespace-nowrap"
        >
          {showCreate ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showCreate ? 'Close Form' : 'Onboard Customer'}</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleOnboard}
          className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-[var(--nb-ink)]">Onboard New Retail Customer</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Rohan Kulkarni"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rohan.kulkarni@example.in"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Account Type</label>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
                className="w-full px-3 py-2 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
              >
                <option value="Savings Advantage">Savings Advantage</option>
                <option value="Salary Account">Salary Account</option>
                <option value="Current Reserve">Current Reserve</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Opening Balance (INR)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Residential Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g., 14 MG Road, Indiranagar"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">PAN Number</label>
              <input
                type="text"
                maxLength={10}
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                placeholder="e.g., CFKPK2947M"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Aadhaar Last 4 Digits</label>
              <input
                type="text"
                maxLength={4}
                value={aadhaarLast4}
                onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="e.g., 5521"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Date of Birth</label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Occupation</label>
              <input
                type="text"
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                placeholder="e.g., Chartered Accountant"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Nominee Name &amp; Tier</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={nomineeName}
                  onChange={(e) => setNomineeName(e.target.value)}
                  placeholder="Nominee name"
                  className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
                />
                <select
                  value={accountTier}
                  onChange={(e) => setAccountTier(e.target.value as 'Classic' | 'Preferred' | 'Imperia')}
                  className="w-full px-2.5 py-2 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
                >
                  <option value="Classic">Classic</option>
                  <option value="Preferred">Preferred</option>
                  <option value="Imperia">Imperia</option>
                </select>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-[var(--nb-error)]">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-semibold text-[var(--nb-muted)] border border-[var(--nb-border)] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
            >
              {submitting ? 'Creating...' : 'Create Customer Profile'}
            </button>
          </div>
        </form>
      )}

      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[var(--nb-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, CIF, city..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md focus:bg-[var(--nb-input)]"
            />
          </div>

          <div className="inline-flex items-center bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md p-0.5 self-start sm:self-auto">
            {(['all', 'active', 'suspended'] as const).map((st) => (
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
                <th className="py-2.5 pl-6 pr-3">Customer</th>
                <th className="py-2.5 px-3">CIF ID</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3 text-right">Accounts</th>
                <th className="py-2.5 px-3 text-right">Combined Balance</th>
                <th className="py-2.5 px-3">Last Activity</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nb-border)]">
              {customers.map((user, idx) => {
                const accs = store.accounts.filter((a) => a.userId === user.id);
                const userTxs = store.transactions
                  .filter((t) => t.userId === user.id)
                  .slice(0, 8);
                const totalBal = accs.reduce((s, a) => s + a.balance, 0);
                const isExpanded = expandedUserId === null ? idx === 0 : expandedUserId === user.id;
                return (
                  <React.Fragment key={user.id}>
                    <tr className="hover:bg-[var(--nb-surface-hover)]">
                      <td className="py-3.5 pl-6 pr-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
                          <div>
                            <p className="font-semibold text-[var(--nb-ink)]">{user.fullName}</p>
                            <p className="text-[11px] text-[var(--nb-muted)]">
                              {user.email}
                              {user.phone ? ` · ${user.phone}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="font-mono text-[var(--nb-link)]">{user.customerId}</p>
                        <p className="text-[11px] text-[var(--nb-muted)]">
                          {user.accountTier ?? 'Preferred'} · {user.kycStatus === 'pending' ? 'KYC Pending' : 'KYC Verified'}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-[var(--nb-muted)] whitespace-nowrap">{user.city}</td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[var(--nb-ink)]">
                        {accs.length}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--nb-ink)] whitespace-nowrap">
                        {formatINR(totalBal)}
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                        {formatDateOnly(user.lastLoginAt)}
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusText status={user.status} />
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedUserId(isExpanded ? '__NONE__' : user.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--nb-ink)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-subtle)] rounded transition-colors"
                          >
                            <span>Details</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => void adminToggleUserStatus(user.id)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
                              user.status === 'active'
                                ? 'text-[var(--nb-error)] border-[var(--nb-error)]/35 hover:bg-[var(--nb-error)]/5'
                                : 'text-[var(--nb-success)] border-[var(--nb-success)]/35 hover:bg-[var(--nb-success)]/5'
                            }`}
                          >
                            {user.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-[var(--nb-surface-subtle)]">
                        <td colSpan={8} className="px-6 py-4 space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                            <div>
                              <p className="text-[var(--nb-muted)]">Residential Address</p>
                              <p className="font-medium text-[var(--nb-ink)] mt-0.5">
                                {user.address || 'Not Provided'}
                              </p>
                              <p className="text-[var(--nb-muted)]">{user.city}</p>
                            </div>
                            <div>
                              <p className="text-[var(--nb-muted)]">KYC Identifiers</p>
                              <p className="font-mono text-[var(--nb-ink)] mt-0.5">
                                PAN: {maskPAN(user.panNumber)}
                              </p>
                              <p className="font-mono text-[var(--nb-muted)] mt-0.5">
                                Aadhaar: {maskAadhaarLast4(user.aadhaarLast4)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[var(--nb-muted)]">Personal &amp; Nominee</p>
                              <p className="text-[var(--nb-ink)] mt-0.5">
                                {user.occupation || 'Salaried / Self-Employed'}
                                {user.dateOfBirth ? ` · DOB ${user.dateOfBirth}` : ''}
                              </p>
                              <p className="text-[var(--nb-muted)] mt-0.5">
                                Nominee:{' '}
                                {user.nomineeName
                                  ? `${user.nomineeName}${user.nomineeRelation ? ` (${user.nomineeRelation})` : ''}`
                                  : 'Not Registered'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[var(--nb-muted)]">Linked Bank Accounts</p>
                              {accs.length === 0 ? (
                                <p className="text-[var(--nb-muted)] mt-0.5">No active accounts</p>
                              ) : (
                                <div className="space-y-1 mt-0.5">
                                  {accs.map((acc) => (
                                    <p key={acc.id} className="font-mono text-[11px] text-[var(--nb-ink)]">
                                      {acc.accountType} · {maskAccountNumber(acc.accountNumber, true)} ({acc.ifscCode})
                                    </p>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-[var(--nb-border)] flex items-center justify-between">
                              <p className="text-[11px] font-semibold text-[var(--nb-ink)]">
                                Customer Transaction History ({userTxs.length} recent)
                              </p>
                              <span className="text-[11px] text-[var(--nb-muted)]">
                                Click any transaction to inspect voucher
                              </span>
                            </div>
                            {userTxs.length === 0 ? (
                              <p className="px-4 py-3 text-xs text-[var(--nb-muted)]">
                                No transactions recorded for this customer yet.
                              </p>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                                      <th className="py-2 pl-4 pr-2">UTR / ID</th>
                                      <th className="py-2 px-2">Date &amp; Time</th>
                                      <th className="py-2 px-2">Particulars</th>
                                      <th className="py-2 px-2 text-right">Amount</th>
                                      <th className="py-2 px-2 text-right">Balance</th>
                                      <th className="py-2 pl-2 pr-4 text-right">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[var(--nb-border)]">
                                    {userTxs.map((tx) => (
                                      <tr
                                        key={tx.id}
                                        onClick={() => setSelectedReceiptTx(tx)}
                                        className="hover:bg-[var(--nb-surface-hover)] cursor-pointer"
                                      >
                                        <td className="py-2 pl-4 pr-2 font-mono text-[var(--nb-link)] whitespace-nowrap">
                                          {tx.id}
                                        </td>
                                        <td className="py-2 px-2 font-mono text-[var(--nb-muted)] whitespace-nowrap">
                                          {formatDateTime(tx.timestamp)}
                                        </td>
                                        <td className="py-2 px-2 max-w-[260px]">
                                          <p className="font-medium text-[var(--nb-ink)] truncate">{tx.description}</p>
                                          <p className="text-[11px] text-[var(--nb-muted)] truncate">
                                            {tx.rail} · {tx.counterpartyName} ({tx.counterpartyIfsc})
                                          </p>
                                        </td>
                                        <td
                                          className={`py-2 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                            tx.type === 'credit' ? 'text-[var(--nb-success)]' : 'text-[var(--nb-error)]'
                                          }`}
                                        >
                                          {tx.type === 'credit' ? '+' : '-'}
                                          {formatINR(tx.amount)}
                                        </td>
                                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--nb-ink)] whitespace-nowrap">
                                          {formatINR(tx.balanceAfter)}
                                        </td>
                                        <td className="py-2 pl-2 pr-4 text-right">
                                          <StatusText status={tx.status} />
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
