import { Transaction } from '../types/banking';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatINR(amount: number, options?: { compact?: boolean; whole?: boolean }): string {
  if (options?.compact) {
    const abs = Math.abs(amount);
    const sign = amount < 0 ? '-' : '';
    if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
    if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
    return `${sign}₹${abs.toFixed(0)}`;
  }
  if (options?.whole) {
    return inrWholeFormatter.format(amount);
  }
  return inrFormatter.format(amount);
}

export function maskAccountNumber(accountNumber: string, reveal = false): string {
  const digits = accountNumber.replace(/\D/g, '');
  if (reveal) {
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  }
  if (digits.length <= 4) return digits;
  const last4 = digits.slice(-4);
  return `•••• •••• ${last4}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatDateOnly(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function formatRelativeTime(iso: string): string {
  const target = new Date(iso).getTime();
  const diffMs = Math.max(0, Date.now() - target);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDateOnly(iso);
}

export function validateIFSC(code: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(code.trim().toUpperCase());
}

export function validatePAN(pan: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan.trim().toUpperCase());
}

export function maskPAN(pan?: string): string {
  const clean = (pan ?? '').trim().toUpperCase();
  if (!clean) return 'Not Provided';
  if (clean.length !== 10) return clean;
  return `${clean.slice(0, 2)}XXX${clean.slice(5)}`;
}

export function maskAadhaarLast4(last4?: string): string {
  const digits = (last4 ?? '').replace(/\D/g, '').slice(-4);
  if (digits.length !== 4) return 'Not Linked';
  return `XXXX XXXX ${digits}`;
}

export function generateTransactionId(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `NXB${y}${m}${d}${rand}`;
}

export function generateAccountNumber(existing: string[]): string {
  let candidate = '';
  do {
    const mid = Math.floor(1000 + Math.random() * 9000);
    const tail = Math.floor(1000 + Math.random() * 9000);
    candidate = `4092${mid}${tail}`;
  } while (existing.includes(candidate));
  return candidate;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function escapeCSVField(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTransactionsToCSV(transactions: Transaction[], filename = 'nexabank-transactions.csv'): void {
  const headers = [
    'Transaction ID',
    'Date & Time',
    'Description',
    'Counterparty',
    'Counterparty Account',
    'IFSC',
    'Rail',
    'Category',
    'Debit (INR)',
    'Credit (INR)',
    'Balance After (INR)',
    'Status',
    'Remarks',
  ];

  const rows = transactions.map((tx) => [
    tx.id,
    formatDateTime(tx.timestamp),
    tx.description,
    tx.counterpartyName,
    tx.counterpartyAccount,
    tx.counterpartyIfsc,
    tx.rail,
    tx.category,
    tx.type === 'debit' ? tx.amount.toFixed(2) : '',
    tx.type === 'credit' ? tx.amount.toFixed(2) : '',
    tx.balanceAfter.toFixed(2),
    tx.status.toUpperCase(),
    tx.remarks,
  ]);

  const csvContent = [
    headers.map(escapeCSVField).join(','),
    ...rows.map((r) => r.map(escapeCSVField).join(',')),
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
