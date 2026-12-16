import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, LifeBuoy, Search, Send } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { formatDateOnly } from '../../utils/formatters';
import { NEXABANK_INSTITUTION } from '../../utils/indianBanks';
import { StatusText } from '../shared/StatusText';

const FAQS = [
  {
    q: 'How do inter-user transfers work between registered NexaBank accounts?',
    a: 'Enter any registered NexaBank account number in the Transfer Money screen. NexaBank verifies the recipient automatically, debits your balance, credits the recipient balance atomically, records mirrored ledger transactions, and triggers instant notifications for both accounts.',
  },
  {
    q: 'What is the difference between IMPS, NEFT, and RTGS in NexaBank?',
    a: 'IMPS handles instant 24x7 NPCI transfers up to ₹5,00,000. NEFT operates in 24x7 half-hourly RBI clearing batches up to your daily account limit. RTGS is reserved for high-value real-time settlements starting from ₹2,00,000.',
  },
  {
    q: 'Why did my transfer fail or get flagged?',
    a: 'Transfers fail if the amount exceeds your available balance or if Bank Administration has frozen the account. Completed transfers of ₹1,00,000 or more are automatically flagged for standard review in the Admin Transaction Monitor.',
  },
  {
    q: 'Are my account balances and transactions saved permanently?',
    a: 'Yes. All registered profiles, INR balances, UTR receipts, beneficiaries, and notifications are persisted in our centralized cloud database and synchronized automatically across devices.',
  },
];

export const SupportView: React.FC = () => {
  const { currentUser, store, submitSupportTicket } = useBanking();
  const [faqQuery, setFaqQuery] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Transactions & Disputes');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myTickets = useMemo(
    () => store.supportTickets.filter((t) => t.userId === currentUser?.id),
    [store.supportTickets, currentUser?.id]
  );

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return FAQS;
    return FAQS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [faqQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await submitSupportTicket(subject, category, message);
      if (!res.ok) {
        setError(res.error ?? 'Unable to submit ticket.');
        return;
      }
      setSubject('');
      setMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">Help & Support</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Search banking answers, submit a support request to Client Operations, and track open cases.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* FAQ Knowledge Base */}
        <section className="lg:col-span-7 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
          <div className="p-5 border-b border-[var(--nb-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Frequently Asked Questions</h3>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder="Search help topics..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md"
              />
            </div>
          </div>

          <div className="divide-y divide-[var(--nb-border)]">
            {filteredFaqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[var(--nb-surface-hover)] transition-colors"
                  >
                    <span className="text-xs sm:text-[13px] font-semibold text-[var(--nb-ink)]">
                      {item.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[var(--nb-muted)] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--nb-muted)] shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs leading-relaxed text-[var(--nb-muted)]">{item.a}</div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Submit Support Case */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-[var(--nb-border)]">
            <LifeBuoy className="w-4 h-4 text-[var(--nb-brand-text)]" />
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Open a Support Case</h3>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
            >
              <option value="Transactions & Disputes">Transactions & Disputes</option>
              <option value="Account Limits">Account Limits</option>
              <option value="Security & Access">Security & Access</option>
              <option value="Statements & Tax">Statements & Tax</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your inquiry"
              className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Details</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include any UTR/Transaction ID or account details..."
              className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md resize-none"
            />
          </div>

          {error && <p className="text-xs text-[var(--nb-error)]">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{submitting ? 'Submitting...' : 'Submit Request to Operations'}</span>
          </button>

          <div className="pt-3 border-t border-[var(--nb-border)] text-[11px] text-[var(--nb-muted)] space-y-1">
            <p>
              Indian Customer Care (Toll-Free):{' '}
              <span className="font-mono font-semibold text-[var(--nb-ink)]">
                {NEXABANK_INSTITUTION.tollFree}
              </span>{' '}
              · {NEXABANK_INSTITUTION.supportHours}
            </p>
            <p>
              Nodal Grievance Desk:{' '}
              <span className="font-mono text-[var(--nb-link)]">
                {NEXABANK_INSTITUTION.grievanceEmail}
              </span>
            </p>
          </div>
        </form>
      </div>

      {/* Customer's Support Ticket History */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--nb-border)]">
          <h3 className="text-sm font-bold text-[var(--nb-ink)]">Your Support Cases</h3>
        </div>
        {myTickets.length === 0 ? (
          <p className="p-6 text-xs text-[var(--nb-muted)]">You have not opened any support cases yet.</p>
        ) : (
          <div className="divide-y divide-[var(--nb-border)]">
            {myTickets.map((t) => (
              <div
                key={t.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[var(--nb-link)]">{t.id}</span>
                    <span className="text-[var(--nb-muted)]">· {t.category}</span>
                    <span className="text-[var(--nb-muted)] font-mono">· {formatDateOnly(t.createdAt)}</span>
                  </div>
                  <p className="text-sm font-semibold text-[var(--nb-ink)] mt-0.5">{t.subject}</p>
                  <p className="text-xs text-[var(--nb-muted)] mt-0.5">{t.message}</p>
                </div>
                <StatusText status={t.status} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
