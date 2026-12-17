import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseAuthProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  AccountType,
  AuditLog,
  BankAccount,
  BankingStore,
  BankNotification,
  Beneficiary,
  NotificationCategory,
  NotificationSoundType,
  SupportTicket,
  SystemSetting,
  ToastItem,
  Transaction,
  TransactionCategory,
  TransferRail,
  User,
} from '../types/banking';
import {
  formatINR,
  generateAccountNumber,
  generateTransactionId,
  maskAccountNumber,
  validateIFSC,
  validatePAN,
} from '../utils/formatters';
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from '../utils/sound';

interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface InternalAccountLookup {
  accountId: string;
  accountNumber: string;
  ifscCode: string;
  userId: string;
  ownerName: string;
  status: 'active' | 'frozen';
}

interface TransferInput {
  fromAccountId: string;
  recipientAccountNumber: string;
  recipientIfsc: string;
  recipientName: string;
  rail: TransferRail;
  amount: number;
  category: TransactionCategory;
  remarks: string;
  saveBeneficiary?: boolean;
  beneficiaryBankName?: string;
  idempotencyKey?: string;
}

interface BankingContextValue {
  store: BankingStore;
  loading: boolean;
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  workspaceError: string | null;
  currentUser: User | null;
  isAdminUser: boolean;
  workspaceMode: 'admin' | 'customer';
  setWorkspaceMode: (mode: 'admin' | 'customer') => void;
  systemSettings: SystemSetting | null;
  userAccounts: BankAccount[];
  userTransactions: Transaction[];
  userBeneficiaries: Beneficiary[];
  userNotifications: BankNotification[];
  unreadNotificationCount: number;
  selectedReceiptTx: Transaction | null;
  setSelectedReceiptTx: (tx: Transaction | null) => void;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;

  // Authentication
  loginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<ActionResult>;
  signupWithEmail: (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    confirmPassword: string;
  }) => Promise<ActionResult>;
  loginWithGoogle: (rememberMe?: boolean) => Promise<ActionResult>;
  sendPasswordReset: (email: string) => Promise<ActionResult>;
  logout: () => Promise<void>;

  // Banking operations
  lookupInternalAccount: (accountNumber: string) => Promise<InternalAccountLookup | null>;
  executeTransfer: (input: TransferInput) => Promise<ActionResult<Transaction>>;
  simulateDeposit: (accountId: string, amount: number, remarks: string) => Promise<ActionResult<Transaction>>;
  simulateWithdrawal: (accountId: string, amount: number, remarks: string) => Promise<ActionResult<Transaction>>;

  // Beneficiaries
  addBeneficiary: (data: {
    name: string;
    nickname: string;
    accountNumber: string;
    ifscCode: string;
    bankName: string;
  }) => Promise<ActionResult<Beneficiary>>;
  updateBeneficiary: (
    beneficiaryId: string,
    data: {
      name: string;
      nickname: string;
      accountNumber: string;
      ifscCode: string;
      bankName: string;
      status: 'active' | 'inactive';
    }
  ) => Promise<ActionResult>;
  removeBeneficiary: (beneficiaryId: string) => Promise<void>;
  toggleBeneficiaryFavorite: (beneficiaryId: string) => Promise<void>;

  // Notifications
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;

  // Profile & Settings
  updateProfile: (updates: {
    fullName: string;
    phone: string;
    address: string;
    city: string;
    panNumber?: string;
    aadhaarLast4?: string;
    dateOfBirth?: string;
    occupation?: string;
    nomineeName?: string;
    nomineeRelation?: string;
  }) => Promise<ActionResult>;
  updateSecuritySettings: (updates: {
    twoFactorEnabled?: boolean;
    loginAlertsEnabled?: boolean;
    emailNotificationsEnabled?: boolean;
    accountIdForLimit?: string;
    newDailyLimit?: number;
  }) => Promise<ActionResult>;
  submitSupportTicket: (subject: string, category: string, message: string) => Promise<ActionResult<SupportTicket>>;

  // Admin operations
  adminToggleUserStatus: (userId: string) => Promise<ActionResult>;
  adminCreateCustomer: (input: {
    fullName: string;
    email: string;
    phone: string;
    address?: string;
    city: string;
    panNumber?: string;
    aadhaarLast4?: string;
    dateOfBirth?: string;
    occupation?: string;
    nomineeName?: string;
    nomineeRelation?: string;
    accountTier?: 'Classic' | 'Preferred' | 'Imperia';
    accountType: AccountType;
    openingBalance: number;
  }) => Promise<ActionResult<User>>;
  adminToggleAccountFreeze: (accountId: string) => Promise<ActionResult>;
  adminUpdateAccountLimit: (accountId: string, newLimit: number) => Promise<ActionResult>;
  adminPostAdjustment: (
    accountId: string,
    type: 'credit' | 'debit',
    amount: number,
    remarks: string
  ) => Promise<ActionResult<Transaction>>;
  adminToggleFlagTransaction: (txId: string) => Promise<void>;
  adminSendNotification: (input: {
    targetUserId: string | 'ALL';
    category: NotificationCategory;
    title: string;
    message: string;
  }) => Promise<ActionResult>;
  adminUpdateTicketStatus: (ticketId: string, status: SupportTicket['status']) => Promise<void>;
  adminUpdateSystemSettings: (updates: {
    defaultDailyLimit: number;
    maxSingleTransfer: number;
    maintenanceBanner: string;
    allowNewRegistrations: boolean;
  }) => Promise<ActionResult>;
}

const BankingContext = createContext<BankingContextValue | null>(null);

const LOCAL_STORE_KEY = 'nexabank_local_store_v2';
const LOCAL_SETTINGS_KEY = 'nexabank_system_settings_v2';

const DEFAULT_SYSTEM_SETTINGS: SystemSetting = {
  id: 'global',
  defaultDailyLimit: 250000,
  maxSingleTransfer: 1000000,
  maintenanceBanner: '',
  allowNewRegistrations: true,
  updatedBy: 'System',
  updatedAt: new Date().toISOString(),
};

const EMPTY_STORE: BankingStore = {
  version: 2,
  users: [],
  accounts: [],
  transactions: [],
  beneficiaries: [],
  notifications: [],
  auditLogs: [],
  supportTickets: [],
  sessionUserId: null,
};

function notificationSoundForCategory(category: NotificationCategory): NotificationSoundType {
  switch (category) {
    case 'money_received':
      return 'deposit';
    case 'transfer_success':
      return 'transfer';
    case 'transaction_failed':
      return 'error';
    case 'security':
      return 'security';
    case 'account_activity':
      return 'info';
    case 'system':
    default:
      return 'info';
  }
}

