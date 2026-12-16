import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { AccountType } from '../../types/banking';
import { formatDateOnly, formatINR } from '../../utils/formatters';
import { Avatar } from '../shared/Avatar';
import { StatusText } from '../shared/StatusText';

export const AdminCustomersView: React.FC = () => {
  const { store, adminToggleUserStatus, adminCreateCustomer } = useBanking();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [showCreate, setShowCreate] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [city, setCity] = useState('Mumbai, Maharashtra');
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
          u.city.toLowerCase().includes(q)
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
        city,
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
              {customers.map((user) => {
                const accs = store.accounts.filter((a) => a.userId === user.id);
                const totalBal = accs.reduce((s, a) => s + a.balance, 0);
                return (
                  <tr key={user.id} className="hover:bg-[var(--nb-surface-hover)]">
                    <td className="py-3.5 pl-6 pr-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
                        <div>
                          <p className="font-semibold text-[var(--nb-ink)]">{user.fullName}</p>
                          <p className="text-[11px] text-[var(--nb-muted)]">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[var(--nb-link)] whitespace-nowrap">
                      {user.customerId}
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
