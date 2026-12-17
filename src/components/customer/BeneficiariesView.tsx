import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { InternalAccountLookup, useBanking } from '../../context/BankingContext';
import { Beneficiary, TransferPrefill } from '../../types/banking';
import { formatDateOnly, maskAccountNumber } from '../../utils/formatters';
import { lookupIndianBankByIfsc } from '../../utils/indianBanks';
import { StatusText } from '../shared/StatusText';

interface BeneficiariesViewProps {
  onStartTransfer: (prefill: TransferPrefill) => void;
}

export const BeneficiariesView: React.FC<BeneficiariesViewProps> = ({ onStartTransfer }) => {
  const {
    userBeneficiaries,
    addBeneficiary,
    updateBeneficiary,
    removeBeneficiary,
    toggleBeneficiaryFavorite,
    lookupInternalAccount,
  } = useBanking();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const [bankFilter, setBankFilter] = useState<string>('ALL');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form state
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('NEXA0001042');
  const [bankName, setBankName] = useState('NexaBank India');
  const [internalMatch, setInternalMatch] = useState<InternalAccountLookup | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit modal state
  const [editingBen, setEditingBen] = useState<Beneficiary | null>(null);
  const [editName, setEditName] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editAccountNumber, setEditAccountNumber] = useState('');
  const [editIfscCode, setEditIfscCode] = useState('');
  const [editBankName, setEditBankName] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [pendingDelete, setPendingDelete] = useState<Beneficiary | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const distinctBanks = useMemo(() => {
    const set = new Set<string>();
    for (const b of userBeneficiaries) {
      if (b.bankName.trim()) set.add(b.bankName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [userBeneficiaries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return userBeneficiaries.filter((b) => {
      if (filter === 'favorites' && !b.isFavorite) return false;
      if (bankFilter !== 'ALL' && b.bankName.trim() !== bankFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.nickname.toLowerCase().includes(q) ||
        b.accountNumber.includes(q) ||
        b.ifscCode.toLowerCase().includes(q) ||
        b.bankName.toLowerCase().includes(q)
      );
    });
  }, [userBeneficiaries, search, filter, bankFilter]);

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

  const openEditModal = (ben: Beneficiary) => {
    setEditingBen(ben);
    setEditName(ben.name);
    setEditNickname(ben.nickname);
    setEditAccountNumber(ben.accountNumber);
    setEditIfscCode(ben.ifscCode);
    setEditBankName(ben.bankName);
    setEditStatus(ben.status === 'inactive' ? 'inactive' : 'active');
    setEditError(null);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBen || editSubmitting) return;
    setEditError(null);
    setEditSubmitting(true);
    try {
      const res = await updateBeneficiary(editingBen.id, {
        name: editName,
        nickname: editNickname,
        accountNumber: editAccountNumber,
        ifscCode: editIfscCode,
        bankName: editBankName,
        status: editStatus,
      });
      if (!res.ok) {
        setEditError(res.error ?? 'Could not update beneficiary.');
        return;
      }
      setEditingBen(null);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await removeBeneficiary(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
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
                placeholder="e.g., Rahul Sharma"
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
                placeholder="e.g., Studio Architect / Family"
                className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Bank Name</label>
              <input
                type="text"
                required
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
        <div className="p-4 border-b border-[var(--nb-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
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

            <select
              value={bankFilter}
              onChange={(e) => setBankFilter(e.target.value)}
              aria-label="Filter by bank"
              className="px-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)] w-full sm:w-48"
            >
              <option value="ALL">All Banks ({distinctBanks.length})</option>
              {distinctBanks.map((bank) => (
                <option key={bank} value={bank}>
                  {bank}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md p-0.5 self-start lg:self-auto">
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
              Add a beneficiary above or adjust your search and bank filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                  <th className="py-2.5 pl-6 pr-3">Beneficiary</th>
                  <th className="py-2.5 px-3">Account Number</th>
                  <th className="py-2.5 px-3">IFSC &amp; Bank</th>
                  <th className="py-2.5 px-3">Date Added</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nb-border)]">
                {filtered.map((ben) => {
                  const isRevealed = Boolean(revealedIds[ben.id]);
                  const isActive = (ben.status ?? 'active') === 'active';
                  return (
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
                        <div className="inline-flex items-center gap-1.5">
                          <span>{maskAccountNumber(ben.accountNumber, isRevealed)}</span>
                          <button
                            type="button"
                            onClick={() => toggleReveal(ben.id)}
                            aria-label={isRevealed ? 'Mask account number' : 'Reveal account number'}
                            className="p-0.5 text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)]"
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="font-mono text-[var(--nb-ink)]">{ben.ifscCode}</p>
                        <p className="text-[11px] text-[var(--nb-muted)]">{ben.bankName}</p>
                      </td>
                      <td className="py-3.5 px-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                        {formatDateOnly(ben.addedAt)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusText status={isActive ? 'active' : 'inactive'} />
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!isActive}
                            onClick={() =>
                              onStartTransfer({
                                beneficiaryId: ben.id,
                                recipientName: ben.name,
                                accountNumber: ben.accountNumber,
                                ifscCode: ben.ifscCode,
                                bankName: ben.bankName,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-45 disabled:cursor-not-allowed rounded transition-colors"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>Send</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(ben)}
                            className="p-1.5 text-[var(--nb-muted)] hover:text-[var(--nb-brand-text)] rounded transition-colors"
                            aria-label={`Edit ${ben.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(ben)}
                            className="p-1.5 text-[var(--nb-muted)] hover:text-[var(--nb-error)] rounded transition-colors"
                            aria-label={`Remove ${ben.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Beneficiary Modal */}
      {editingBen && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 dark:bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !editSubmitting && setEditingBen(null)}
        >
          <form
            onSubmit={handleEditSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg shadow-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--nb-border)]">
              <h3 className="text-sm font-bold text-[var(--nb-ink)]">Edit Beneficiary Details</h3>
              <button
                type="button"
                disabled={editSubmitting}
                onClick={() => setEditingBen(null)}
                className="p-1 text-[var(--nb-muted)] hover:text-[var(--nb-ink)] rounded"
                aria-label="Close edit dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                  Beneficiary Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                  Nickname
                </label>
                <input
                  type="text"
                  value={editNickname}
                  onChange={(e) => setEditNickname(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                  Account Number
                </label>
                <input
                  type="text"
                  required
                  value={editAccountNumber}
                  onChange={(e) => setEditAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[var(--nb-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                  IFSC Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={11}
                  value={editIfscCode}
                  onChange={(e) => {
                    const upper = e.target.value.toUpperCase();
                    setEditIfscCode(upper);
                    const matched = lookupIndianBankByIfsc(upper);
                    if (matched) setEditBankName(matched);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-[var(--nb-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                  Bank Name
                </label>
                <input
                  type="text"
                  required
                  value={editBankName}
                  onChange={(e) => setEditBankName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">
                  Payee Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value === 'inactive' ? 'inactive' : 'active')}
                  className="w-full px-3 py-2 text-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            {editError && (
              <p className="text-xs text-[var(--nb-error)] bg-[var(--nb-error)]/8 border border-[var(--nb-error)]/25 rounded-md px-3 py-2">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--nb-border)]">
              <button
                type="button"
                disabled={editSubmitting}
                onClick={() => setEditingBen(null)}
                className="px-4 py-2 text-xs font-semibold text-[var(--nb-muted)] border border-[var(--nb-border)] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSubmitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
              >
                {editSubmitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 dark:bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !deleting && setPendingDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg shadow-lg p-6 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-[var(--nb-ink)]">Delete Beneficiary?</h3>
              <p className="text-xs text-[var(--nb-muted)] mt-1.5 leading-relaxed">
                Are you sure you want to remove <strong className="text-[var(--nb-ink)]">{pendingDelete.name}</strong> (
                {pendingDelete.bankName}, {maskAccountNumber(pendingDelete.accountNumber)}) from your beneficiaries?
              </p>
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--nb-border)]">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-[var(--nb-ink)] border border-[var(--nb-border)] rounded-md hover:bg-[var(--nb-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-error)] hover:opacity-90 disabled:opacity-60 rounded-md"
              >
                {deleting ? 'Removing...' : 'Delete Beneficiary'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