function formatAuthError(err: unknown, fallback: string): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please verify your credentials.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `This domain (${host}) is not authorized for Firebase sign-in yet. Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    }
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Console (Authentication -> Sign-in method). Enable it in your Firebase project settings.';
    default:
      if (err instanceof Error && err.message) return err.message;
      return fallback;
  }
}

const SAMPLE_BENEFICIARIES = [
  {
    suffix: '01',
    name: 'Rahul Sharma',
    nickname: 'Rahul · SBI',
    bankName: 'SBI',
    accountNumber: '123456789012',
    ifscCode: 'SBIN0000813',
    isFavorite: true,
  },
  {
    suffix: '02',
    name: 'Priya Verma',
    nickname: 'Priya · HDFC Bank',
    bankName: 'HDFC Bank',
    accountNumber: '234567890123',
    ifscCode: 'HDFC0000240',
    isFavorite: true,
  },
  {
    suffix: '03',
    name: 'Arjun Patel',
    nickname: 'Arjun · ICICI Bank',
    bankName: 'ICICI Bank',
    accountNumber: '345678901234',
    ifscCode: 'ICIC0000024',
    isFavorite: true,
  },
  {
    suffix: '04',
    name: 'Sneha Reddy',
    nickname: 'Sneha · Axis Bank',
    bankName: 'Axis Bank',
    accountNumber: '456789012345',
    ifscCode: 'UTIB0000037',
    isFavorite: false,
  },
  {
    suffix: '05',
    name: 'Aditya Kumar',
    nickname: 'Aditya · PNB',
    bankName: 'PNB',
    accountNumber: '567890123456',
    ifscCode: 'PUNB0001200',
    isFavorite: false,
  },
  {
    suffix: '06',
    name: 'Ananya Singh',
    nickname: 'Ananya · Kotak Bank',
    bankName: 'Kotak Bank',
    accountNumber: '678901234567',
    ifscCode: 'KKBK0000958',
    isFavorite: false,
  },
  {
    suffix: '07',
    name: 'Karan Mehta',
    nickname: 'Karan · Canara Bank',
    bankName: 'Canara Bank',
    accountNumber: '789012345678',
    ifscCode: 'CNRB0000412',
    isFavorite: false,
  },
  {
    suffix: '08',
    name: 'Neha Gupta',
    nickname: 'Neha · Bank of Baroda',
    bankName: 'Bank of Baroda',
    accountNumber: '890123456789',
    ifscCode: 'BARB0NARIMA',
    isFavorite: false,
  },
  {
    suffix: '09',
    name: 'Rohan Das',
    nickname: 'Rohan · Union Bank',
    bankName: 'Union Bank',
    accountNumber: '901234567890',
    ifscCode: 'UBIN0530786',
    isFavorite: false,
  },
  {
    suffix: '10',
    name: 'Divya Nair',
    nickname: 'Divya · IDFC FIRST Bank',
    bankName: 'IDFC FIRST Bank',
    accountNumber: '112233445566',
    ifscCode: 'IDFB0040101',
    isFavorite: false,
  },
] as const;

function buildSeedDirectory(): {
  users: User[];
  accounts: BankAccount[];
  transactions: Transaction[];
} {
  const nowIso = new Date().toISOString();
  const seedCustomers = [
    {
      userId: 'usr_priya_nair',
      accountId: 'acc_priya_nair',
      accountNumber: '409238194502',
      fullName: 'Priya Nair',
      email: 'priya.nair@nexabank.in',
      phone: '+91 98451 62038',
      address: '42, 12th Main Road, HAL 2nd Stage, Indiranagar',
      city: 'Bengaluru, Karnataka 560038',
      customerId: 'CIF-8860102',
      panNumber: 'BDFPN6193K',
      aadhaarLast4: '3109',
      dateOfBirth: '1991-03-14',
      occupation: 'Principal UX Lead',
      nomineeName: 'Vikram Nair',
      nomineeRelation: 'Spouse',
      accountTier: 'Imperia' as const,
      accountType: 'Salary Account' as AccountType,
      branchName: 'Indiranagar Branch, Bengaluru',
      balance: 142500,
    },
    {
      userId: 'usr_rohan_kulkarni',
      accountId: 'acc_rohan_kulkarni',
      accountNumber: '409274108831',
      fullName: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@nexabank.in',
      phone: '+91 97650 38412',
      address: '18 Lane 6, Koregaon Park',
      city: 'Pune, Maharashtra 411001',
      customerId: 'CIF-8860103',
      panNumber: 'CFKPK2947M',
      aadhaarLast4: '5521',
      dateOfBirth: '1989-11-27',
      occupation: 'Chartered Accountant',
      nomineeName: 'Sneha Kulkarni',
      nomineeRelation: 'Mother',
      accountTier: 'Preferred' as const,
      accountType: 'Savings Advantage' as AccountType,
      branchName: 'Koregaon Park Branch, Pune',
      balance: 86400,
    },
    {
      userId: 'usr_ananya_iyer',
      accountId: 'acc_ananya_iyer',
      accountNumber: '409291046720',
      fullName: 'Ananya Iyer',
      email: 'ananya.iyer@nexabank.in',
      phone: '+91 98402 19745',
      address: '7B Kasturba Nagar, 3rd Cross Street, Adyar',
      city: 'Chennai, Tamil Nadu 600020',
      customerId: 'CIF-8860104',
      panNumber: 'AGYPI8402L',
      aadhaarLast4: '9064',
      dateOfBirth: '1986-06-05',
      occupation: 'Founder, Iyer Textiles Export',
      nomineeName: 'Karthik Iyer',
      nomineeRelation: 'Spouse',
      accountTier: 'Imperia' as const,
      accountType: 'Current Reserve' as AccountType,
      branchName: 'Adyar Branch, Chennai',
      balance: 315000,
    },
  ];

  const users: User[] = seedCustomers.map((c) => ({
    id: c.userId,
    fullName: c.fullName,
    email: c.email,
    phone: c.phone,
    address: c.address,
    city: c.city,
    role: 'customer',
    status: 'active',
    createdAt: '2025-04-12T09:00:00+05:30',
    lastLoginAt: nowIso,
    twoFactorEnabled: true,
    loginAlertsEnabled: true,
    emailNotificationsEnabled: true,
    customerId: c.customerId,
    panNumber: c.panNumber,
    aadhaarLast4: c.aadhaarLast4,
    dateOfBirth: c.dateOfBirth,
    occupation: c.occupation,
    nomineeName: c.nomineeName,
    nomineeRelation: c.nomineeRelation,
    kycStatus: 'verified',
    accountTier: c.accountTier,
  }));

  const accounts: BankAccount[] = seedCustomers.map((c) => ({
    id: c.accountId,
    userId: c.userId,
    accountNumber: c.accountNumber,
    ifscCode: 'NEXA0001042',
    branchName: c.branchName,
    accountType: c.accountType,
    balance: c.balance,
    dailyTransferLimit: 250000,
    status: 'active',
    openedAt: '2025-04-12T09:00:00+05:30',
  }));

  const transactions: Transaction[] = [
    {
      id: 'NXB20261201881001',
      accountId: 'acc_priya_nair',
      userId: 'usr_priya_nair',
      senderUserId: 'usr_priya_nair',
      timestamp: '2026-12-01T09:50:00+05:30',
      description: 'December Salary Credit — Infosys BPM',
      counterpartyName: 'Infosys BPM Payroll',
      counterpartyAccount: '002401998211',
      counterpartyIfsc: 'ICIC0000024',
      rail: 'NEFT',
      category: 'Salary & Income',
      type: 'credit',
      amount: 125000,
      balanceAfter: 175000,
      status: 'completed',
      remarks: 'NEFT/INFY/SAL1226/PRIYA NAIR',
      flagged: false,
    },
    {
      id: 'NXB20261206881002',
      accountId: 'acc_priya_nair',
      userId: 'usr_priya_nair',
      senderUserId: 'usr_priya_nair',
      timestamp: '2026-12-06T15:10:00+05:30',
      description: 'Indiranagar Apartment Maintenance & Rent',
      counterpartyName: 'Prestige Shantiniketan RWA',
      counterpartyAccount: '30194820194',
      counterpartyIfsc: 'SBIN0000813',
      rail: 'IMPS',
      category: 'Rent & Housing',
      type: 'debit',
      amount: 32500,
      balanceAfter: 142500,
      status: 'completed',
      remarks: 'December Villa Maintenance — Bengaluru',
      flagged: false,
    },
    {
      id: 'NXB20261125882001',
      accountId: 'acc_rohan_kulkarni',
      userId: 'usr_rohan_kulkarni',
      senderUserId: 'usr_rohan_kulkarni',
      timestamp: '2026-11-25T11:20:00+05:30',
      description: 'Statutory Audit & Tax Retainer Fee',
      counterpartyName: 'Bajaj Finserv Advisory',
      counterpartyAccount: '918020048192011',
      counterpartyIfsc: 'UTIB0000037',
      rail: 'IMPS',
      category: 'Salary & Income',
      type: 'credit',
      amount: 64000,
      balanceAfter: 104600,
      status: 'completed',
      remarks: 'Q3 Advisory Retainer — Pune Practice',
      flagged: false,
    },
    {
      id: 'NXB20261210882002',
      accountId: 'acc_rohan_kulkarni',
      userId: 'usr_rohan_kulkarni',
      senderUserId: 'usr_rohan_kulkarni',
      timestamp: '2026-12-10T16:45:00+05:30',
      description: 'LIC Housing Finance Home Loan EMI',
      counterpartyName: 'LIC Housing Finance Ltd',
      counterpartyAccount: '50200048192044',
      counterpartyIfsc: 'HDFC0000240',
      rail: 'NEFT',
      category: 'Utilities & Bills',
      type: 'debit',
      amount: 18200,
      balanceAfter: 86400,
      status: 'completed',
      remarks: 'Auto-ECS EMI #42 — Koregaon Park',
      flagged: false,
    },
    {
      id: 'NXB20261208883001',
      accountId: 'acc_ananya_iyer',
      userId: 'usr_ananya_iyer',
      senderUserId: 'usr_ananya_iyer',
      timestamp: '2026-12-08T13:15:00+05:30',
      description: 'Export Invoice #ITE-2026-884 Settlement',
      counterpartyName: 'Lakshmi Mills Export Settlement',
      counterpartyAccount: '30948102938',
      counterpartyIfsc: 'SBIN0000800',
      rail: 'RTGS',
      category: 'Salary & Income',
      type: 'credit',
      amount: 245000,
      balanceAfter: 363500,
      status: 'completed',
      remarks: 'RTGS High-Value Commercial Trade Settlement',
      flagged: true,
    },
    {
      id: 'NXB20261212883002',
      accountId: 'acc_ananya_iyer',
      userId: 'usr_ananya_iyer',
      senderUserId: 'usr_ananya_iyer',
      timestamp: '2026-12-12T10:30:00+05:30',
      description: 'Monthly GST Outward Tax Remittance',
      counterpartyName: 'CBIC GST Portals Settlement',
      counterpartyAccount: '30001928475',
      counterpartyIfsc: 'SBIN0000300',
      rail: 'IMPS',
      category: 'Utilities & Bills',
      type: 'debit',
      amount: 48500,
      balanceAfter: 315000,
      status: 'completed',
      remarks: 'GST PMT-06 Challan — Iyer Textiles Export',
      flagged: false,
    },
  ];

  return { users, accounts, transactions };
}

function buildPrimaryLedgerTransactions(accountId: string, userId: string): Transaction[] {
  return [
    {
      id: `NXB20260728410912_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-07-28T10:15:00+05:30',
      description: 'July 2026 Salary Credit — TCS Mumbai',
      counterpartyName: 'Tata Consultancy Services Payroll',
      counterpartyAccount: '50200018492011',
      counterpartyIfsc: 'HDFC0000240',
      rail: 'NEFT',
      category: 'Salary & Income',
      type: 'credit',
      amount: 165000,
      balanceAfter: 190000,
      status: 'completed',
      remarks: 'NEFT/TCSL/SAL0726',
      flagged: false,
    },
    {
      id: `NXB20260805772301_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-08-05T11:30:00+05:30',
      description: 'Flat 1402 Prabhadevi Monthly Rent',
      counterpartyName: 'Rajeshwari Holdings',
      counterpartyAccount: '50100394812044',
      counterpartyIfsc: 'HDFC0000240',
      rail: 'IMPS',
      category: 'Rent & Housing',
      type: 'debit',
      amount: 42000,
      balanceAfter: 148000,
      status: 'completed',
      remarks: 'August 2026 House Rent — Sea Breeze Towers',
      flagged: false,
    },
    {
      id: `NXB20260910339184_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-09-10T09:45:00+05:30',
      description: 'Zerodha Mutual Fund SIP Auto-Debit',
      counterpartyName: 'Zerodha Broking Ltd',
      counterpartyAccount: '50200091847201',
      counterpartyIfsc: 'HDFC0000240',
      rail: 'NEFT',
      category: 'Investments & SIP',
      type: 'debit',
      amount: 35000,
      balanceAfter: 113000,
      status: 'completed',
      remarks: 'Nifty 50 Index & Flexi Cap Systematic Plan',
      flagged: false,
    },
    {
      id: `NXB20261015662019_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-10-15T14:20:00+05:30',
      description: 'Adani Electricity & Airtel Fiber Bill',
      counterpartyName: 'Adani Electricity Mumbai Ltd',
      counterpartyAccount: '002405019283',
      counterpartyIfsc: 'ICIC0000024',
      rail: 'IMPS',
      category: 'Utilities & Bills',
      type: 'debit',
      amount: 6350,
      balanceAfter: 106650,
      status: 'completed',
      remarks: 'BBPS Consumer 102948571 + Broadband',
      flagged: false,
    },
    {
      id: `NXB20261102884210_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-11-02T10:05:00+05:30',
      description: 'November Salary & Diwali Bonus Credit',
      counterpartyName: 'Tata Consultancy Services Payroll',
      counterpartyAccount: '50200018492011',
      counterpartyIfsc: 'HDFC0000240',
      rail: 'NEFT',
      category: 'Salary & Income',
      type: 'credit',
      amount: 165000,
      balanceAfter: 271650,
      status: 'completed',
      remarks: 'NEFT/TCSL/SAL1126/FESTIVE BONUS',
      flagged: false,
    },
    {
      id: `NXB20261118449021_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-11-18T17:40:00+05:30',
      description: 'HDFC Millennia Credit Card Bill XX4821',
      counterpartyName: 'HDFC Bank Credit Cards',
      counterpartyAccount: '409200004821',
      counterpartyIfsc: 'HDFC0000001',
      rail: 'NEFT',
      category: 'Dining & Retail',
      type: 'debit',
      amount: 40000,
      balanceAfter: 231650,
      status: 'completed',
      remarks: 'November Statement Auto-Settlement',
      flagged: false,
    },
    {
      id: `NXB20261204551290_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-12-04T12:10:00+05:30',
      description: 'Flat 1402 Prabhadevi Monthly Rent',
      counterpartyName: 'Rajeshwari Holdings',
      counterpartyAccount: '50100394812044',
      counterpartyIfsc: 'HDFC0000240',
      rail: 'IMPS',
      category: 'Rent & Housing',
      type: 'debit',
      amount: 42000,
      balanceAfter: 189650,
      status: 'completed',
      remarks: 'December 2026 House Rent — Sea Breeze Towers',
      flagged: false,
    },
    {
      id: `NXB20261214901245_${userId.slice(0, 6)}`,
      accountId,
      userId,
      senderUserId: userId,
      timestamp: '2026-12-14T18:55:00+05:30',
      description: 'ATM Cash Withdrawal — Nariman Point',
      counterpartyName: 'Nariman Point ATM #042',
      counterpartyAccount: '409200000042',
      counterpartyIfsc: 'NEXA0001042',
      rail: 'WITHDRAWAL',
      category: 'Cash Withdrawal',
      type: 'debit',
      amount: 5000,
      balanceAfter: 184650,
      status: 'completed',
      remarks: 'Self Cash Withdrawal — Nariman Point Lobby ATM',
      flagged: false,
    },
  ];
}

