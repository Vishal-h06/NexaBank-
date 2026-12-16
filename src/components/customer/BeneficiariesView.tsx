import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Search, Star, Trash2, UserCheck, X } from 'lucide-react';
import { InternalAccountLookup, useBanking } from '../../context/BankingContext';
import { TransferPrefill } from '../../types/banking';
import { formatDateOnly, maskAccountNumber } from '../../utils/formatters';
import { lookupIndianBankByIfsc } from '../../utils/indianBanks';

interface BeneficiariesViewProps {
  onStartTransfer: (prefill: TransferPrefill) => void;
}

export const BeneficiariesView: React.FC<BeneficiariesViewProps> = ({ onStartTransfer }) => {
  const {
    userBeneficiaries,
    addBeneficiary,
    removeBeneficiary,
    toggleBeneficiaryFavorite,
    lookupInternalAccount,
  } = useBanking();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('NEXA0001042');
  const [bankName, setBankName] = useState('NexaBank India');
  const [internalMatch, setInternalMatch] = useState<InternalAccountLookup | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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
        if (match) {
          setName(match.ownerName);
          setIfscCode(match.ifscCode);
          setBankName('NexaBank India');
        }
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accountNumber, lookupInternalAccount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return userBeneficiaries.filter((b) => {
      if (filter === 'favorites' && !b.isFavorite) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.nickname.toLowerCase().includes(q) ||
        b.accountNumber.includes(q) ||
        b.ifscCode.toLowerCase().includes(q) ||
        b.bankName.toLowerCase().includes(q)
      );
    });
  }, [userBeneficiaries, search, filter]);

  const handleAccountInput = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 18);
    setAccountNumber(clean);
  };

  const handleIfscInput = (val: string) => {
    const upper = val.toUpperCase();
    setIfscCode(upper);
    if (!internalMatch) {
      const detected = lookupIndianBankByIfsc(upper);
      if (detected) {
        setBankName(detected);
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await addBeneficiary({ name, nickname, accountNumber, ifscCode, bankName });
      if (!res.ok) {
        setFormError(res.error ?? 'Could not add beneficiary.');
        return;
      }
      setName('');
      setNickname('');
      setAccountNumber('');
      setIfscCode('NEXA0001042');
      setBankName('NexaBank India');
      setInternalMatch(null);
      setShowAddForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Beneficiaries</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Manage verified domestic payees for instant IMPS, NEFT, and RTGS transfers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowAddForm((v) => !v);
            setFormError(null);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showAddForm ? 'Close Form' : 'Add Beneficiary'}</span>
        </button>
      </div>

      {/* Add Beneficiary Panel */}
      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-[var(--nb-ink)]">Register New Beneficiary</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Account Number
              </label>
              <input
                type="text"
                required
                value={accountNumber}
                onChange={(e) => handleAccountInput(e.target.value)}
                placeholder="9 to 18 digits"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">IFSC Code</label>
              <input
                type="text"
                required
                maxLength={11}
                value={ifscCode}
                onChange={(e) => handleIfscInput(e.target.value)}
                placeholder="e.g., HDFC0000240"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Beneficiary Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Priya Nair"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                Short Nickname
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g., Studio Architect / Parents"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Bank Name</label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g., HDFC Bank"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
          </div>

          {internalMatch && (
            <div className="px-3.5 py-2 bg-[var(--nb-success)]/8 border border-[var(--nb-success)]/25 rounded-md inline-flex items-center gap-2 text-xs text-[var(--nb-success)]">
              <UserCheck className="w-4 h-4" />
              <span>Matched NexaBank customer: {internalMatch.ownerName}</span>
            </div>
          )}

          {formError && (
            <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-xs font-semibold text-[var(--nb-muted)] border border-[var(--nb-border)] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
            >
              {submitting ? 'Saving...' : 'Save Beneficiary'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[var(--nb-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, account, IFSC..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)] focus:bg-[var(--nb-input)]"
            />
          </div>

          <div className="inline-flex items-center bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                filter === 'all' ? 'bg-[var(--nb-surface)] text-[var(--nb-brand-text)] shadow-xs' : 'text-[var(--nb-muted)]'
              }`}
            >
              All ({userBeneficiaries.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('favorites')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                filter === 'favorites' ? 'bg-[var(--nb-surface)] text-[var(--nb-brand-text)] shadow-xs' : 'text-[var(--nb-muted)]'
              }`}
            >
              Favorites ({userBeneficiaries.filter((b) => b.isFavorite).length})
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[var(--nb-ink)]">No beneficiaries found</p>
            <p className="text-xs text-[var(--nb-muted)] mt-1">
              Add a beneficiary above or adjust your search filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                  <th className="py-2.5 pl-6 pr-3">Beneficiary</th>
                  <th className="py-2.5 px-3">Account Number</th>
                  <th className="py-2.5 px-3">IFSC & Bank</th>
                  <th className="py-2.5 px-3">Added</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nb-border)]">
                {filtered.map((ben) => (
                  <tr key={ben.id} className="hover:bg-[var(--nb-surface-hover)] transition-colors">
                    <td className="py-3.5 pl-6 pr-3">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => toggleBeneficiaryFavorite(ben.id)}
                          aria-label={ben.isFavorite ? 'Remove favorite' : 'Mark favorite'}
                          className="text-[var(--nb-muted)] hover:text-[var(--nb-warning)]"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              ben.isFavorite ? 'fill-[var(--nb-warning)] text-[var(--nb-warning)]' : ''
                            }`}
                          />
                        </button>
                        <div>
                          <p className="font-semibold text-[var(--nb-ink)]">{ben.name}</p>
                          <p className="text-[11px] text-[var(--nb-muted)]">{ben.nickname}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--nb-ink)] whitespace-nowrap">
                      {maskAccountNumber(ben.accountNumber, true)}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <p className="font-mono text-[var(--nb-ink)]">{ben.ifscCode}</p>
                      <p className="text-[11px] text-[var(--nb-muted)]">{ben.bankName}</p>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                      {formatDateOnly(ben.addedAt)}
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded transition-colors"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          <span>Send</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBeneficiary(ben.id)}
                          className="p-1.5 text-[var(--nb-muted)] hover:text-[var(--nb-error)] rounded transition-colors"
                          aria-label={`Remove ${ben.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