function loadLocalStore(): BankingStore {
  if (typeof window === 'undefined') return EMPTY_STORE;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BankingStore>;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.accounts)) {
        return {
          version: 2,
          users: parsed.users,
          accounts: parsed.accounts,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          beneficiaries: Array.isArray(parsed.beneficiaries) ? parsed.beneficiaries : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [],
          sessionUserId: parsed.sessionUserId ?? null,
        };
      }
    }
  } catch {
    // Fall back to fresh seeded store
  }

  const seed = buildSeedDirectory();
  return {
    version: 2,
    users: seed.users,
    accounts: seed.accounts,
    transactions: seed.transactions,
    beneficiaries: [],
    notifications: [],
    auditLogs: [],
    supportTickets: [],
    sessionUserId: null,
  };
}

function saveLocalStore(store: BankingStore) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function loadSystemSettings(): SystemSetting {
  if (typeof window === 'undefined') return DEFAULT_SYSTEM_SETTINGS;
  try {
    const raw = window.localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SystemSetting>;
      return {
        ...DEFAULT_SYSTEM_SETTINGS,
        ...parsed,
      };
    }
  } catch {
    // Ignore parse error
  }
  return DEFAULT_SYSTEM_SETTINGS;
}

export const BankingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<'admin' | 'customer'>('customer');
  const [systemSettings, setSystemSettings] = useState<SystemSetting | null>(loadSystemSettings);

  const [storeState, setStoreState] = useState<BankingStore>(loadLocalStore);
  const storeRef = useRef<BankingStore>(storeState);

  const [selectedReceiptTx, setSelectedReceiptTx] = useState<Transaction | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(isNotificationSoundEnabled);

  const inFlightOpsRef = useRef<Set<string>>(new Set());
  const pendingSignupMetaRef = useRef<{ fullName?: string; phone?: string } | null>(null);

  const commitStore = useCallback((updater: (prev: BankingStore) => BankingStore): BankingStore => {
    const next = updater(storeRef.current);
    storeRef.current = next;
    setStoreState(next);
    saveLocalStore(next);
    return next;
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setNotificationSoundEnabled(enabled);
    setSoundEnabledState(enabled);
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    playNotificationSound(toast.sound ?? toast.type);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const currentUser = useMemo(() => {
    if (!firebaseUser) return null;
    return storeState.users.find((u) => u.id === firebaseUser.uid) ?? null;
  }, [firebaseUser, storeState.users]);

  const isAdminUser = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      (currentUser?.role === 'admin' || firebaseUser.email?.toLowerCase() === 'surajamrocksat@gmail.com')
  );

  const provisionLocalUser = useCallback(
    (fbUser: FirebaseUser): User => {
      const uid = fbUser.uid;
      const nowIso = new Date().toISOString();
      const pendingMeta = pendingSignupMetaRef.current;
      pendingSignupMetaRef.current = null;

      let resolvedUser: User | null = null;

      commitStore((prev) => {
        // Ensure sample Indian retail customer directory exists
        const seed = buildSeedDirectory();
        const existingUserIds = new Set(prev.users.map((u) => u.id));
        const existingAccIds = new Set(prev.accounts.map((a) => a.id));
        const existingTxIds = new Set(prev.transactions.map((t) => t.id));

        let nextUsers = [...prev.users, ...seed.users.filter((u) => !existingUserIds.has(u.id))];
        let nextAccounts = [...prev.accounts, ...seed.accounts.filter((a) => !existingAccIds.has(a.id))];
        let nextTransactions = [
          ...prev.transactions,
          ...seed.transactions.filter((t) => !existingTxIds.has(t.id)),
        ];
        let nextBeneficiaries = [...prev.beneficiaries];
        let nextNotifications = [...prev.notifications];
        let nextAuditLogs = [...prev.auditLogs];

        const existingProfile = nextUsers.find((u) => u.id === uid);
        const seedMarkerKey = `nexabank_beneficiaries_seeded_${uid}`;
        const alreadySeededBeneficiaries =
          typeof window !== 'undefined' && window.localStorage.getItem(seedMarkerKey) === '1';

        if (existingProfile) {
          const updatedProfile: User = {
            ...existingProfile,
            lastLoginAt: nowIso,
            email: fbUser.email || existingProfile.email,
            fullName: existingProfile.fullName || fbUser.displayName || existingProfile.fullName,
          };
          nextUsers = nextUsers.map((u) => (u.id === uid ? updatedProfile : u));

          const hasAnyUserBen = nextBeneficiaries.some((b) => b.userId === uid);
          if (!hasAnyUserBen && !alreadySeededBeneficiaries) {
            for (const sample of SAMPLE_BENEFICIARIES) {
              nextBeneficiaries.push({
                id: `ben_${uid}_${sample.suffix}`,
                userId: uid,
                name: sample.name,
                nickname: sample.nickname,
                accountNumber: sample.accountNumber,
                ifscCode: sample.ifscCode,
                bankName: sample.bankName,
                isFavorite: sample.isFavorite,
                status: 'active',
                addedAt: nowIso,
              });
            }
            if (typeof window !== 'undefined') {
              window.localStorage.setItem(seedMarkerKey, '1');
            }
          }

          resolvedUser = updatedProfile;
          return {
            ...prev,
            users: nextUsers,
            accounts: nextAccounts,
            transactions: nextTransactions,
            beneficiaries: nextBeneficiaries,
            sessionUserId: uid,
          };
        }

        const email = fbUser.email || 'customer@nexabank.in';
        const fullName =
          pendingMeta?.fullName?.trim() ||
          fbUser.displayName?.trim() ||
          email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) ||
          'NexaBank Customer';
        const phone = pendingMeta?.phone?.trim() || fbUser.phoneNumber || '+91 98204 71290';

        const isAdminAccount =
          fbUser.emailVerified && email.toLowerCase() === 'surajamrocksat@gmail.com';
        const role: User['role'] = isAdminAccount ? 'admin' : 'customer';
        const customerId = `CIF-${Math.floor(8860000 + Math.random() * 90000)}`;
        const accountId = `acc_${uid.slice(0, 14)}`;
        const accountNumber = generateAccountNumber(nextAccounts.map((a) => a.accountNumber));
        const openingBalance = 184650;
        const ntfId = `ntf_welcome_${uid.slice(0, 12)}`;
        const audId = `aud_register_${uid.slice(0, 12)}`;

        const createdProfile: User = {
          id: uid,
          fullName,
          email,
          phone,
          address: '1402 Sea Breeze Towers, Prabhadevi',
          city: 'Mumbai, Maharashtra 400025',
          role,
          status: 'active',
          createdAt: nowIso,
          lastLoginAt: nowIso,
          twoFactorEnabled: true,
          loginAlertsEnabled: true,
          emailNotificationsEnabled: true,
          customerId,
          panNumber: 'ABCPD4829F',
          aadhaarLast4: '7412',
          dateOfBirth: '1992-08-19',
          occupation: role === 'admin' ? 'Chief Banking Operations Officer' : 'Senior Product Engineer',
          nomineeName: 'Meera Deshmukh',
          nomineeRelation: 'Spouse',
          kycStatus: 'verified',
          accountTier: 'Preferred',
        };

        const createdAccount: BankAccount = {
          id: accountId,
          userId: uid,
          accountNumber,
          ifscCode: 'NEXA0001042',
          branchName: 'Nariman Point Flagship Branch, Mumbai',
          accountType: 'Savings Advantage',
          balance: openingBalance,
          dailyTransferLimit: systemSettings?.defaultDailyLimit ?? 250000,
          status: 'active',
          openedAt: '2026-07-01T09:15:00+05:30',
        };

        const ledgerTxs = buildPrimaryLedgerTransactions(accountId, uid);

        nextUsers = [createdProfile, ...nextUsers];
        nextAccounts = [createdAccount, ...nextAccounts];
        nextTransactions = [...ledgerTxs, ...nextTransactions];

        // Seed the 10 Indian sample beneficiaries
        for (const sample of SAMPLE_BENEFICIARIES) {
          nextBeneficiaries.push({
            id: `ben_${uid}_${sample.suffix}`,
            userId: uid,
            name: sample.name,
            nickname: sample.nickname,
            accountNumber: sample.accountNumber,
            ifscCode: sample.ifscCode,
            bankName: sample.bankName,
            isFavorite: sample.isFavorite,
            status: 'active',
            addedAt: nowIso,
          });
        }

        if (typeof window !== 'undefined') {
          window.localStorage.setItem(seedMarkerKey, '1');
        }

        nextNotifications = [
          {
            id: ntfId,
            userId: uid,
            senderUserId: uid,
            category: 'account_activity',
            title: 'Welcome to NexaBank India',
            message: `Your Savings Advantage account (${maskAccountNumber(accountNumber)}) is active with ${formatINR(openingBalance)} available balance.`,
            timestamp: nowIso,
            read: false,
            relatedTransactionId: ledgerTxs[ledgerTxs.length - 1]?.id,
          },
          ...nextNotifications,
        ];

        nextAuditLogs = [
          {
            id: audId,
            actorId: uid,
            actorName: fullName,
            actorRole: role,
            action: 'USER_AUTHENTICATED',
            target: accountNumber,
            details: `Authenticated via Firebase Auth (${role}) for account ${maskAccountNumber(accountNumber)}.`,
            timestamp: nowIso,
            severity: 'info',
          },
          ...nextAuditLogs,
        ];

        resolvedUser = createdProfile;
        return {
          ...prev,
          users: nextUsers,
          accounts: nextAccounts,
          transactions: nextTransactions,
          beneficiaries: nextBeneficiaries,
          notifications: nextNotifications,
          auditLogs: nextAuditLogs,
          sessionUserId: uid,
        };
      });

      return resolvedUser!;
    },
    [commitStore, systemSettings?.defaultDailyLimit]
  );

  // Firebase Authentication State Listener (Authentication only — no Firestore)
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setWorkspaceError(null);
        setWorkspaceMode('customer');
        commitStore((prev) => ({ ...prev, sessionUserId: null }));
        setAuthReady(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      setWorkspaceError(null);
      try {
        provisionLocalUser(fbUser);
      } catch (error) {
        console.error('Failed to initialize NexaBank profile:', error);
        setWorkspaceError('Could not initialize your NexaBank profile.');
      } finally {
        if (active) {
          setAuthReady(true);
          setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [commitStore, provisionLocalUser]);

  // --- AUTHENTICATION ACTIONS ---
  const loginWithEmail = useCallback(
    async (email: string, password: string, rememberMe: boolean): Promise<ActionResult> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'Please enter a valid email address.' };
      }
      if (!password) {
        return { ok: false, error: 'Please enter your password.' };
      }
      try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        await signInWithEmailAndPassword(auth, cleanEmail, password);
        pushToast({ type: 'success', sound: 'login', title: 'Welcome back to NexaBank' });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: formatAuthError(err, 'Sign-in failed. Please try again.') };
      }
    },
    [pushToast]
  );

  const signupWithEmail = useCallback(
    async (input: {
      fullName: string;
      email: string;
      phone: string;
      password: string;
      confirmPassword: string;
    }): Promise<ActionResult> => {
      const fullName = input.fullName.trim();
      const cleanEmail = input.email.trim().toLowerCase();
      const phone = input.phone.trim();
      if (fullName.length < 2) {
        return { ok: false, error: 'Full name must be at least 2 characters.' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      if (phone.replace(/\D/g, '').length < 10) {
        return { ok: false, error: 'Enter a valid 10-digit mobile number.' };
      }
      if (input.password.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters.' };
      }
      if (input.password !== input.confirmPassword) {
        return { ok: false, error: 'Passwords do not match.' };
      }

      try {
        await setPersistence(auth, browserLocalPersistence);
        pendingSignupMetaRef.current = { fullName, phone };
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, input.password);
        await updateFirebaseAuthProfile(cred.user, { displayName: fullName });
        provisionLocalUser(cred.user);
        pushToast({
          type: 'success',
          sound: 'login',
          title: 'Account created',
          description: `Welcome to NexaBank, ${fullName}.`,
        });
        return { ok: true };
      } catch (err) {
        pendingSignupMetaRef.current = null;
        return { ok: false, error: formatAuthError(err, 'Could not create your account.') };
      }
    },
    [provisionLocalUser, pushToast]
  );

  const loginWithGoogle = useCallback(
    async (rememberMe = true): Promise<ActionResult> => {
      try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        await signInWithPopup(auth, googleProvider);
        pushToast({ type: 'success', sound: 'login', title: 'Signed in with Google' });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: formatAuthError(err, 'Google sign-in failed.') };
      }
    },
    [pushToast]
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<ActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Enter a valid email address to reset your password.' };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: formatAuthError(err, 'Could not send password reset email.') };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
      pushToast({ type: 'info', sound: 'logout', title: 'Signed out of NexaBank' });
    } catch (error) {
      console.error('Sign out error:', error);
    }
  }, [pushToast]);

  const transactions = useMemo(
    () =>
      [...storeState.transactions].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      ),
    [storeState.transactions]
  );

  const store = useMemo<BankingStore>(() => {
    if (!currentUser) return EMPTY_STORE;
    return {
      ...storeState,
      transactions,
      sessionUserId: currentUser.id,
    };
  }, [currentUser, storeState, transactions]);

  const userAccounts = useMemo(
    () => (currentUser ? storeState.accounts.filter((a) => a.userId === currentUser.id) : []),
    [storeState.accounts, currentUser]
  );

  const userTransactions = useMemo(
    () => (currentUser ? transactions.filter((t) => t.userId === currentUser.id) : []),
    [transactions, currentUser]
  );

  const userBeneficiaries = useMemo(
    () => (currentUser ? storeState.beneficiaries.filter((b) => b.userId === currentUser.id) : []),
    [storeState.beneficiaries, currentUser]
  );

  const userNotifications = useMemo(
    () =>
      currentUser
        ? storeState.notifications
            .filter((n) => n.userId === currentUser.id)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        : [],
    [storeState.notifications, currentUser]
  );

  const unreadNotificationCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  // --- INTERNAL ACCOUNT ROUTING LOOKUP ---
  const lookupInternalAccount = useCallback(
    async (accountNumber: string): Promise<InternalAccountLookup | null> => {
      const cleaned = accountNumber.replace(/\D/g, '');
      if (cleaned.length < 9 || cleaned.length > 18) return null;
      const acc = storeRef.current.accounts.find((a) => a.accountNumber === cleaned);
      if (!acc) return null;
      const owner = storeRef.current.users.find((u) => u.id === acc.userId);
      return {
        accountId: acc.id,
        accountNumber: acc.accountNumber,
        ifscCode: acc.ifscCode,
        userId: acc.userId,
        ownerName: owner?.fullName ?? 'NexaBank Customer',
        status: acc.status,
      };
    },
    []
  );

  // --- TRANSFER ---
  const executeTransfer = useCallback(
    async (input: TransferInput): Promise<ActionResult<Transaction>> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      const opKey = input.idempotencyKey || `tx_${input.fromAccountId}_${input.recipientAccountNumber}_${input.amount}`;
      if (inFlightOpsRef.current.has(opKey)) {
        return { ok: false, error: 'This transfer is already being processed. Please wait.' };
      }

      const cleanedAcct = input.recipientAccountNumber.replace(/\D/g, '');
      const normalizedIfsc = input.recipientIfsc.trim().toUpperCase();
      const amount = Math.round(input.amount * 100) / 100;

      if (cleanedAcct.length < 9 || cleanedAcct.length > 18) {
        return { ok: false, error: 'Enter a valid recipient account number (9–18 digits).' };
      }
      if (!validateIFSC(normalizedIfsc)) {
        return { ok: false, error: 'Invalid IFSC code format (e.g., NEXA0001042 or HDFC0000240).' };
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Transfer amount must be greater than ₹0.00.' };
      }
      if (input.rail === 'RTGS' && amount < 200000) {
        return { ok: false, error: 'RTGS transfers require a minimum amount of ₹2,00,000.00. Choose IMPS or NEFT.' };
      }
      if (input.rail === 'IMPS' && amount > 500000) {
        return { ok: false, error: 'IMPS transfers are capped at ₹5,00,000.00 per transaction. Choose NEFT or RTGS.' };
      }

      inFlightOpsRef.current.add(opKey);
      const txId = input.idempotencyKey || generateTransactionId();
      const creditTxId = `${txId}_CR`;
      const nowIso = new Date().toISOString();

      try {
        const snapshot = storeRef.current;
        const senderAcc = snapshot.accounts.find((a) => a.id === input.fromAccountId);
        if (!senderAcc) return { ok: false, error: 'Source account not found.' };
        if (senderAcc.userId !== currentUser.id) return { ok: false, error: 'Unauthorized account access.' };
        if (cleanedAcct === senderAcc.accountNumber) {
          return { ok: false, error: 'Source and destination account numbers cannot be identical.' };
        }
        if (snapshot.transactions.some((t) => t.id === txId)) {
          return { ok: false, error: 'Duplicate transfer detected. This transaction has already been submitted.' };
        }

        if (senderAcc.status === 'frozen' || amount > senderAcc.balance) {
          const isFrozen = senderAcc.status === 'frozen';
          const failId = generateTransactionId();
          const failedTx: Transaction = {
            id: failId,
            accountId: senderAcc.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            timestamp: nowIso,
            description: `Transfer to ${input.recipientName.trim()} (${isFrozen ? 'Blocked' : 'Insufficient Funds'})`,
            counterpartyName: input.recipientName.trim(),
            counterpartyAccount: cleanedAcct,
            counterpartyIfsc: normalizedIfsc,
            rail: input.rail,
            category: input.category,
            type: 'debit',
            amount,
            balanceAfter: senderAcc.balance,
            status: 'failed',
            remarks: isFrozen
              ? 'Account is currently frozen by Bank Administration.'
              : 'Declined due to insufficient available balance.',
            flagged: false,
          };
          const failNotif: BankNotification = {
            id: `ntf_${Date.now()}_f`,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'transaction_failed',
            title: isFrozen ? 'Transfer Declined – Account Frozen' : 'Transfer Failed – Insufficient Funds',
            message: isFrozen
              ? `Attempted transfer of ${formatINR(amount)} to ${input.recipientName.trim()} failed because account ${maskAccountNumber(senderAcc.accountNumber)} is frozen.`
              : `Your transfer of ${formatINR(amount)} to ${input.recipientName.trim()} could not be processed. Available balance: ${formatINR(senderAcc.balance)}.`,
            timestamp: nowIso,
            read: false,
            relatedTransactionId: failId,
          };
          commitStore((prev) => ({
            ...prev,
            transactions: [failedTx, ...prev.transactions],
            notifications: [failNotif, ...prev.notifications],
          }));

          pushToast({
            type: 'error',
            sound: 'error',
            title: isFrozen ? 'Transfer declined' : 'Transfer failed',
            description: isFrozen
              ? `Account ${maskAccountNumber(senderAcc.accountNumber)} is frozen.`
              : `Insufficient balance in ${senderAcc.accountType}.`,
          });

          return {
            ok: false,
            error: isFrozen
              ? 'This account is frozen. Transfers are temporarily restricted; contact Bank Administration.'
              : `Insufficient available balance (${formatINR(senderAcc.balance)}). A failed transaction alert has been recorded.`,
          };
        }

        if (amount > senderAcc.dailyTransferLimit) {
          return {
            ok: false,
            error: `Amount exceeds your daily transfer limit of ${formatINR(senderAcc.dailyTransferLimit)}.`,
          };
        }

        const internalTargetAcc = snapshot.accounts.find((a) => a.accountNumber === cleanedAcct);
        const internalTargetOwner = internalTargetAcc
          ? snapshot.users.find((u) => u.id === internalTargetAcc.userId)
          : undefined;

        if (internalTargetAcc && internalTargetAcc.status === 'frozen') {
          return {
            ok: false,
            error: 'The recipient NexaBank account is currently frozen and cannot accept transfers.',
          };
        }

        const recipientDisplayName = internalTargetOwner
          ? internalTargetOwner.fullName
          : input.recipientName.trim();
        const senderNextBalance = Math.round((senderAcc.balance - amount) * 100) / 100;
        const cleanRemarks = input.remarks.trim() || `${input.rail} transfer to ${recipientDisplayName}`;

        const debitTxResult: Transaction = {
          id: txId,
          accountId: senderAcc.id,
          userId: currentUser.id,
          senderUserId: currentUser.id,
          timestamp: nowIso,
          description: `${input.rail} Transfer to ${recipientDisplayName}`,
          counterpartyName: recipientDisplayName,
          counterpartyAccount: cleanedAcct,
          counterpartyIfsc: internalTargetAcc ? internalTargetAcc.ifscCode : normalizedIfsc,
          rail: input.rail,
          category: input.category,
          type: 'debit',
          amount,
          balanceAfter: senderNextBalance,
          status: 'completed',
          remarks: cleanRemarks,
          flagged: false,
        };

        const senderNotif: BankNotification = {
          id: `ntf_${Date.now()}_s`,
          userId: currentUser.id,
          senderUserId: currentUser.id,
          category: 'transfer_success',
          title: `${input.rail} Transfer Completed`,
          message: `${formatINR(amount)} sent to ${recipientDisplayName} (${maskAccountNumber(cleanedAcct)}). Ref: ${txId}.`,
          timestamp: nowIso,
          read: false,
          relatedTransactionId: txId,
        };

        const auditEntry: AuditLog = {
          id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          actorId: currentUser.id,
          actorName: currentUser.fullName,
          actorRole: currentUser.role,
          action: `${input.rail}_TRANSFER`,
          target: `${maskAccountNumber(senderAcc.accountNumber)} -> ${maskAccountNumber(cleanedAcct)}`,
          details: `Transferred ${formatINR(amount)} to ${recipientDisplayName} (${txId}).`,
          timestamp: nowIso,
          severity: amount >= 200000 ? 'warning' : 'info',
        };

        commitStore((prev) => {
          let nextAccounts = prev.accounts.map((a) =>
            a.id === senderAcc.id ? { ...a, balance: senderNextBalance } : a
          );
          const nextTransactions = [debitTxResult, ...prev.transactions];
          const nextNotifications = [senderNotif, ...prev.notifications];
          let nextBeneficiaries = prev.beneficiaries;

          if (internalTargetAcc) {
            const receiverNextBal = Math.round((internalTargetAcc.balance + amount) * 100) / 100;
            nextAccounts = nextAccounts.map((a) =>
              a.id === internalTargetAcc.id ? { ...a, balance: receiverNextBal } : a
            );
            nextTransactions.unshift({
              id: creditTxId,
              accountId: internalTargetAcc.id,
              userId: internalTargetAcc.userId,
              senderUserId: currentUser.id,
              timestamp: nowIso,
              description: `${input.rail} Received from ${currentUser.fullName}`,
              counterpartyName: currentUser.fullName,
              counterpartyAccount: senderAcc.accountNumber,
              counterpartyIfsc: senderAcc.ifscCode,
              rail: input.rail,
              category: 'Fund Transfer',
              type: 'credit',
              amount,
              balanceAfter: receiverNextBal,
              status: 'completed',
              remarks: cleanRemarks,
              flagged: false,
            });
            nextNotifications.unshift({
              id: `ntf_${Date.now()}_r`,
              userId: internalTargetAcc.userId,
              senderUserId: currentUser.id,
              category: 'money_received',
              title: 'Money Received in Account',
              message: `${formatINR(amount)} credited from ${currentUser.fullName} via ${input.rail} (Ref: ${creditTxId}).`,
              timestamp: nowIso,
              read: false,
              relatedTransactionId: creditTxId,
            });
          }

          if (
            input.saveBeneficiary &&
            !prev.beneficiaries.some((b) => b.userId === currentUser.id && b.accountNumber === cleanedAcct)
          ) {
            nextBeneficiaries = [
              {
                id: `ben_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                userId: currentUser.id,
                name: recipientDisplayName,
                nickname: recipientDisplayName.split(' ')[0],
                accountNumber: cleanedAcct,
                ifscCode: internalTargetAcc ? internalTargetAcc.ifscCode : normalizedIfsc,
                bankName: internalTargetAcc
                  ? 'NexaBank India'
                  : input.beneficiaryBankName?.trim() || 'External Bank',
                isFavorite: false,
                status: 'active',
                addedAt: nowIso,
              },
              ...nextBeneficiaries,
            ];
          }

          return {
            ...prev,
            accounts: nextAccounts,
            transactions: nextTransactions,
            notifications: nextNotifications,
            beneficiaries: nextBeneficiaries,
            auditLogs: [auditEntry, ...prev.auditLogs],
          };
        });

        pushToast({
          type: 'success',
          sound: 'transfer',
          title: 'Transfer completed',
          description: `${formatINR(amount)} sent to ${recipientDisplayName} (${txId}).`,
        });

        return { ok: true, data: debitTxResult };
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [commitStore, currentUser, pushToast]
  );

  // --- DEPOSIT ---
  const simulateDeposit = useCallback(
    async (accountId: string, amount: number, remarks: string): Promise<ActionResult<Transaction>> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
        return { ok: false, error: 'Enter a deposit between ₹1.00 and ₹10,00,000.00.' };
      }
      const opKey = `dep_${accountId}`;
      if (inFlightOpsRef.current.has(opKey)) {
        return { ok: false, error: 'Deposit is currently processing. Please wait.' };
      }
      inFlightOpsRef.current.add(opKey);

      try {
        const account = storeRef.current.accounts.find((a) => a.id === accountId);
        if (!account) return { ok: false, error: 'Account not found.' };
        if (account.userId !== currentUser.id) return { ok: false, error: 'Unauthorized account access.' };
        if (account.status === 'frozen') return { ok: false, error: 'Frozen accounts cannot process deposits.' };

        const rounded = Math.round(amount * 100) / 100;
        const nextBalance = Math.round((account.balance + rounded) * 100) / 100;
        const cleanRemarks = remarks.trim() || 'Branch / Cash deposit';
        const txId = generateTransactionId();
        const nowIso = new Date().toISOString();

        const createdTx: Transaction = {
          id: txId,
          accountId: account.id,
          userId: currentUser.id,
          senderUserId: currentUser.id,
          timestamp: nowIso,
          description: 'Branch / Cash Deposit',
          counterpartyName: 'Self Deposit',
          counterpartyAccount: account.accountNumber,
          counterpartyIfsc: account.ifscCode,
          rail: 'DEPOSIT',
          category: 'Cash Deposit',
          type: 'credit',
          amount: rounded,
          balanceAfter: nextBalance,
          status: 'completed',
          remarks: cleanRemarks,
          flagged: false,
        };

        commitStore((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, balance: nextBalance } : a)),
          transactions: [createdTx, ...prev.transactions],
          notifications: [
            {
              id: `ntf_${Date.now()}`,
              userId: currentUser.id,
              senderUserId: currentUser.id,
              category: 'money_received',
              title: 'Deposit Credited',
              message: `${formatINR(rounded)} credited to ${account.accountType} (${maskAccountNumber(account.accountNumber)}). Updated balance: ${formatINR(nextBalance)}.`,
              timestamp: nowIso,
              read: false,
              relatedTransactionId: txId,
            },
            ...prev.notifications,
          ],
          auditLogs: [
            {
              id: `aud_${Date.now()}`,
              actorId: currentUser.id,
              actorName: currentUser.fullName,
              actorRole: currentUser.role,
              action: 'ACCOUNT_DEPOSIT',
              target: maskAccountNumber(account.accountNumber),
              details: `Deposited ${formatINR(rounded)} (${cleanRemarks}).`,
              timestamp: nowIso,
              severity: 'info',
            },
            ...prev.auditLogs,
          ],
        }));

        pushToast({
          type: 'success',
          sound: 'deposit',
          title: 'Deposit credited',
          description: `${formatINR(rounded)} added to ${account.accountType}.`,
        });
        return { ok: true, data: createdTx };
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [commitStore, currentUser, pushToast]
  );

  // --- WITHDRAWAL ---
  const simulateWithdrawal = useCallback(
    async (accountId: string, amount: number, remarks: string): Promise<ActionResult<Transaction>> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Enter a valid withdrawal amount greater than ₹0.00.' };
      }
      const opKey = `wd_${accountId}`;
      if (inFlightOpsRef.current.has(opKey)) {
        return { ok: false, error: 'Withdrawal is currently processing. Please wait.' };
      }
      inFlightOpsRef.current.add(opKey);

      try {
        const account = storeRef.current.accounts.find((a) => a.id === accountId);
        if (!account) return { ok: false, error: 'Account not found.' };
        if (account.userId !== currentUser.id) return { ok: false, error: 'Unauthorized account access.' };
        if (account.status === 'frozen') return { ok: false, error: 'Frozen accounts cannot process withdrawals.' };

        const rounded = Math.round(amount * 100) / 100;
        if (rounded > account.balance) {
          return {
            ok: false,
            error: `Insufficient balance. Available: ${formatINR(account.balance)}.`,
          };
        }

        const nextBalance = Math.round((account.balance - rounded) * 100) / 100;
        const cleanRemarks = remarks.trim() || 'ATM / Cash withdrawal';
        const txId = generateTransactionId();
        const nowIso = new Date().toISOString();

        const createdTx: Transaction = {
          id: txId,
          accountId: account.id,
          userId: currentUser.id,
          senderUserId: currentUser.id,
          timestamp: nowIso,
          description: 'ATM / Cash Withdrawal',
          counterpartyName: 'NexaBank ATM Network',
          counterpartyAccount: account.accountNumber,
          counterpartyIfsc: account.ifscCode,
          rail: 'WITHDRAWAL',
          category: 'Cash Withdrawal',
          type: 'debit',
          amount: rounded,
          balanceAfter: nextBalance,
          status: 'completed',
          remarks: cleanRemarks,
          flagged: false,
        };

        commitStore((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, balance: nextBalance } : a)),
          transactions: [createdTx, ...prev.transactions],
          notifications: [
            {
              id: `ntf_${Date.now()}`,
              userId: currentUser.id,
              senderUserId: currentUser.id,
              category: 'account_activity',
              title: 'Cash Withdrawal Recorded',
              message: `${formatINR(rounded)} withdrawn from ${account.accountType} (${maskAccountNumber(account.accountNumber)}). Updated balance: ${formatINR(nextBalance)}.`,
              timestamp: nowIso,
              read: false,
              relatedTransactionId: txId,
            },
            ...prev.notifications,
          ],
          auditLogs: [
            {
              id: `aud_${Date.now()}`,
              actorId: currentUser.id,
              actorName: currentUser.fullName,
              actorRole: currentUser.role,
              action: 'ACCOUNT_WITHDRAWAL',
              target: maskAccountNumber(account.accountNumber),
              details: `Withdrew ${formatINR(rounded)} (${cleanRemarks}).`,
              timestamp: nowIso,
              severity: 'info',
            },
            ...prev.auditLogs,
          ],
        }));

        pushToast({
          type: 'success',
          sound: 'withdraw',
          title: 'Withdrawal processed',
          description: `${formatINR(rounded)} debited from ${account.accountType}.`,
        });
        return { ok: true, data: createdTx };
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [commitStore, currentUser, pushToast]
  );

  // --- BENEFICIARIES ---
  const addBeneficiary = useCallback(
    async (data: {
      name: string;
      nickname: string;
      accountNumber: string;
      ifscCode: string;
      bankName: string;
    }): Promise<ActionResult<Beneficiary>> => {
      if (!currentUser) return { ok: false, error: 'Please sign in to add a beneficiary.' };
      const cleanedAcct = data.accountNumber.replace(/\D/g, '');
      const normalizedIfsc = data.ifscCode.trim().toUpperCase();

      if (!data.name.trim()) return { ok: false, error: 'Beneficiary full name is required.' };
      if (cleanedAcct.length < 9 || cleanedAcct.length > 18) {
        return { ok: false, error: 'Account number must be 9 to 18 digits.' };
      }
      if (!validateIFSC(normalizedIfsc)) {
        return { ok: false, error: 'Enter a valid 11-character IFSC code.' };
      }
      if (
        storeRef.current.beneficiaries.some(
          (b) => b.userId === currentUser.id && b.accountNumber === cleanedAcct
        )
      ) {
        return { ok: false, error: 'A beneficiary with this account number is already saved.' };
      }

      const nowIso = new Date().toISOString();
      const created: Beneficiary = {
        id: `ben_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: currentUser.id,
        name: data.name.trim(),
        nickname: data.nickname.trim() || data.name.trim().split(' ')[0],
        accountNumber: cleanedAcct,
        ifscCode: normalizedIfsc,
        bankName: data.bankName.trim() || 'NexaBank India',
        isFavorite: false,
        status: 'active',
        addedAt: nowIso,
      };

      commitStore((prev) => ({
        ...prev,
        beneficiaries: [created, ...prev.beneficiaries],
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'security',
            title: 'New Beneficiary Added',
            message: `${created.name} (${maskAccountNumber(cleanedAcct)}, ${normalizedIfsc}) was added to your payee list.`,
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      pushToast({
        type: 'success',
        sound: 'beneficiary',
        title: 'Beneficiary saved',
        description: `${created.name} is ready for transfers.`,
      });
      return { ok: true, data: created };
    },
    [commitStore, currentUser, pushToast]
  );

  const updateBeneficiary = useCallback(
    async (
      beneficiaryId: string,
      data: {
        name: string;
        nickname: string;
        accountNumber: string;
        ifscCode: string;
        bankName: string;
        status: 'active' | 'inactive';
      }
    ): Promise<ActionResult> => {
      if (!currentUser) return { ok: false, error: 'Please sign in to edit beneficiaries.' };
      const existing = storeRef.current.beneficiaries.find(
        (b) => b.id === beneficiaryId && b.userId === currentUser.id
      );
      if (!existing) return { ok: false, error: 'Beneficiary not found.' };

      const cleanedAcct = data.accountNumber.replace(/\D/g, '');
      const normalizedIfsc = data.ifscCode.trim().toUpperCase();
      if (!data.name.trim()) return { ok: false, error: 'Beneficiary full name is required.' };
      if (cleanedAcct.length < 9 || cleanedAcct.length > 18) {
        return { ok: false, error: 'Account number must be 9 to 18 digits.' };
      }
      if (!validateIFSC(normalizedIfsc)) {
        return { ok: false, error: 'Enter a valid 11-character IFSC code.' };
      }
      if (!data.bankName.trim()) {
        return { ok: false, error: 'Bank name is required.' };
      }
      if (
        storeRef.current.beneficiaries.some(
          (b) => b.id !== beneficiaryId && b.userId === currentUser.id && b.accountNumber === cleanedAcct
        )
      ) {
        return { ok: false, error: 'Another beneficiary already uses this account number.' };
      }

      commitStore((prev) => ({
        ...prev,
        beneficiaries: prev.beneficiaries.map((b) =>
          b.id === beneficiaryId
            ? {
                ...b,
                name: data.name.trim(),
                nickname: data.nickname.trim() || data.name.trim().split(' ')[0],
                accountNumber: cleanedAcct,
                ifscCode: normalizedIfsc,
                bankName: data.bankName.trim(),
                status: data.status,
              }
            : b
        ),
      }));

      pushToast({
        type: 'success',
        sound: 'beneficiary',
        title: 'Beneficiary updated',
        description: `${data.name.trim()} changes saved.`,
      });
      return { ok: true };
    },
    [commitStore, currentUser, pushToast]
  );

  const removeBeneficiary = useCallback(
    async (beneficiaryId: string) => {
      commitStore((prev) => ({
        ...prev,
        beneficiaries: prev.beneficiaries.filter((b) => b.id !== beneficiaryId),
      }));
      pushToast({ type: 'info', sound: 'beneficiary', title: 'Beneficiary removed' });
    },
    [commitStore, pushToast]
  );

  const toggleBeneficiaryFavorite = useCallback(
    async (beneficiaryId: string) => {
      commitStore((prev) => ({
        ...prev,
        beneficiaries: prev.beneficiaries.map((b) =>
          b.id === beneficiaryId ? { ...b, isFavorite: !b.isFavorite } : b
        ),
      }));
    },
    [commitStore]
  );

  // --- NOTIFICATIONS ---
  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      commitStore((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === notificationId ? { ...n, read: true } : n)),
      }));
    },
    [commitStore]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser) return;
    const hasUnread = storeRef.current.notifications.some((n) => n.userId === currentUser.id && !n.read);
    if (!hasUnread) return;
    commitStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.userId === currentUser.id ? { ...n, read: true } : n
      ),
    }));
    pushToast({ type: 'info', title: 'All notifications marked as read' });
  }, [commitStore, currentUser, pushToast]);

  const deleteNotification = useCallback(
    async (notificationId: string) => {
      commitStore((prev) => ({
        ...prev,
        notifications: prev.notifications.filter((n) => n.id !== notificationId),
      }));
    },
    [commitStore]
  );

  // --- PROFILE & SECURITY ---
  const updateProfile = useCallback(
    async (updates: {
      fullName: string;
      phone: string;
      address: string;
      city: string;
      panNumber?: string;
      aadhaarLast4?: string;
      dateOfBirth?: string;
      occupation?: string;
      nomineeName?: string;
      nomineeRelation?: string;
    }): Promise<ActionResult> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      if (!updates.fullName.trim() || updates.fullName.trim().length < 2) {
        return { ok: false, error: 'Full name must be at least 2 characters.' };
      }

      const cleanPan = (updates.panNumber ?? '').trim().toUpperCase();
      if (cleanPan && !validatePAN(cleanPan)) {
        return { ok: false, error: 'Enter a valid 10-character PAN (for example, ABCPD4829F).' };
      }
      const cleanAadhaar = (updates.aadhaarLast4 ?? '').replace(/\D/g, '').slice(-4);
      if ((updates.aadhaarLast4 ?? '').trim() && cleanAadhaar.length !== 4) {
        return { ok: false, error: 'Enter the last 4 digits of your Aadhaar number.' };
      }
      const cleanDob = (updates.dateOfBirth ?? '').trim();
      if (cleanDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
        return { ok: false, error: 'Enter a valid Date of Birth (YYYY-MM-DD).' };
      }

      const nowIso = new Date().toISOString();
      commitStore((prev) => ({
        ...prev,
        users: prev.users.map((u) => {
          if (u.id !== currentUser.id) return u;
          return {
            ...u,
            fullName: updates.fullName.trim(),
            phone: updates.phone.trim(),
            address: updates.address.trim(),
            city: updates.city.trim(),
            panNumber: updates.panNumber !== undefined ? cleanPan : u.panNumber,
            aadhaarLast4: updates.aadhaarLast4 !== undefined ? cleanAadhaar : u.aadhaarLast4,
            dateOfBirth: updates.dateOfBirth !== undefined ? cleanDob : u.dateOfBirth,
            occupation: updates.occupation !== undefined ? updates.occupation.trim() : u.occupation,
            nomineeName: updates.nomineeName !== undefined ? updates.nomineeName.trim() : u.nomineeName,
            nomineeRelation:
              updates.nomineeRelation !== undefined ? updates.nomineeRelation.trim() : u.nomineeRelation,
            kycStatus: cleanPan && cleanAadhaar.length === 4 ? 'verified' : u.kycStatus,
          };
        }),
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'account_activity',
            title: 'Profile & KYC Details Updated',
            message: 'Your personal contact and KYC details on NexaBank have been updated.',
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: updates.fullName.trim(),
            actorRole: currentUser.role,
            action: 'PROFILE_UPDATED',
            target: currentUser.customerId,
            details: 'Updated personal contact and KYC profile details.',
            timestamp: nowIso,
            severity: 'info',
          },
          ...prev.auditLogs,
        ],
      }));

      if (auth.currentUser) {
        updateFirebaseAuthProfile(auth.currentUser, { displayName: updates.fullName.trim() }).catch(() => {
          // Non-fatal auth displayName sync
        });
      }

      pushToast({ type: 'success', title: 'Profile & KYC details saved' });
      return { ok: true };
    },
    [commitStore, currentUser, pushToast]
  );

  const updateSecuritySettings = useCallback(
    async (updates: {
      twoFactorEnabled?: boolean;
      loginAlertsEnabled?: boolean;
      emailNotificationsEnabled?: boolean;
      accountIdForLimit?: string;
      newDailyLimit?: number;
    }): Promise<ActionResult> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      if (
        updates.newDailyLimit !== undefined &&
        (updates.newDailyLimit < 10000 || updates.newDailyLimit > 1000000)
      ) {
        return { ok: false, error: 'Daily transfer limit must be between ₹10,000 and ₹10,00,000.' };
      }

      const nowIso = new Date().toISOString();
      const msg = updates.newDailyLimit
        ? `Your daily transfer limit was updated to ${formatINR(updates.newDailyLimit)}.`
        : 'Your account security and alert preferences were updated.';

      commitStore((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                twoFactorEnabled: updates.twoFactorEnabled ?? u.twoFactorEnabled,
                loginAlertsEnabled: updates.loginAlertsEnabled ?? u.loginAlertsEnabled,
                emailNotificationsEnabled:
                  updates.emailNotificationsEnabled ?? u.emailNotificationsEnabled,
              }
            : u
        ),
        accounts:
          updates.accountIdForLimit && updates.newDailyLimit !== undefined
            ? prev.accounts.map((a) =>
                a.id === updates.accountIdForLimit
                  ? { ...a, dailyTransferLimit: updates.newDailyLimit! }
                  : a
              )
            : prev.accounts,
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'security',
            title: 'Security Preferences Updated',
            message: msg,
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: currentUser.role,
            action: 'SECURITY_UPDATED',
            target: currentUser.customerId,
            details: msg,
            timestamp: nowIso,
            severity: 'warning',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({ type: 'success', sound: 'security', title: 'Security settings saved' });
      return { ok: true };
    },
    [commitStore, currentUser, pushToast]
  );

  const submitSupportTicket = useCallback(
    async (subject: string, category: string, message: string): Promise<ActionResult<SupportTicket>> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      if (!subject.trim() || !message.trim()) {
        return { ok: false, error: 'Please provide both a subject and a detailed description.' };
      }

      const ticketId = `TKT-${Math.floor(4200 + Math.random() * 5700)}`;
      const nowIso = new Date().toISOString();
      const ticket: SupportTicket = {
        id: ticketId,
        userId: currentUser.id,
        userName: currentUser.fullName,
        subject: subject.trim(),
        category,
        message: message.trim(),
        status: 'open',
        createdAt: nowIso,
      };

      commitStore((prev) => ({
        ...prev,
        supportTickets: [ticket, ...prev.supportTickets],
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'account_activity',
            title: `Support Case ${ticketId} Registered`,
            message: `Your inquiry "${subject.trim()}" has been received by NexaBank Operations.`,
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      pushToast({
        type: 'success',
        sound: 'support',
        title: 'Support ticket submitted',
        description: `Case ${ticket.id} opened.`,
      });
      return { ok: true, data: ticket };
    },
    [commitStore, currentUser, pushToast]
  );

  // --- ADMIN OPERATIONS ---
  const adminToggleUserStatus = useCallback(
    async (userId: string): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const target = storeRef.current.users.find((u) => u.id === userId && u.role === 'customer');
      if (!target) return { ok: false, error: 'Customer not found.' };

      const nextStatus = target.status === 'active' ? 'suspended' : 'active';
      const nowIso = new Date().toISOString();

      commitStore((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === target.id ? { ...u, status: nextStatus } : u)),
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: nextStatus === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_ACTIVATED',
            target: target.customerId,
            details: `${target.fullName} status changed to ${nextStatus}.`,
            timestamp: nowIso,
            severity: nextStatus === 'suspended' ? 'critical' : 'info',
          },
          ...prev.auditLogs,
        ],
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: target.id,
            senderUserId: currentUser.id,
            category: 'security',
            title: nextStatus === 'suspended' ? 'Profile Access Suspended' : 'Profile Access Restored',
            message:
              nextStatus === 'suspended'
                ? 'Your NexaBank profile has been suspended by Bank Administration.'
                : 'Your NexaBank profile has been reinstated and is active.',
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      pushToast({
        type: nextStatus === 'suspended' ? 'warning' : 'success',
        sound: nextStatus === 'suspended' ? 'warning' : 'security',
        title: `Customer ${nextStatus}`,
        description: `${target.fullName} is now ${nextStatus}.`,
      });
      return { ok: true };
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminCreateCustomer = useCallback(
    async (input: {
      fullName: string;
      email: string;
      phone: string;
      address?: string;
      city: string;
      panNumber?: string;
      aadhaarLast4?: string;
      dateOfBirth?: string;
      occupation?: string;
      nomineeName?: string;
      nomineeRelation?: string;
      accountTier?: 'Classic' | 'Preferred' | 'Imperia';
      accountType: AccountType;
      openingBalance: number;
    }): Promise<ActionResult<User>> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'Provide a valid full name and email address.' };
      }
      if (storeRef.current.users.some((u) => u.email.toLowerCase() === email)) {
        return { ok: false, error: 'Email already registered.' };
      }

      const cleanPan = (input.panNumber ?? '').trim().toUpperCase();
      if (cleanPan && !validatePAN(cleanPan)) {
        return { ok: false, error: 'Enter a valid 10-character PAN (e.g., ABCPD4829F).' };
      }
      const cleanAadhaar = (input.aadhaarLast4 ?? '').replace(/\D/g, '').slice(-4);
      if ((input.aadhaarLast4 ?? '').trim() && cleanAadhaar.length !== 4) {
        return { ok: false, error: 'Enter the last 4 digits of Aadhaar.' };
      }

      const userId = `usr_${Date.now()}`;
      const accountId = `acc_${Date.now()}`;
      const accountNumber = generateAccountNumber(storeRef.current.accounts.map((a) => a.accountNumber));
      const balance = Math.max(0, Math.round(input.openingBalance * 100) / 100);
      const customerId = `CIF-${Math.floor(8860000 + Math.random() * 90000)}`;
      const txId = generateTransactionId();
      const nowIso = new Date().toISOString();

      const createdUser: User = {
        id: userId,
        fullName: input.fullName.trim(),
        email,
        phone: input.phone.trim() || '+91 98114 55210',
        address: input.address?.trim() || '14 MG Road, Indiranagar',
        city: input.city.trim() || 'Mumbai, Maharashtra',
        role: 'customer',
        status: 'active',
        createdAt: nowIso,
        lastLoginAt: nowIso,
        twoFactorEnabled: true,
        loginAlertsEnabled: true,
        emailNotificationsEnabled: true,
        customerId,
        panNumber: cleanPan,
        aadhaarLast4: cleanAadhaar,
        dateOfBirth: (input.dateOfBirth ?? '').trim(),
        occupation: input.occupation?.trim() || 'Salaried Professional',
        nomineeName: input.nomineeName?.trim() || '',
        nomineeRelation: input.nomineeRelation?.trim() || 'Spouse',
        kycStatus: cleanPan && cleanAadhaar.length === 4 ? 'verified' : 'pending',
        accountTier: input.accountTier ?? 'Preferred',
      };

      const createdAccount: BankAccount = {
        id: accountId,
        userId,
        accountNumber,
        ifscCode: 'NEXA0001042',
        branchName: 'Bandra Kurla Complex (BKC) Branch, Mumbai',
        accountType: input.accountType,
        balance,
        dailyTransferLimit: systemSettings?.defaultDailyLimit ?? 250000,
        status: 'active',
        openedAt: nowIso,
      };

      commitStore((prev) => ({
        ...prev,
        users: [createdUser, ...prev.users],
        accounts: [createdAccount, ...prev.accounts],
        transactions:
          balance > 0
            ? [
                {
                  id: txId,
                  accountId,
                  userId,
                  senderUserId: currentUser.id,
                  timestamp: nowIso,
                  description: 'Admin Opening Deposit Credit',
                  counterpartyName: 'NexaBank India Operations',
                  counterpartyAccount: '409200000001',
                  counterpartyIfsc: 'NEXA0001042',
                  rail: 'DEPOSIT',
                  category: 'Cash Deposit',
                  type: 'credit',
                  amount: balance,
                  balanceAfter: balance,
                  status: 'completed',
                  remarks: `Onboarded by ${currentUser.fullName}`,
                  flagged: false,
                },
                ...prev.transactions,
              ]
            : prev.transactions,
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: 'ADMIN_CREATE_CUSTOMER',
            target: accountNumber,
            details: `Created customer ${createdUser.fullName} with opening balance ${formatINR(balance)}.`,
            timestamp: nowIso,
            severity: 'info',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Customer onboarded',
        description: `${createdUser.fullName} (${accountNumber}) created.`,
      });
      return { ok: true, data: createdUser };
    },
    [commitStore, currentUser, isAdminUser, pushToast, systemSettings?.defaultDailyLimit]
  );

  const adminToggleAccountFreeze = useCallback(
    async (accountId: string): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const account = storeRef.current.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };

      const nextStatus = account.status === 'active' ? 'frozen' : 'active';
      const nowIso = new Date().toISOString();

      commitStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, status: nextStatus } : a)),
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: account.userId,
            senderUserId: currentUser.id,
            category: 'security',
            title: nextStatus === 'frozen' ? 'Account Temporarily Frozen' : 'Account Freeze Lifted',
            message:
              nextStatus === 'frozen'
                ? `Outgoing transfers and withdrawals on account ${maskAccountNumber(account.accountNumber)} have been paused by Bank Administration.`
                : `Full transaction privileges have been restored on account ${maskAccountNumber(account.accountNumber)}.`,
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: nextStatus === 'frozen' ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN',
            target: account.accountNumber,
            details: `Account ${maskAccountNumber(account.accountNumber)} changed to ${nextStatus}.`,
            timestamp: nowIso,
            severity: nextStatus === 'frozen' ? 'critical' : 'info',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({
        type: nextStatus === 'frozen' ? 'warning' : 'success',
        sound: nextStatus === 'frozen' ? 'warning' : 'security',
        title: nextStatus === 'frozen' ? 'Account frozen' : 'Account unfrozen',
        description: `${maskAccountNumber(account.accountNumber)} is now ${nextStatus}.`,
      });
      return { ok: true };
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminUpdateAccountLimit = useCallback(
    async (accountId: string, newLimit: number): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const account = storeRef.current.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };
      if (!Number.isFinite(newLimit) || newLimit < 10000 || newLimit > 2500000) {
        return { ok: false, error: 'Limit must be between ₹10,000 and ₹25,00,000.' };
      }

      const nowIso = new Date().toISOString();
      commitStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === account.id ? { ...a, dailyTransferLimit: newLimit } : a
        ),
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: account.userId,
            senderUserId: currentUser.id,
            category: 'account_activity',
            title: 'Daily Transfer Limit Updated',
            message: `Bank Administration updated the daily transfer limit for ${maskAccountNumber(account.accountNumber)} to ${formatINR(newLimit)}.`,
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: 'LIMIT_ADJUSTED',
            target: account.accountNumber,
            details: `Set daily limit to ${formatINR(newLimit)}.`,
            timestamp: nowIso,
            severity: 'info',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Daily limit updated',
        description: formatINR(newLimit),
      });
      return { ok: true };
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminPostAdjustment = useCallback(
    async (
      accountId: string,
      type: 'credit' | 'debit',
      amount: number,
      remarks: string
    ): Promise<ActionResult<Transaction>> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Enter a valid amount.' };

      const account = storeRef.current.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };

      const rounded = Math.round(amount * 100) / 100;
      if (type === 'debit' && rounded > account.balance) {
        return { ok: false, error: 'Debit adjustment cannot exceed current account balance.' };
      }

      const nextBalance =
        Math.round((type === 'credit' ? account.balance + rounded : account.balance - rounded) * 100) / 100;
      const cleanRemarks = remarks.trim() || `Manual adjustment by ${currentUser.fullName}`;
      const txId = generateTransactionId();
      const nowIso = new Date().toISOString();

      const createdTx: Transaction = {
        id: txId,
        accountId: account.id,
        userId: account.userId,
        senderUserId: currentUser.id,
        timestamp: nowIso,
        description: `Operations ${type === 'credit' ? 'Credit' : 'Debit'} Adjustment`,
        counterpartyName: 'NexaBank Operations Desk',
        counterpartyAccount: '409200000001',
        counterpartyIfsc: 'NEXA0001042',
        rail: 'INTERNAL',
        category: 'Bank Adjustment',
        type,
        amount: rounded,
        balanceAfter: nextBalance,
        status: 'completed',
        remarks: cleanRemarks,
        flagged: false,
      };

      commitStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, balance: nextBalance } : a)),
        transactions: [createdTx, ...prev.transactions],
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: account.userId,
            senderUserId: currentUser.id,
            category: type === 'credit' ? 'money_received' : 'account_activity',
            title: `Account ${type === 'credit' ? 'Credit' : 'Debit'} Adjustment`,
            message: `${formatINR(rounded)} ${type === 'credit' ? 'credited to' : 'debited from'} ${maskAccountNumber(account.accountNumber)} (${cleanRemarks}).`,
            timestamp: nowIso,
            read: false,
            relatedTransactionId: txId,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: type === 'credit' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
            target: account.accountNumber,
            details: `Posted ${type} adjustment of ${formatINR(rounded)} (${cleanRemarks}).`,
            timestamp: nowIso,
            severity: 'warning',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({
        type: 'success',
        sound: type === 'credit' ? 'deposit' : 'withdraw',
        title: 'Ledger adjustment posted',
        description: `${type === 'credit' ? '+' : '-'}${formatINR(rounded)} on ${maskAccountNumber(account.accountNumber)}.`,
      });
      return { ok: true, data: createdTx };
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminToggleFlagTransaction = useCallback(
    async (txId: string) => {
      if (!currentUser || !isAdminUser) return;
      const target = storeRef.current.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextFlag = !target.flagged;
      const nowIso = new Date().toISOString();

      commitStore((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === txId ? { ...t, flagged: nextFlag } : t)),
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: nextFlag ? 'TX_FLAGGED' : 'TX_CLEARED',
            target: txId,
            details: nextFlag
              ? `Flagged transaction ${txId} (${formatINR(target.amount)}) for compliance review.`
              : `Cleared compliance review flag on transaction ${txId}.`,
            timestamp: nowIso,
            severity: nextFlag ? 'warning' : 'info',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({
        type: nextFlag ? 'warning' : 'success',
        sound: nextFlag ? 'warning' : 'security',
        title: nextFlag ? 'Transaction flagged for review' : 'Review flag cleared',
        description: txId,
      });
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminSendNotification = useCallback(
    async (input: {
      targetUserId: string | 'ALL';
      category: NotificationCategory;
      title: string;
      message: string;
    }): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      if (!input.title.trim() || !input.message.trim()) {
        return { ok: false, error: 'Title and message are required.' };
      }

      const recipients =
        input.targetUserId === 'ALL'
          ? storeRef.current.users.filter((u) => u.role === 'customer' || u.id === currentUser.id)
          : storeRef.current.users.filter((u) => u.id === input.targetUserId);

      if (recipients.length === 0) return { ok: false, error: 'No matching recipients found.' };

      const nowIso = new Date().toISOString();
      const newNotifs: BankNotification[] = recipients.map((user, idx) => ({
        id: `ntf_${Date.now()}_${idx}`,
        userId: user.id,
        senderUserId: currentUser.id,
        category: input.category,
        title: input.title.trim(),
        message: input.message.trim(),
        timestamp: nowIso,
        read: false,
      }));

      commitStore((prev) => ({
        ...prev,
        notifications: [...newNotifs, ...prev.notifications],
        auditLogs: [
          {
            id: `aud_${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: 'NOTIFICATION_DISPATCHED',
            target: input.targetUserId === 'ALL' ? `All Users (${recipients.length})` : recipients[0].fullName,
            details: `Sent "${input.title.trim()}" notification.`,
            timestamp: nowIso,
            severity: 'info',
          },
          ...prev.auditLogs,
        ],
      }));

      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Notification dispatched',
        description: `Delivered to ${recipients.length} recipient${recipients.length > 1 ? 's' : ''}.`,
      });
      return { ok: true };
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminUpdateTicketStatus = useCallback(
    async (ticketId: string, status: SupportTicket['status']) => {
      if (!currentUser || !isAdminUser) return;
      const ticket = storeRef.current.supportTickets.find((t) => t.id === ticketId);
      if (!ticket) return;
      const nowIso = new Date().toISOString();

      commitStore((prev) => ({
        ...prev,
        supportTickets: prev.supportTickets.map((t) => (t.id === ticketId ? { ...t, status } : t)),
        notifications: [
          {
            id: `ntf_${Date.now()}`,
            userId: ticket.userId,
            senderUserId: currentUser.id,
            category: 'account_activity',
            title: `Support Case ${ticket.id} Updated`,
            message: `Your support request "${ticket.subject}" is now marked as ${status.replace('_', ' ')}.`,
            timestamp: nowIso,
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      pushToast({
        type: 'success',
        sound: 'support',
        title: `Ticket ${ticketId} marked ${status.replace('_', ' ')}`,
      });
    },
    [commitStore, currentUser, isAdminUser, pushToast]
  );

  const adminUpdateSystemSettings = useCallback(
    async (updates: {
      defaultDailyLimit: number;
      maxSingleTransfer: number;
      maintenanceBanner: string;
      allowNewRegistrations: boolean;
    }): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const next: SystemSetting = {
        id: 'global',
        defaultDailyLimit: updates.defaultDailyLimit,
        maxSingleTransfer: updates.maxSingleTransfer,
        maintenanceBanner: updates.maintenanceBanner.trim(),
        allowNewRegistrations: updates.allowNewRegistrations,
        updatedBy: currentUser.fullName,
        updatedAt: new Date().toISOString(),
      };
      setSystemSettings(next);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
      }
      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Admin settings saved',
        description: 'System preferences updated.',
      });
      return { ok: true };
    },
    [currentUser, isAdminUser, pushToast]
  );

  const value = useMemo<BankingContextValue>(
    () => ({
      store,
      loading,
      authReady,
      firebaseUser,
      workspaceError,
      currentUser,
      isAdminUser,
      workspaceMode,
      setWorkspaceMode,
      systemSettings,
      userAccounts,
      userTransactions,
      userBeneficiaries,
      userNotifications,
      unreadNotificationCount,
      selectedReceiptTx,
      setSelectedReceiptTx,
      toasts,
      pushToast,
      dismissToast,
      soundEnabled,
      setSoundEnabled,
      loginWithEmail,
      signupWithEmail,
      loginWithGoogle,
      sendPasswordReset,
      logout,
      lookupInternalAccount,
      executeTransfer,
      simulateDeposit,
      simulateWithdrawal,
      addBeneficiary,
      updateBeneficiary,
      removeBeneficiary,
      toggleBeneficiaryFavorite,
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      updateProfile,
      updateSecuritySettings,
      submitSupportTicket,
      adminToggleUserStatus,
      adminCreateCustomer,
      adminToggleAccountFreeze,
      adminUpdateAccountLimit,
      adminPostAdjustment,
      adminToggleFlagTransaction,
      adminSendNotification,
      adminUpdateTicketStatus,
      adminUpdateSystemSettings,
    }),
    [
      store,
      loading,
      authReady,
      firebaseUser,
      workspaceError,
      currentUser,
      isAdminUser,
      workspaceMode,
      systemSettings,
      userAccounts,
      userTransactions,
      userBeneficiaries,
      userNotifications,
      unreadNotificationCount,
      selectedReceiptTx,
      toasts,
      pushToast,
      dismissToast,
      soundEnabled,
      setSoundEnabled,
      loginWithEmail,
      signupWithEmail,
      loginWithGoogle,
      sendPasswordReset,
      logout,
      lookupInternalAccount,
      executeTransfer,
      simulateDeposit,
      simulateWithdrawal,
      addBeneficiary,
      updateBeneficiary,
      removeBeneficiary,
      toggleBeneficiaryFavorite,
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      updateProfile,
      updateSecuritySettings,
      submitSupportTicket,
      adminToggleUserStatus,
      adminCreateCustomer,
      adminToggleAccountFreeze,
      adminUpdateAccountLimit,
      adminPostAdjustment,
      adminToggleFlagTransaction,
      adminSendNotification,
      adminUpdateTicketStatus,
      adminUpdateSystemSettings,
    ]
  );

  return <BankingContext.Provider value={value}>{children}</BankingContext.Provider>;
};

export function useBanking(): BankingContextValue {
  const ctx = useContext(BankingContext);
  if (!ctx) throw new Error('useBanking must be used within a BankingProvider');
  return ctx;
}
