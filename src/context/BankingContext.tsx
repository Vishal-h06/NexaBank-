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
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, testFirestoreConnection } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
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

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value) return value;
  return new Date().toISOString();
}

function mapUserDoc(id: string, data: Record<string, unknown>): User {
  return {
    id,
    fullName: String(data.fullName ?? 'NexaBank User'),
    email: String(data.email ?? ''),
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    city: String(data.city ?? ''),
    role: data.role === 'admin' ? 'admin' : 'customer',
    status: data.status === 'suspended' ? 'suspended' : 'active',
    createdAt: toIso(data.createdAt),
    lastLoginAt: toIso(data.lastLoginAt),
    twoFactorEnabled: Boolean(data.twoFactorEnabled ?? true),
    loginAlertsEnabled: Boolean(data.loginAlertsEnabled ?? true),
    emailNotificationsEnabled: Boolean(data.emailNotificationsEnabled ?? true),
    customerId: String(data.customerId ?? `CIF-${id.slice(0, 7).toUpperCase()}`),
    panNumber: typeof data.panNumber === 'string' ? data.panNumber : undefined,
    aadhaarLast4: typeof data.aadhaarLast4 === 'string' ? data.aadhaarLast4 : undefined,
    dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : undefined,
    occupation: typeof data.occupation === 'string' ? data.occupation : undefined,
    nomineeName: typeof data.nomineeName === 'string' ? data.nomineeName : undefined,
    nomineeRelation: typeof data.nomineeRelation === 'string' ? data.nomineeRelation : undefined,
    kycStatus: data.kycStatus === 'pending' ? 'pending' : data.kycStatus === 'verified' ? 'verified' : undefined,
    accountTier:
      data.accountTier === 'Classic' || data.accountTier === 'Preferred' || data.accountTier === 'Imperia'
        ? data.accountTier
        : undefined,
  };
}

function mapAccountDoc(id: string, data: Record<string, unknown>): BankAccount {
  return {
    id,
    userId: String(data.userId ?? ''),
    accountNumber: String(data.accountNumber ?? ''),
    ifscCode: String(data.ifscCode ?? 'NEXA0001042'),
    branchName: String(data.branchName ?? 'NexaBank Digital Central Branch'),
    accountType: (data.accountType as AccountType) || 'Savings Advantage',
    balance: Number(data.balance ?? 0),
    dailyTransferLimit: Number(data.dailyTransferLimit ?? 200000),
    status: data.status === 'frozen' ? 'frozen' : 'active',
    openedAt: toIso(data.openedAt),
  };
}

function mapTransactionDoc(id: string, data: Record<string, unknown>): Transaction {
  return {
    id,
    accountId: String(data.accountId ?? ''),
    userId: String(data.userId ?? ''),
    senderUserId: typeof data.senderUserId === 'string' ? data.senderUserId : undefined,
    timestamp: toIso(
      data.occurredAt ??
        (id === 'TXN_OPENING_PRIMARY' ? '2026-07-01T03:45:00.000Z' : undefined) ??
        data.createdAt ??
        data.timestamp
    ),
    description: String(data.description ?? ''),
    counterpartyName: String(data.counterpartyName ?? ''),
    counterpartyAccount: String(data.counterpartyAccount ?? ''),
    counterpartyIfsc: String(data.counterpartyIfsc ?? 'NEXA0001042'),
    rail: (data.rail as TransferRail) || 'IMPS',
    category: (data.category as TransactionCategory) || 'General',
    type: data.type === 'credit' ? 'credit' : 'debit',
    amount: Number(data.amount ?? 0),
    balanceAfter: Number(data.balanceAfter ?? 0),
    status: (data.status as Transaction['status']) || 'completed',
    remarks: String(data.remarks ?? ''),
    flagged: Boolean(data.flagged ?? false),
  };
}

function mapBeneficiaryDoc(id: string, data: Record<string, unknown>): Beneficiary {
  return {
    id,
    userId: String(data.userId ?? ''),
    name: String(data.name ?? ''),
    nickname: String(data.nickname ?? ''),
    accountNumber: String(data.accountNumber ?? ''),
    ifscCode: String(data.ifscCode ?? ''),
    bankName: String(data.bankName ?? ''),
    isFavorite: Boolean(data.isFavorite ?? false),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    addedAt: toIso(data.addedAt),
  };
}

function mapNotificationDoc(id: string, data: Record<string, unknown>): BankNotification {
  return {
    id,
    userId: String(data.userId ?? ''),
    senderUserId: typeof data.senderUserId === 'string' ? data.senderUserId : undefined,
    category: (data.category as NotificationCategory) || 'system',
    title: String(data.title ?? ''),
    message: String(data.message ?? ''),
    timestamp: toIso(data.createdAt ?? data.timestamp),
    read: Boolean(data.read ?? false),
    relatedTransactionId:
      typeof data.relatedTransactionId === 'string' && data.relatedTransactionId
        ? data.relatedTransactionId
        : undefined,
  };
}

function mapAuditLogDoc(id: string, data: Record<string, unknown>): AuditLog {
  return {
    id,
    actorId: String(data.actorId ?? ''),
    actorName: String(data.actorName ?? ''),
    actorRole: data.actorRole === 'admin' ? 'admin' : 'customer',
    action: String(data.action ?? ''),
    target: String(data.target ?? ''),
    details: String(data.details ?? ''),
    timestamp: toIso(data.createdAt ?? data.timestamp),
    severity: (data.severity as AuditLog['severity']) || 'info',
  };
}

function mapSupportTicketDoc(id: string, data: Record<string, unknown>): SupportTicket {
  return {
    id,
    userId: String(data.userId ?? ''),
    userName: String(data.userName ?? ''),
    subject: String(data.subject ?? ''),
    category: String(data.category ?? ''),
    message: String(data.message ?? ''),
    status: (data.status as SupportTicket['status']) || 'open',
    createdAt: toIso(data.createdAt),
  };
}

function mapSystemSettingDoc(id: string, data: Record<string, unknown>): SystemSetting {
  return {
    id,
    defaultDailyLimit: Number(data.defaultDailyLimit ?? 200000),
    maxSingleTransfer: Number(data.maxSingleTransfer ?? 1000000),
    maintenanceBanner: String(data.maintenanceBanner ?? ''),
    allowNewRegistrations: Boolean(data.allowNewRegistrations ?? true),
    updatedBy: String(data.updatedBy ?? 'System'),
    updatedAt: toIso(data.updatedAt),
  };
}

/**
 * Computes running `balanceAfter` for peer-credit rows (stored with sentinel `-1`
 * so senders never need read access to recipients' private balances).
 */
function resolveTransactionBalances(accounts: BankAccount[], transactions: Transaction[]): Transaction[] {
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const byAccount = new Map<string, Transaction[]>();

  for (const tx of transactions) {
    const arr = byAccount.get(tx.accountId);
    if (arr) arr.push(tx);
    else byAccount.set(tx.accountId, [tx]);
  }

  const resolvedMap = new Map<string, number>();

  for (const [accId, list] of byAccount.entries()) {
    const acc = accountMap.get(accId);
    if (!acc) continue;
    const desc = [...list].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    let running = acc.balance;
    for (const tx of desc) {
      if (tx.balanceAfter >= 0) {
        resolvedMap.set(tx.id, tx.balanceAfter);
        running = tx.balanceAfter;
      } else {
        resolvedMap.set(tx.id, Math.round(running * 100) / 100);
      }
      if (tx.status === 'completed') {
        running = tx.type === 'credit' ? running - tx.amount : running + tx.amount;
      }
    }
  }

  return transactions.map((tx) => {
    const resolved = resolvedMap.get(tx.id);
    return resolved !== undefined && resolved !== tx.balanceAfter
      ? { ...tx, balanceAfter: resolved }
      : tx;
  });
}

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

function formatPermissionOrGenericError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (err.message.includes('Missing or insufficient permissions')) {
      return 'Authorization check rejected this operation. Please verify your session and account permissions.';
    }
    return err.message;
  }
  return fallback;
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
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method). Enable Email/Password or use Continue with Google.';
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

export const BankingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<'admin' | 'customer'>('customer');
  const [systemSettings, setSystemSettings] = useState<SystemSetting | null>(null);

  const [users, setUsers] = useState<User[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [rawTransactions, setRawTransactions] = useState<Transaction[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [notifications, setNotifications] = useState<BankNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);

  const [selectedReceiptTx, setSelectedReceiptTx] = useState<Transaction | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(isNotificationSoundEnabled);

  const inFlightOpsRef = useRef<Set<string>>(new Set());
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifSyncDoneRef = useRef<boolean>(false);
  const pendingSignupMetaRef = useRef<{ fullName?: string; phone?: string } | null>(null);
  const provisioningPromisesRef = useRef<Map<string, Promise<User>>>(new Map());

  useEffect(() => {
    void testFirestoreConnection();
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

  const isAdminUser = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      (currentUser?.role === 'admin' || firebaseUser.email?.toLowerCase() === 'surajamrocksat@gmail.com')
  );

  const ensureIndianCustomerDirectory = useCallback(async (primaryUserId: string) => {
    try {
      const sentinelSnap = await getDoc(doc(db, 'users', 'usr_priya_nair'));
      if (sentinelSnap.exists()) return;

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

      const batch = writeBatch(db);
      for (const c of seedCustomers) {
        batch.set(doc(db, 'users', c.userId), {
          id: c.userId,
          fullName: c.fullName,
          email: c.email,
          phone: c.phone,
          address: c.address,
          city: c.city,
          role: 'customer',
          status: 'active',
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });

        batch.set(doc(db, 'accounts', c.accountId), {
          id: c.accountId,
          userId: c.userId,
          accountNumber: c.accountNumber,
          ifscCode: 'NEXA0001042',
          branchName: c.branchName,
          accountType: c.accountType,
          balance: c.balance,
          dailyTransferLimit: 250000,
          status: 'active',
          openedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'accountDirectory', c.accountNumber), {
          accountNumber: c.accountNumber,
          accountId: c.accountId,
          userId: c.userId,
          ownerName: c.fullName,
          ifscCode: 'NEXA0001042',
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'beneficiaries', 'ben_priya_nair'), {
        id: 'ben_priya_nair',
        userId: primaryUserId,
        name: 'Priya Nair',
        nickname: 'Priya (Bengaluru)',
        accountNumber: '409238194502',
        ifscCode: 'NEXA0001042',
        bankName: 'NexaBank India Ltd.',
        isFavorite: true,
        addedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    } catch {
      // Non-fatal: directory seeding is best-effort on startup
    }
  }, []);

  const ensureGenuineTransactionHistory = useCallback(async (primaryUser: User) => {
    try {
      const txSentinel = await getDoc(doc(db, 'transactions', 'NXB20261214901245'));
      if (txSentinel.exists()) return;

      const primaryAccQuery = await getDocs(
        query(collection(db, 'accounts'), where('userId', '==', primaryUser.id), limit(1))
      );
      const primaryAccDoc = primaryAccQuery.docs[0];
      if (!primaryAccDoc) return;

      const primaryAccData = primaryAccDoc.data() as Record<string, unknown>;
      const primaryAccId = primaryAccDoc.id;
      const currentPrimaryBalance = Number(primaryAccData.balance ?? 0);
      const isUntouchedDefault = Math.abs(currentPrimaryBalance - 25000) < 0.01;

      const primaryLedger = isUntouchedDefault
        ? [
            {
              id: 'NXB20260728410912',
              occurredAt: '2026-07-28T10:15:00+05:30',
              description: 'July 2026 Salary Credit — TCS Mumbai',
              counterpartyName: 'Tata Consultancy Services Payroll',
              counterpartyAccount: '50200018492011',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'NEFT',
              category: 'Salary & Income',
              type: 'credit',
              amount: 165000,
              balanceAfter: 190000,
              remarks: 'NEFT/TCSL/SAL0726/AARAV DESHMUKH',
              flagged: false,
            },
            {
              id: 'NXB20260805772301',
              occurredAt: '2026-08-05T11:30:00+05:30',
              description: 'Flat 1402 Prabhadevi Monthly Rent',
              counterpartyName: 'Rajeshwari Holdings',
              counterpartyAccount: '50100394812044',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'IMPS',
              category: 'Rent & Housing',
              type: 'debit',
              amount: 42000,
              balanceAfter: 148000,
              remarks: 'August 2026 House Rent — Sea Breeze Towers',
              flagged: false,
            },
            {
              id: 'NXB20260910339184',
              occurredAt: '2026-09-10T09:45:00+05:30',
              description: 'Zerodha Mutual Fund SIP Auto-Debit',
              counterpartyName: 'Zerodha Broking Ltd',
              counterpartyAccount: '50200091847201',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'NEFT',
              category: 'Investments & SIP',
              type: 'debit',
              amount: 35000,
              balanceAfter: 113000,
              remarks: 'Nifty 50 Index & Flexi Cap Systematic Plan',
              flagged: false,
            },
            {
              id: 'NXB20261015662019',
              occurredAt: '2026-10-15T14:20:00+05:30',
              description: 'Adani Electricity & Airtel Fiber Bill',
              counterpartyName: 'Adani Electricity Mumbai Ltd',
              counterpartyAccount: '002405019283',
              counterpartyIfsc: 'ICIC0000024',
              rail: 'IMPS',
              category: 'Utilities & Bills',
              type: 'debit',
              amount: 6350,
              balanceAfter: 106650,
              remarks: 'BBPS Consumer 102948571 + Broadband',
              flagged: false,
            },
            {
              id: 'NXB20261102884210',
              occurredAt: '2026-11-02T10:05:00+05:30',
              description: 'November Salary & Diwali Bonus Credit',
              counterpartyName: 'Tata Consultancy Services Payroll',
              counterpartyAccount: '50200018492011',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'NEFT',
              category: 'Salary & Income',
              type: 'credit',
              amount: 165000,
              balanceAfter: 271650,
              remarks: 'NEFT/TCSL/SAL1126/FESTIVE BONUS',
              flagged: false,
            },
            {
              id: 'NXB20261118449021',
              occurredAt: '2026-11-18T17:40:00+05:30',
              description: 'HDFC Millennia Credit Card Bill XX4821',
              counterpartyName: 'HDFC Bank Credit Cards',
              counterpartyAccount: '409200004821',
              counterpartyIfsc: 'HDFC0000001',
              rail: 'NEFT',
              category: 'Dining & Retail',
              type: 'debit',
              amount: 40000,
              balanceAfter: 231650,
              remarks: 'November Statement Auto-Settlement',
              flagged: false,
            },
            {
              id: 'NXB20261204551290',
              occurredAt: '2026-12-04T12:10:00+05:30',
              description: 'Flat 1402 Prabhadevi Monthly Rent',
              counterpartyName: 'Rajeshwari Holdings',
              counterpartyAccount: '50100394812044',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'IMPS',
              category: 'Rent & Housing',
              type: 'debit',
              amount: 42000,
              balanceAfter: 189650,
              remarks: 'December 2026 House Rent — Sea Breeze Towers',
              flagged: false,
            },
            {
              id: 'NXB20261214901245',
              occurredAt: '2026-12-14T18:55:00+05:30',
              description: 'ATM Cash Withdrawal — Nariman Point',
              counterpartyName: 'Nariman Point ATM #042',
              counterpartyAccount: '409200000042',
              counterpartyIfsc: 'NEXA0001042',
              rail: 'WITHDRAWAL',
              category: 'Cash Withdrawal',
              type: 'debit',
              amount: 5000,
              balanceAfter: 184650,
              remarks: 'Self Cash Withdrawal — Nariman Point Lobby ATM',
              flagged: false,
            },
          ]
        : [
            {
              id: 'NXB20260728410912',
              occurredAt: '2026-07-28T10:15:00+05:30',
              description: 'July 2026 Salary Credit — TCS Mumbai',
              counterpartyName: 'Tata Consultancy Services Payroll',
              counterpartyAccount: '50200018492011',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'NEFT',
              category: 'Salary & Income',
              type: 'credit',
              amount: 82000,
              balanceAfter: -1,
              remarks: 'NEFT/TCSL/SAL0726/AARAV DESHMUKH',
              flagged: false,
            },
            {
              id: 'NXB20260805772301',
              occurredAt: '2026-08-05T11:30:00+05:30',
              description: 'Flat 1402 Prabhadevi Monthly Rent',
              counterpartyName: 'Rajeshwari Holdings',
              counterpartyAccount: '50100394812044',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'IMPS',
              category: 'Rent & Housing',
              type: 'debit',
              amount: 42000,
              balanceAfter: -1,
              remarks: 'August 2026 House Rent — Sea Breeze Towers',
              flagged: false,
            },
            {
              id: 'NXB20260910339184',
              occurredAt: '2026-09-10T09:45:00+05:30',
              description: 'Zerodha Mutual Fund SIP Auto-Debit',
              counterpartyName: 'Zerodha Broking Ltd',
              counterpartyAccount: '50200091847201',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'NEFT',
              category: 'Investments & SIP',
              type: 'debit',
              amount: 34000,
              balanceAfter: -1,
              remarks: 'Nifty 50 Index & Flexi Cap Systematic Plan',
              flagged: false,
            },
            {
              id: 'NXB20261015662019',
              occurredAt: '2026-10-15T14:20:00+05:30',
              description: 'Adani Electricity & Airtel Fiber Bill',
              counterpartyName: 'Adani Electricity Mumbai Ltd',
              counterpartyAccount: '002405019283',
              counterpartyIfsc: 'ICIC0000024',
              rail: 'IMPS',
              category: 'Utilities & Bills',
              type: 'debit',
              amount: 6350,
              balanceAfter: -1,
              remarks: 'BBPS Consumer 102948571 + Broadband',
              flagged: false,
            },
            {
              id: 'NXB20261102884210',
              occurredAt: '2026-11-02T10:05:00+05:30',
              description: 'November Salary & Diwali Bonus Credit',
              counterpartyName: 'Tata Consultancy Services Payroll',
              counterpartyAccount: '50200018492011',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'NEFT',
              category: 'Salary & Income',
              type: 'credit',
              amount: 87000,
              balanceAfter: -1,
              remarks: 'NEFT/TCSL/SAL1126/FESTIVE BONUS',
              flagged: false,
            },
            {
              id: 'NXB20261118449021',
              occurredAt: '2026-11-18T17:40:00+05:30',
              description: 'HDFC Millennia Credit Card Bill XX4821',
              counterpartyName: 'HDFC Bank Credit Cards',
              counterpartyAccount: '409200004821',
              counterpartyIfsc: 'HDFC0000001',
              rail: 'NEFT',
              category: 'Dining & Retail',
              type: 'debit',
              amount: 40000,
              balanceAfter: -1,
              remarks: 'November Statement Auto-Settlement',
              flagged: false,
            },
            {
              id: 'NXB20261204551290',
              occurredAt: '2026-12-04T12:10:00+05:30',
              description: 'Flat 1402 Prabhadevi Monthly Rent',
              counterpartyName: 'Rajeshwari Holdings',
              counterpartyAccount: '50100394812044',
              counterpartyIfsc: 'HDFC0000240',
              rail: 'IMPS',
              category: 'Rent & Housing',
              type: 'debit',
              amount: 42000,
              balanceAfter: -1,
              remarks: 'December 2026 House Rent — Sea Breeze Towers',
              flagged: false,
            },
            {
              id: 'NXB20261214901245',
              occurredAt: '2026-12-14T18:55:00+05:30',
              description: 'ATM Cash Withdrawal — Nariman Point',
              counterpartyName: 'Nariman Point ATM #042',
              counterpartyAccount: '409200000042',
              counterpartyIfsc: 'NEXA0001042',
              rail: 'WITHDRAWAL',
              category: 'Cash Withdrawal',
              type: 'debit',
              amount: 5000,
              balanceAfter: -1,
              remarks: 'Self Cash Withdrawal — Nariman Point Lobby ATM',
              flagged: false,
            },
          ];

      const batch1 = writeBatch(db);
      if (isUntouchedDefault) {
        batch1.update(doc(db, 'accounts', primaryAccId), {
          balance: 184650,
          updatedAt: serverTimestamp(),
        });
      }

      for (const item of primaryLedger) {
        batch1.set(doc(db, 'transactions', item.id), {
          id: item.id,
          accountId: primaryAccId,
          userId: primaryUser.id,
          senderUserId: primaryUser.id,
          description: item.description,
          counterpartyName: item.counterpartyName,
          counterpartyAccount: item.counterpartyAccount,
          counterpartyIfsc: item.counterpartyIfsc,
          rail: item.rail,
          category: item.category,
          type: item.type,
          amount: item.amount,
          balanceAfter: item.balanceAfter,
          status: 'completed',
          remarks: item.remarks,
          flagged: item.flagged,
          occurredAt: Timestamp.fromDate(new Date(item.occurredAt)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const existingBenSnap = await getDocs(
        query(collection(db, 'beneficiaries'), where('userId', '==', primaryUser.id), limit(50))
      );
      const existingBenIds = new Set(existingBenSnap.docs.map((d) => d.id));

      if (!existingBenIds.has('ben_rajeshwari_rent')) {
        batch1.set(doc(db, 'beneficiaries', 'ben_rajeshwari_rent'), {
          id: 'ben_rajeshwari_rent',
          userId: primaryUser.id,
          name: 'Rajeshwari Holdings',
          nickname: 'Prabhadevi Landlord',
          accountNumber: '50100394812044',
          ifscCode: 'HDFC0000240',
          bankName: 'HDFC Bank Ltd.',
          isFavorite: true,
          addedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch1.commit();

      const batch2 = writeBatch(db);
      if (!existingBenIds.has('ben_meera_deshmukh')) {
        batch2.set(doc(db, 'beneficiaries', 'ben_meera_deshmukh'), {
          id: 'ben_meera_deshmukh',
          userId: primaryUser.id,
          name: 'Meera Deshmukh',
          nickname: 'Spouse — Home',
          accountNumber: '002401583910',
          ifscCode: 'ICIC0000024',
          bankName: 'ICICI Bank Ltd.',
          isFavorite: true,
          addedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!existingBenIds.has('ben_zerodha_sip')) {
        batch2.set(doc(db, 'beneficiaries', 'ben_zerodha_sip'), {
          id: 'ben_zerodha_sip',
          userId: primaryUser.id,
          name: 'Zerodha Broking Ltd',
          nickname: 'Mutual Fund SIP',
          accountNumber: '50200091847201',
          ifscCode: 'HDFC0000240',
          bankName: 'HDFC Bank Ltd.',
          isFavorite: false,
          addedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const retailTransactions = [
        {
          id: 'NXB20261201881001',
          accountId: 'acc_priya_nair',
          userId: 'usr_priya_nair',
          occurredAt: '2026-12-01T09:50:00+05:30',
          description: 'December Salary Credit — Infosys BPM',
          counterpartyName: 'Infosys BPM Payroll',
          counterpartyAccount: '002401998211',
          counterpartyIfsc: 'ICIC0000024',
          rail: 'NEFT',
          category: 'Salary & Income',
          type: 'credit',
          amount: 125000,
          remarks: 'NEFT/INFY/SAL1226/PRIYA NAIR',
          flagged: false,
        },
        {
          id: 'NXB20261206881002',
          accountId: 'acc_priya_nair',
          userId: 'usr_priya_nair',
          occurredAt: '2026-12-06T15:10:00+05:30',
          description: 'Indiranagar Apartment Maintenance & Rent',
          counterpartyName: 'Prestige Shantiniketan RWA',
          counterpartyAccount: '30194820194',
          counterpartyIfsc: 'SBIN0000813',
          rail: 'IMPS',
          category: 'Rent & Housing',
          type: 'debit',
          amount: 32500,
          remarks: 'December Villa Maintenance — Bengaluru',
          flagged: false,
        },
        {
          id: 'NXB20261125882001',
          accountId: 'acc_rohan_kulkarni',
          userId: 'usr_rohan_kulkarni',
          occurredAt: '2026-11-25T11:20:00+05:30',
          description: 'Statutory Audit & Tax Retainer Fee',
          counterpartyName: 'Bajaj Finserv Advisory',
          counterpartyAccount: '918020048192011',
          counterpartyIfsc: 'UTIB0000037',
          rail: 'IMPS',
          category: 'Salary & Income',
          type: 'credit',
          amount: 64000,
          remarks: 'Q3 Advisory Retainer — Pune Practice',
          flagged: false,
        },
        {
          id: 'NXB20261210882002',
          accountId: 'acc_rohan_kulkarni',
          userId: 'usr_rohan_kulkarni',
          occurredAt: '2026-12-10T16:45:00+05:30',
          description: 'LIC Housing Finance Home Loan EMI',
          counterpartyName: 'LIC Housing Finance Ltd',
          counterpartyAccount: '50200048192044',
          counterpartyIfsc: 'HDFC0000240',
          rail: 'NEFT',
          category: 'Utilities & Bills',
          type: 'debit',
          amount: 18200,
          remarks: 'Auto-ECS EMI #42 — Koregaon Park',
          flagged: false,
        },
        {
          id: 'NXB20261208883001',
          accountId: 'acc_ananya_iyer',
          userId: 'usr_ananya_iyer',
          occurredAt: '2026-12-08T13:15:00+05:30',
          description: 'Export Invoice #ITE-2026-884 Settlement',
          counterpartyName: 'Lakshmi Mills Export Settlement',
          counterpartyAccount: '30948102938',
          counterpartyIfsc: 'SBIN0000800',
          rail: 'RTGS',
          category: 'Salary & Income',
          type: 'credit',
          amount: 245000,
          remarks: 'RTGS High-Value Commercial Trade Settlement',
          flagged: true,
        },
        {
          id: 'NXB20261212883002',
          accountId: 'acc_ananya_iyer',
          userId: 'usr_ananya_iyer',
          occurredAt: '2026-12-12T10:30:00+05:30',
          description: 'Monthly GST Outward Tax Remittance',
          counterpartyName: 'CBIC GST Portals Settlement',
          counterpartyAccount: '30001928475',
          counterpartyIfsc: 'SBIN0000300',
          rail: 'IMPS',
          category: 'Utilities & Bills',
          type: 'debit',
          amount: 48500,
          remarks: 'GST PMT-06 Challan — Iyer Textiles Export',
          flagged: false,
        },
      ];

      for (const txItem of retailTransactions) {
        batch2.set(doc(db, 'transactions', txItem.id), {
          id: txItem.id,
          accountId: txItem.accountId,
          userId: txItem.userId,
          senderUserId: txItem.userId,
          description: txItem.description,
          counterpartyName: txItem.counterpartyName,
          counterpartyAccount: txItem.counterpartyAccount,
          counterpartyIfsc: txItem.counterpartyIfsc,
          rail: txItem.rail,
          category: txItem.category,
          type: txItem.type,
          amount: txItem.amount,
          balanceAfter: -1,
          status: 'completed',
          remarks: txItem.remarks,
          flagged: txItem.flagged,
          occurredAt: Timestamp.fromDate(new Date(txItem.occurredAt)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch2.commit();
    } catch (error) {
      console.error('Genuine transaction history seeding warning:', error);
    }
  }, []);

  const ensureDefaultBeneficiaries = useCallback(async (uid: string) => {
    const seedMarkerKey = `nexabank_beneficiaries_seeded_${uid}`;
    if (window.localStorage.getItem(seedMarkerKey) === '1') return;

    try {
      const existingSnap = await getDocs(
        query(collection(db, 'beneficiaries'), where('userId', '==', uid), limit(1))
      );
      if (!existingSnap.empty) {
        window.localStorage.setItem(seedMarkerKey, '1');
        return;
      }

      const batch = writeBatch(db);
      for (const sample of SAMPLE_BENEFICIARIES) {
        const benId = `ben_${uid}_${sample.suffix}`;
        batch.set(doc(db, 'beneficiaries', benId), {
          id: benId,
          userId: uid,
          name: sample.name,
          nickname: sample.nickname,
          accountNumber: sample.accountNumber,
          ifscCode: sample.ifscCode,
          bankName: sample.bankName,
          isFavorite: sample.isFavorite,
          status: 'active',
          addedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      window.localStorage.setItem(seedMarkerKey, '1');
    } catch (error) {
      console.error('Sample beneficiary seeding warning:', error);
    }
  }, []);

  const provisionAuthenticatedUser = useCallback(
    async (fbUser: FirebaseUser): Promise<User> => {
      const inFlight = provisioningPromisesRef.current.get(fbUser.uid);
      if (inFlight) return inFlight;

      const promise = (async (): Promise<User> => {
        const uid = fbUser.uid;
        const userRef = doc(db, 'users', uid);
        let userSnap;
        try {
          userSnap = await getDoc(userRef);
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        }

        if (userSnap.exists()) {
          const mapped = mapUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>);
          try {
            await updateDoc(userRef, {
              lastLoginAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-fatal if user is updating concurrently
          }
          await ensureDefaultBeneficiaries(uid);
          return mapped;
        }

        const pendingMeta = pendingSignupMetaRef.current;
        pendingSignupMetaRef.current = null;

        const email = fbUser.email || 'customer@nexabank.in';
        const fullName =
          pendingMeta?.fullName?.trim() ||
          fbUser.displayName?.trim() ||
          email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) ||
          'NexaBank Customer';
        const phone = pendingMeta?.phone?.trim() || fbUser.phoneNumber || '';

        const isAdminAccount =
          fbUser.emailVerified && email.toLowerCase() === 'surajamrocksat@gmail.com';
        const role = isAdminAccount ? ('admin' as const) : ('customer' as const);
        const customerId = `CIF-${Math.floor(8860000 + Math.random() * 90000)}`;
        const accountId = `acc_${uid.slice(0, 14)}`;
        const accountNumber = generateAccountNumber([]);
        const openingBalance = 50000;
        const txId = generateTransactionId();
        const ntfId = `ntf_welcome_${uid.slice(0, 12)}`;
        const audId = `aud_register_${uid.slice(0, 12)}`;

        try {
          const created = await runTransaction(db, async (tx) => {
            const checkSnap = await tx.get(userRef);
            if (checkSnap.exists()) {
              return mapUserDoc(checkSnap.id, checkSnap.data() as Record<string, unknown>);
            }

            tx.set(userRef, {
              id: uid,
              fullName,
              email,
              phone,
              address: 'Registered NexaBank Residential Address',
              city: 'Mumbai, Maharashtra',
              role,
              status: 'active',
              twoFactorEnabled: true,
              loginAlertsEnabled: true,
              emailNotificationsEnabled: true,
              customerId,
              kycStatus: 'verified',
              accountTier: 'Preferred',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              lastLoginAt: serverTimestamp(),
            });

            tx.set(doc(db, 'accounts', accountId), {
              id: accountId,
              userId: uid,
              accountNumber,
              ifscCode: 'NEXA0001042',
              branchName: 'Nariman Point Flagship Branch, Mumbai',
              accountType: 'Savings Advantage',
              balance: openingBalance,
              dailyTransferLimit: 250000,
              status: 'active',
              openedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'accountDirectory', accountNumber), {
              accountNumber,
              accountId,
              userId: uid,
              ownerName: fullName,
              ifscCode: 'NEXA0001042',
              status: 'active',
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'transactions', txId), {
              id: txId,
              accountId,
              userId: uid,
              senderUserId: uid,
              description: 'Opening Balance Credit',
              counterpartyName: 'NexaBank India Treasury',
              counterpartyAccount: '409200000001',
              counterpartyIfsc: 'NEXA0001042',
              rail: 'DEPOSIT',
              category: 'Cash Deposit',
              type: 'credit',
              amount: openingBalance,
              balanceAfter: openingBalance,
              status: 'completed',
              remarks: 'Initial Savings Advantage welcome credit',
              flagged: false,
              occurredAt: serverTimestamp(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'notifications', ntfId), {
              id: ntfId,
              userId: uid,
              senderUserId: uid,
              category: 'account_activity',
              title: 'Welcome to NexaBank India',
              message: `Your Savings Advantage account (${maskAccountNumber(accountNumber)}) is active with ${formatINR(openingBalance)} opening balance.`,
              read: false,
              relatedTransactionId: txId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'auditLogs', audId), {
              id: audId,
              actorId: uid,
              actorName: fullName,
              actorRole: role,
              action: 'USER_REGISTERED',
              target: accountNumber,
              details: `Provisioned ${role} profile and account ${maskAccountNumber(accountNumber)}.`,
              severity: 'info',
              createdAt: serverTimestamp(),
            });

            const nowIso = new Date().toISOString();
            return {
              id: uid,
              fullName,
              email,
              phone,
              address: 'Registered NexaBank Residential Address',
              city: 'Mumbai, Maharashtra',
              role,
              status: 'active' as const,
              createdAt: nowIso,
              lastLoginAt: nowIso,
              twoFactorEnabled: true,
              loginAlertsEnabled: true,
              emailNotificationsEnabled: true,
              customerId,
              kycStatus: 'verified' as const,
              accountTier: 'Preferred' as const,
            };
          });

          await ensureDefaultBeneficiaries(uid);
          return created;
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
        }
      })();

      provisioningPromisesRef.current.set(fbUser.uid, promise);
      try {
        return await promise;
      } finally {
        provisioningPromisesRef.current.delete(fbUser.uid);
      }
    },
    [ensureDefaultBeneficiaries]
  );

  // Firebase Authentication State Listener
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setCurrentUser(null);
        setUsers([]);
        setAccounts([]);
        setRawTransactions([]);
        setBeneficiaries([]);
        setNotifications([]);
        setAuditLogs([]);
        setSupportTickets([]);
        setWorkspaceError(null);
        setWorkspaceMode('customer');
        seenNotifIdsRef.current.clear();
        initialNotifSyncDoneRef.current = false;
        setAuthReady(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      setWorkspaceError(null);
      try {
        const profile = await provisionAuthenticatedUser(fbUser);
        if (!active) return;
        setCurrentUser(profile);
        if (fbUser.emailVerified && (profile.role === 'admin' || fbUser.email?.toLowerCase() === 'surajamrocksat@gmail.com')) {
          await ensureIndianCustomerDirectory(profile.id);
          await ensureGenuineTransactionHistory(profile);
        }
      } catch (error) {
        if (!active) return;
        console.error('Failed to load authenticated NexaBank profile:', error);
        setWorkspaceError(
          formatPermissionOrGenericError(error, 'Could not load your NexaBank profile.')
        );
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
  }, [provisionAuthenticatedUser, ensureIndianCustomerDirectory, ensureGenuineTransactionHistory]);

  // Real-time Firestore subscriptions (strictly scoped by role & UID)
  useEffect(() => {
    if (!authReady || loading || !firebaseUser || !currentUser) return;

    const uid = currentUser.id;
    const isVerifiedAdmin = Boolean(
      firebaseUser.emailVerified &&
        (currentUser.role === 'admin' || firebaseUser.email?.toLowerCase() === 'surajamrocksat@gmail.com')
    );
    const unsubscribers: Array<() => void> = [];

    // 1. Live active profile listener
    unsubscribers.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setCurrentUser(mapUserDoc(snap.id, snap.data() as Record<string, unknown>));
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }
      )
    );

    // 2. Global system settings listener
    unsubscribers.push(
      onSnapshot(
        doc(db, 'systemSettings', 'global'),
        (snap) => {
          if (snap.exists()) {
            setSystemSettings(mapSystemSettingDoc(snap.id, snap.data() as Record<string, unknown>));
          } else {
            setSystemSettings({
              id: 'global',
              defaultDailyLimit: 200000,
              maxSingleTransfer: 1000000,
              maintenanceBanner: '',
              allowNewRegistrations: true,
              updatedBy: 'System',
              updatedAt: new Date().toISOString(),
            });
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.GET, 'systemSettings/global');
        }
      )
    );

    // 3. Beneficiaries owned by current user
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'beneficiaries'), where('userId', '==', uid), limit(100)),
        (snap) => {
          setBeneficiaries(snap.docs.map((d) => mapBeneficiaryDoc(d.id, d.data() as Record<string, unknown>)));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'beneficiaries');
        }
      )
    );

    // 4. Users directory (Admin sees all; Customer sees only self)
    if (isVerifiedAdmin) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'users'), limit(150)),
          (snap) => {
            setUsers(snap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>)));
          },
          (err) => {
            handleFirestoreError(err, OperationType.LIST, 'users');
          }
        )
      );
    } else {
      setUsers([currentUser]);
    }

    // 5. Accounts (Admin sees all; Customer sees strictly own accounts)
    unsubscribers.push(
      onSnapshot(
        isVerifiedAdmin
          ? query(collection(db, 'accounts'), limit(150))
          : query(collection(db, 'accounts'), where('userId', '==', uid), limit(50)),
        (snap) => {
          setAccounts(snap.docs.map((d) => mapAccountDoc(d.id, d.data() as Record<string, unknown>)));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'accounts');
        }
      )
    );

    // 6. Transactions (Admin sees all; Customer sees strictly own ledger)
    unsubscribers.push(
      onSnapshot(
        isVerifiedAdmin
          ? query(collection(db, 'transactions'), limit(200))
          : query(collection(db, 'transactions'), where('userId', '==', uid), limit(200)),
        (snap) => {
          setRawTransactions(snap.docs.map((d) => mapTransactionDoc(d.id, d.data() as Record<string, unknown>)));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'transactions');
        }
      )
    );

    // 7. Notifications (Admin sees all; Customer sees strictly own notifications)
    unsubscribers.push(
      onSnapshot(
        isVerifiedAdmin
          ? query(collection(db, 'notifications'), limit(150))
          : query(collection(db, 'notifications'), where('userId', '==', uid), limit(150)),
        (snap) => {
          const list = snap.docs.map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>));
          setNotifications(list);
          if (!initialNotifSyncDoneRef.current) {
            list.forEach((n) => seenNotifIdsRef.current.add(n.id));
            initialNotifSyncDoneRef.current = true;
          } else {
            for (const n of list) {
              if (!seenNotifIdsRef.current.has(n.id)) {
                seenNotifIdsRef.current.add(n.id);
                if (n.userId === uid && !n.read && n.senderUserId !== uid) {
                  pushToast({
                    type: n.category === 'transaction_failed' ? 'error' : 'info',
                    sound: notificationSoundForCategory(n.category),
                    title: n.title,
                    description: n.message,
                  });
                }
              }
            }
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'notifications');
        }
      )
    );

    // 8. Audit Logs (Admin only)
    if (isVerifiedAdmin) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(150)),
          (snap) => {
            const logs = snap.docs
              .map((d) => mapAuditLogDoc(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            setAuditLogs(logs);
          },
          (err) => {
            handleFirestoreError(err, OperationType.LIST, 'auditLogs');
          }
        )
      );
    } else {
      setAuditLogs([]);
    }

    // 9. Support Tickets (Admin sees all; Customer sees strictly own tickets)
    unsubscribers.push(
      onSnapshot(
        isVerifiedAdmin
          ? query(collection(db, 'supportTickets'), limit(100))
          : query(collection(db, 'supportTickets'), where('userId', '==', uid), limit(100)),
        (snap) => {
          const tickets = snap.docs
            .map((d) => mapSupportTicketDoc(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setSupportTickets(tickets);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'supportTickets');
        }
      )
    );

    return () => {
      for (const unsub of unsubscribers) unsub();
    };
  }, [authReady, loading, firebaseUser, currentUser?.id, currentUser?.role, pushToast]);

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
        await provisionAuthenticatedUser(cred.user);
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
    [provisionAuthenticatedUser, pushToast]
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

  const transactions = useMemo(() => {
    const resolved = resolveTransactionBalances(accounts, rawTransactions);
    return [...resolved].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [accounts, rawTransactions]);

  const store = useMemo<BankingStore>(() => {
    if (!currentUser) return EMPTY_STORE;
    return {
      version: 2,
      users: users.length > 0 ? users : [currentUser],
      accounts,
      transactions,
      beneficiaries,
      notifications,
      auditLogs,
      supportTickets,
      sessionUserId: currentUser.id,
    };
  }, [currentUser, users, accounts, transactions, beneficiaries, notifications, auditLogs, supportTickets]);

  const userAccounts = useMemo(
    () => (currentUser ? accounts.filter((a) => a.userId === currentUser.id) : []),
    [accounts, currentUser]
  );

  const userTransactions = useMemo(
    () => (currentUser ? transactions.filter((t) => t.userId === currentUser.id) : []),
    [transactions, currentUser]
  );

  const userBeneficiaries = useMemo(
    () => (currentUser ? beneficiaries.filter((b) => b.userId === currentUser.id) : []),
    [beneficiaries, currentUser]
  );

  const userNotifications = useMemo(
    () =>
      currentUser
        ? notifications
            .filter((n) => n.userId === currentUser.id)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        : [],
    [notifications, currentUser]
  );

  const unreadNotificationCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  // --- INTERNAL ACCOUNT ROUTING LOOKUP (PII-FREE) ---
  const lookupInternalAccount = useCallback(
    async (accountNumber: string): Promise<InternalAccountLookup | null> => {
      const cleaned = accountNumber.replace(/\D/g, '');
      if (cleaned.length < 9 || cleaned.length > 18) return null;
      try {
        const snap = await getDoc(doc(db, 'accountDirectory', cleaned));
        if (!snap.exists()) return null;
        const data = snap.data() as Record<string, unknown>;
        return {
          accountId: String(data.accountId ?? ''),
          accountNumber: String(data.accountNumber ?? cleaned),
          ifscCode: String(data.ifscCode ?? 'NEXA0001042'),
          userId: String(data.userId ?? ''),
          ownerName: String(data.ownerName ?? 'NexaBank Customer'),
          status: data.status === 'frozen' ? 'frozen' : 'active',
        };
      } catch {
        return null;
      }
    },
    []
  );

  // --- ATOMIC TRANSFER ---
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
      const senderAccountRef = doc(db, 'accounts', input.fromAccountId);

      try {
        const result = await runTransaction(db, async (tx) => {
          const senderSnap = await tx.get(senderAccountRef);
          if (!senderSnap.exists()) {
            return { kind: 'error' as const, error: 'Source account not found.' };
          }
          const senderAcc = mapAccountDoc(senderSnap.id, senderSnap.data() as Record<string, unknown>);
          if (senderAcc.userId !== currentUser.id) {
            return { kind: 'error' as const, error: 'Unauthorized account access.' };
          }
          if (cleanedAcct === senderAcc.accountNumber) {
            return { kind: 'error' as const, error: 'Source and destination account numbers cannot be identical.' };
          }

          // Duplicate transaction guard
          const existingDebitSnap = await tx.get(doc(db, 'transactions', txId));
          if (existingDebitSnap.exists()) {
            return {
              kind: 'error' as const,
              error: 'Duplicate transfer detected. This transaction has already been submitted.',
            };
          }

          if (senderAcc.status === 'frozen') {
            return { kind: 'frozen' as const, senderAcc };
          }
          if (amount > senderAcc.dailyTransferLimit) {
            return {
              kind: 'error' as const,
              error: `Amount exceeds your daily transfer limit of ${formatINR(senderAcc.dailyTransferLimit)}.`,
            };
          }
          if (amount > senderAcc.balance) {
            return { kind: 'insufficient' as const, senderAcc };
          }

          // Lookup internal recipient directory entry inside transaction
          const dirSnap = await tx.get(doc(db, 'accountDirectory', cleanedAcct));
          const internalTarget = dirSnap.exists()
            ? {
                accountId: String(dirSnap.data().accountId ?? ''),
                userId: String(dirSnap.data().userId ?? ''),
                ownerName: String(dirSnap.data().ownerName ?? ''),
                ifscCode: String(dirSnap.data().ifscCode ?? 'NEXA0001042'),
                status: dirSnap.data().status === 'frozen' ? ('frozen' as const) : ('active' as const),
              }
            : null;

          if (internalTarget && internalTarget.status === 'frozen') {
            return {
              kind: 'error' as const,
              error: 'The recipient NexaBank account is currently frozen and cannot accept transfers.',
            };
          }

          const ownTargetSnap =
            internalTarget && internalTarget.userId === currentUser.id && internalTarget.accountId !== senderAcc.id
              ? await tx.get(doc(db, 'accounts', internalTarget.accountId))
              : null;

          const recipientDisplayName = internalTarget ? internalTarget.ownerName : input.recipientName.trim();
          const senderNextBalance = Math.round((senderAcc.balance - amount) * 100) / 100;
          const cleanRemarks = input.remarks.trim() || `${input.rail} transfer to ${recipientDisplayName}`;

          // 1. Update sender balance atomically
          tx.update(senderAccountRef, {
            balance: senderNextBalance,
            updatedAt: serverTimestamp(),
          });

          // 2. Write sender debit ledger record
          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            accountId: senderAcc.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            description: `${input.rail} Transfer to ${recipientDisplayName}`,
            counterpartyName: recipientDisplayName,
            counterpartyAccount: cleanedAcct,
            counterpartyIfsc: internalTarget ? internalTarget.ifscCode : normalizedIfsc,
            rail: input.rail,
            category: input.category,
            type: 'debit',
            amount,
            balanceAfter: senderNextBalance,
            status: 'completed',
            remarks: cleanRemarks,
            flagged: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          // 3. Sender notification
          const senderNotifId = `ntf_${Date.now()}_s`;
          tx.set(doc(db, 'notifications', senderNotifId), {
            id: senderNotifId,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'transfer_success',
            title: `${input.rail} Transfer Completed`,
            message: `${formatINR(amount)} sent to ${recipientDisplayName} (${maskAccountNumber(cleanedAcct)}). Ref: ${txId}.`,
            read: false,
            relatedTransactionId: txId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          // 4. Atomic recipient credit if internal NexaBank account
          if (internalTarget) {
            const receiverAccRef = doc(db, 'accounts', internalTarget.accountId);
            if (internalTarget.userId !== currentUser.id) {
              tx.set(doc(db, 'transactions', creditTxId), {
                id: creditTxId,
                accountId: internalTarget.accountId,
                userId: internalTarget.userId,
                senderUserId: currentUser.id,
                description: `${input.rail} Received from ${currentUser.fullName}`,
                counterpartyName: currentUser.fullName,
                counterpartyAccount: senderAcc.accountNumber,
                counterpartyIfsc: senderAcc.ifscCode,
                rail: input.rail,
                category: 'Fund Transfer',
                type: 'credit',
                amount,
                balanceAfter: -1,
                status: 'completed',
                remarks: cleanRemarks,
                flagged: false,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              tx.update(receiverAccRef, {
                balance: increment(amount),
                updatedAt: serverTimestamp(),
                lastCreditTxId: creditTxId,
              });
            } else if (ownTargetSnap && ownTargetSnap.exists()) {
              const ownTargetBal = Number(ownTargetSnap.data().balance ?? 0);
              const ownNextBal = Math.round((ownTargetBal + amount) * 100) / 100;
              tx.update(receiverAccRef, {
                balance: ownNextBal,
                updatedAt: serverTimestamp(),
              });
              tx.set(doc(db, 'transactions', creditTxId), {
                id: creditTxId,
                accountId: internalTarget.accountId,
                userId: internalTarget.userId,
                senderUserId: currentUser.id,
                description: `${input.rail} Received from ${currentUser.fullName}`,
                counterpartyName: currentUser.fullName,
                counterpartyAccount: senderAcc.accountNumber,
                counterpartyIfsc: senderAcc.ifscCode,
                rail: input.rail,
                category: 'Fund Transfer',
                type: 'credit',
                amount,
                balanceAfter: ownNextBal,
                status: 'completed',
                remarks: cleanRemarks,
                flagged: false,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }

            const receiverNotifId = `ntf_${Date.now()}_r`;
            tx.set(doc(db, 'notifications', receiverNotifId), {
              id: receiverNotifId,
              userId: internalTarget.userId,
              senderUserId: currentUser.id,
              category: 'money_received',
              title: 'Money Received in Account',
              message: `${formatINR(amount)} credited from ${currentUser.fullName} via ${input.rail} (Ref: ${creditTxId}).`,
              read: false,
              relatedTransactionId: creditTxId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          // 5. Optional save beneficiary
          if (input.saveBeneficiary && !beneficiaries.some((b) => b.userId === currentUser.id && b.accountNumber === cleanedAcct)) {
            const benId = `ben_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            tx.set(doc(db, 'beneficiaries', benId), {
              id: benId,
              userId: currentUser.id,
              name: recipientDisplayName,
              nickname: recipientDisplayName.split(' ')[0],
              accountNumber: cleanedAcct,
              ifscCode: internalTarget ? internalTarget.ifscCode : normalizedIfsc,
              bankName: internalTarget ? 'NexaBank India' : input.beneficiaryBankName?.trim() || 'External Bank',
              isFavorite: false,
              status: 'active',
              addedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          // 6. Audit log
          const auditId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          tx.set(doc(db, 'auditLogs', auditId), {
            id: auditId,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: currentUser.role,
            action: `${input.rail}_TRANSFER`,
            target: `${maskAccountNumber(senderAcc.accountNumber)} -> ${maskAccountNumber(cleanedAcct)}`,
            details: `Transferred ${formatINR(amount)} to ${recipientDisplayName} (${txId}).`,
            severity: amount >= 200000 ? 'warning' : 'info',
            createdAt: serverTimestamp(),
          });

          const debitTxResult: Transaction = {
            id: txId,
            accountId: senderAcc.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            timestamp: new Date().toISOString(),
            description: `${input.rail} Transfer to ${recipientDisplayName}`,
            counterpartyName: recipientDisplayName,
            counterpartyAccount: cleanedAcct,
            counterpartyIfsc: internalTarget ? internalTarget.ifscCode : normalizedIfsc,
            rail: input.rail,
            category: input.category,
            type: 'debit',
            amount,
            balanceAfter: senderNextBalance,
            status: 'completed',
            remarks: cleanRemarks,
            flagged: false,
          };

          return { kind: 'ok' as const, tx: debitTxResult, recipientDisplayName };
        });

        if (result.kind === 'error') {
          return { ok: false, error: result.error };
        }

        if (result.kind === 'frozen' || result.kind === 'insufficient') {
          const isFrozen = result.kind === 'frozen';
          const failedBatch = writeBatch(db);
          const failId = generateTransactionId();
          failedBatch.set(doc(db, 'transactions', failId), {
            id: failId,
            accountId: result.senderAcc.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            description: `Transfer to ${input.recipientName.trim()} (${isFrozen ? 'Blocked' : 'Insufficient Funds'})`,
            counterpartyName: input.recipientName.trim(),
            counterpartyAccount: cleanedAcct,
            counterpartyIfsc: normalizedIfsc,
            rail: input.rail,
            category: input.category,
            type: 'debit',
            amount,
            balanceAfter: result.senderAcc.balance,
            status: 'failed',
            remarks: isFrozen
              ? 'Account is currently frozen by Bank Administration.'
              : 'Declined due to insufficient available balance.',
            flagged: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const failNotifId = `ntf_${Date.now()}_f`;
          failedBatch.set(doc(db, 'notifications', failNotifId), {
            id: failNotifId,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'transaction_failed',
            title: isFrozen ? 'Transfer Declined – Account Frozen' : 'Transfer Failed – Insufficient Funds',
            message: isFrozen
              ? `Attempted transfer of ${formatINR(amount)} to ${input.recipientName.trim()} failed because account ${maskAccountNumber(result.senderAcc.accountNumber)} is frozen.`
              : `Your transfer of ${formatINR(amount)} to ${input.recipientName.trim()} could not be processed. Available balance: ${formatINR(result.senderAcc.balance)}.`,
            read: false,
            relatedTransactionId: failId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await failedBatch.commit();

          pushToast({
            type: 'error',
            sound: 'error',
            title: isFrozen ? 'Transfer declined' : 'Transfer failed',
            description: isFrozen
              ? `Account ${maskAccountNumber(result.senderAcc.accountNumber)} is frozen.`
              : `Insufficient balance in ${result.senderAcc.accountType}.`,
          });

          return {
            ok: false,
            error: isFrozen
              ? 'This account is frozen. Transfers are temporarily restricted; contact Bank Administration.'
              : `Insufficient available balance (${formatINR(result.senderAcc.balance)}). A failed transaction alert has been recorded.`,
          };
        }

        pushToast({
          type: 'success',
          sound: 'transfer',
          title: 'Transfer completed',
          description: `${formatINR(amount)} sent to ${result.recipientDisplayName} (${txId}).`,
        });

        return { ok: true, data: result.tx };
      } catch (error) {
        const msg = formatPermissionOrGenericError(error, 'Transfer could not be completed.');
        pushToast({ type: 'error', sound: 'error', title: 'Transfer failed', description: msg });
        return { ok: false, error: msg };
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [currentUser, beneficiaries, pushToast]
  );

  // --- ATOMIC DEPOSIT ---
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

      const rounded = Math.round(amount * 100) / 100;
      const txId = generateTransactionId();
      const accountRef = doc(db, 'accounts', accountId);

      try {
        const result = await runTransaction(db, async (tx) => {
          const snap = await tx.get(accountRef);
          if (!snap.exists()) return { ok: false as const, error: 'Account not found.' };
          const account = mapAccountDoc(snap.id, snap.data() as Record<string, unknown>);
          if (account.userId !== currentUser.id) return { ok: false as const, error: 'Unauthorized account access.' };
          if (account.status === 'frozen') return { ok: false as const, error: 'Frozen accounts cannot process deposits.' };

          const nextBalance = Math.round((account.balance + rounded) * 100) / 100;
          const cleanRemarks = remarks.trim() || 'Branch / Cash deposit';

          tx.update(accountRef, {
            balance: nextBalance,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            accountId: account.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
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
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const ntfId = `ntf_${Date.now()}`;
          tx.set(doc(db, 'notifications', ntfId), {
            id: ntfId,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'money_received',
            title: 'Deposit Credited',
            message: `${formatINR(rounded)} credited to ${account.accountType} (${maskAccountNumber(account.accountNumber)}). Updated balance: ${formatINR(nextBalance)}.`,
            read: false,
            relatedTransactionId: txId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const audId = `aud_${Date.now()}`;
          tx.set(doc(db, 'auditLogs', audId), {
            id: audId,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: currentUser.role,
            action: 'ACCOUNT_DEPOSIT',
            target: maskAccountNumber(account.accountNumber),
            details: `Deposited ${formatINR(rounded)} (${cleanRemarks}).`,
            severity: 'info',
            createdAt: serverTimestamp(),
          });

          const createdTx: Transaction = {
            id: txId,
            accountId: account.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            timestamp: new Date().toISOString(),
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

          return { ok: true as const, data: createdTx, accountType: account.accountType };
        });

        if (!result.ok) {
          return { ok: false, error: result.error };
        }

        pushToast({
          type: 'success',
          sound: 'deposit',
          title: 'Deposit credited',
          description: `${formatINR(rounded)} added to ${result.accountType}.`,
        });
        return { ok: true, data: result.data };
      } catch (error) {
        const msg = formatPermissionOrGenericError(error, 'Deposit could not be processed.');
        return { ok: false, error: msg };
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [currentUser, pushToast]
  );

  // --- ATOMIC WITHDRAWAL ---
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

      const rounded = Math.round(amount * 100) / 100;
      const txId = generateTransactionId();
      const accountRef = doc(db, 'accounts', accountId);

      try {
        const result = await runTransaction(db, async (tx) => {
          const snap = await tx.get(accountRef);
          if (!snap.exists()) return { ok: false as const, error: 'Account not found.' };
          const account = mapAccountDoc(snap.id, snap.data() as Record<string, unknown>);
          if (account.userId !== currentUser.id) return { ok: false as const, error: 'Unauthorized account access.' };
          if (account.status === 'frozen') return { ok: false as const, error: 'Frozen accounts cannot process withdrawals.' };
          if (rounded > account.balance) {
            return {
              ok: false as const,
              error: `Insufficient balance. Available: ${formatINR(account.balance)}.`,
            };
          }

          const nextBalance = Math.round((account.balance - rounded) * 100) / 100;
          const cleanRemarks = remarks.trim() || 'ATM / Cash withdrawal';

          tx.update(accountRef, {
            balance: nextBalance,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            accountId: account.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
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
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const ntfId = `ntf_${Date.now()}`;
          tx.set(doc(db, 'notifications', ntfId), {
            id: ntfId,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            category: 'account_activity',
            title: 'Cash Withdrawal Recorded',
            message: `${formatINR(rounded)} withdrawn from ${account.accountType} (${maskAccountNumber(account.accountNumber)}). Updated balance: ${formatINR(nextBalance)}.`,
            read: false,
            relatedTransactionId: txId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const audId = `aud_${Date.now()}`;
          tx.set(doc(db, 'auditLogs', audId), {
            id: audId,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: currentUser.role,
            action: 'ACCOUNT_WITHDRAWAL',
            target: maskAccountNumber(account.accountNumber),
            details: `Withdrew ${formatINR(rounded)} (${cleanRemarks}).`,
            severity: 'info',
            createdAt: serverTimestamp(),
          });

          const createdTx: Transaction = {
            id: txId,
            accountId: account.id,
            userId: currentUser.id,
            senderUserId: currentUser.id,
            timestamp: new Date().toISOString(),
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

          return { ok: true as const, data: createdTx, accountType: account.accountType };
        });

        if (!result.ok) {
          return { ok: false, error: result.error };
        }

        pushToast({
          type: 'success',
          sound: 'withdraw',
          title: 'Withdrawal processed',
          description: `${formatINR(rounded)} debited from ${result.accountType}.`,
        });
        return { ok: true, data: result.data };
      } catch (error) {
        const msg = formatPermissionOrGenericError(error, 'Withdrawal could not be processed.');
        return { ok: false, error: msg };
      } finally {
        inFlightOpsRef.current.delete(opKey);
      }
    },
    [currentUser, pushToast]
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
      if (beneficiaries.some((b) => b.userId === currentUser.id && b.accountNumber === cleanedAcct)) {
        return { ok: false, error: 'A beneficiary with this account number is already saved.' };
      }

      const benId = `ben_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const ntfId = `ntf_${Date.now()}`;
      const batch = writeBatch(db);

      batch.set(doc(db, 'beneficiaries', benId), {
        id: benId,
        userId: currentUser.id,
        name: data.name.trim(),
        nickname: data.nickname.trim() || data.name.trim().split(' ')[0],
        accountNumber: cleanedAcct,
        ifscCode: normalizedIfsc,
        bankName: data.bankName.trim() || 'NexaBank India',
        isFavorite: false,
        status: 'active',
        addedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: currentUser.id,
        senderUserId: currentUser.id,
        category: 'security',
        title: 'New Beneficiary Added',
        message: `${data.name.trim()} (${maskAccountNumber(cleanedAcct)}, ${normalizedIfsc}) was added to your payee list.`,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'beneficiaries');
      }

      const created: Beneficiary = {
        id: benId,
        userId: currentUser.id,
        name: data.name.trim(),
        nickname: data.nickname.trim() || data.name.trim().split(' ')[0],
        accountNumber: cleanedAcct,
        ifscCode: normalizedIfsc,
        bankName: data.bankName.trim() || 'NexaBank India',
        isFavorite: false,
        status: 'active',
        addedAt: new Date().toISOString(),
      };

      pushToast({
        type: 'success',
        sound: 'beneficiary',
        title: 'Beneficiary saved',
        description: `${created.name} is ready for transfers.`,
      });
      return { ok: true, data: created };
    },
    [currentUser, beneficiaries, pushToast]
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
      const existing = beneficiaries.find((b) => b.id === beneficiaryId && b.userId === currentUser.id);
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
        beneficiaries.some(
          (b) => b.id !== beneficiaryId && b.userId === currentUser.id && b.accountNumber === cleanedAcct
        )
      ) {
        return { ok: false, error: 'Another beneficiary already uses this account number.' };
      }

      try {
        await updateDoc(doc(db, 'beneficiaries', beneficiaryId), {
          name: data.name.trim(),
          nickname: data.nickname.trim() || data.name.trim().split(' ')[0],
          accountNumber: cleanedAcct,
          ifscCode: normalizedIfsc,
          bankName: data.bankName.trim(),
          status: data.status,
          updatedAt: serverTimestamp(),
        });
        pushToast({
          type: 'success',
          sound: 'beneficiary',
          title: 'Beneficiary updated',
          description: `${data.name.trim()} changes saved.`,
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Could not update beneficiary.') };
      }
    },
    [currentUser, beneficiaries, pushToast]
  );

  const removeBeneficiary = useCallback(
    async (beneficiaryId: string) => {
      try {
        await deleteDoc(doc(db, 'beneficiaries', beneficiaryId));
        pushToast({ type: 'info', sound: 'beneficiary', title: 'Beneficiary removed' });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `beneficiaries/${beneficiaryId}`);
      }
    },
    [pushToast]
  );

  const toggleBeneficiaryFavorite = useCallback(
    async (beneficiaryId: string) => {
      const target = beneficiaries.find((b) => b.id === beneficiaryId);
      if (!target) return;
      try {
        await updateDoc(doc(db, 'beneficiaries', beneficiaryId), {
          isFavorite: !target.isFavorite,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `beneficiaries/${beneficiaryId}`);
      }
    },
    [beneficiaries]
  );

  // --- NOTIFICATIONS ---
  const markNotificationRead = useCallback(async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser) return;
    const unread = userNotifications.filter((n) => !n.read);
    if (unread.length === 0) return;

    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'notifications', n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      pushToast({ type: 'info', title: 'All notifications marked as read' });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'notifications');
    }
  }, [currentUser, userNotifications, pushToast]);

  const deleteNotification = useCallback(async (notificationId: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', notificationId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notifications/${notificationId}`);
    }
  }, []);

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

      const userPatch: Record<string, unknown> = {
        fullName: updates.fullName.trim(),
        phone: updates.phone.trim(),
        address: updates.address.trim(),
        city: updates.city.trim(),
        updatedAt: serverTimestamp(),
      };
      if (updates.panNumber !== undefined) userPatch.panNumber = cleanPan;
      if (updates.aadhaarLast4 !== undefined) userPatch.aadhaarLast4 = cleanAadhaar;
      if (updates.dateOfBirth !== undefined) userPatch.dateOfBirth = cleanDob;
      if (updates.occupation !== undefined) userPatch.occupation = updates.occupation.trim();
      if (updates.nomineeName !== undefined) userPatch.nomineeName = updates.nomineeName.trim();
      if (updates.nomineeRelation !== undefined) userPatch.nomineeRelation = updates.nomineeRelation.trim();
      if (cleanPan && cleanAadhaar.length === 4) {
        userPatch.kycStatus = 'verified';
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'users', currentUser.id), userPatch);

      // Keep routing directory display name synced
      for (const acc of userAccounts) {
        batch.update(doc(db, 'accountDirectory', acc.accountNumber), {
          ownerName: updates.fullName.trim(),
          updatedAt: serverTimestamp(),
        });
      }

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: currentUser.id,
        senderUserId: currentUser.id,
        category: 'account_activity',
        title: 'Profile & KYC Details Updated',
        message: 'Your personal contact and KYC details on NexaBank have been updated.',
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: updates.fullName.trim(),
        actorRole: currentUser.role,
        action: 'PROFILE_UPDATED',
        target: currentUser.customerId,
        details: 'Updated personal contact and KYC profile details.',
        severity: 'info',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({ type: 'success', title: 'Profile & KYC details saved' });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to update profile.') };
      }
    },
    [currentUser, userAccounts, pushToast]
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

      const batch = writeBatch(db);
      batch.update(doc(db, 'users', currentUser.id), {
        twoFactorEnabled: updates.twoFactorEnabled ?? currentUser.twoFactorEnabled,
        loginAlertsEnabled: updates.loginAlertsEnabled ?? currentUser.loginAlertsEnabled,
        emailNotificationsEnabled:
          updates.emailNotificationsEnabled ?? currentUser.emailNotificationsEnabled,
        updatedAt: serverTimestamp(),
      });

      if (updates.accountIdForLimit && updates.newDailyLimit !== undefined) {
        batch.update(doc(db, 'accounts', updates.accountIdForLimit), {
          dailyTransferLimit: updates.newDailyLimit,
          updatedAt: serverTimestamp(),
        });
      }

      const msg = updates.newDailyLimit
        ? `Your daily transfer limit was updated to ${formatINR(updates.newDailyLimit)}.`
        : 'Your account security and alert preferences were updated.';

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: currentUser.id,
        senderUserId: currentUser.id,
        category: 'security',
        title: 'Security Preferences Updated',
        message: msg,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        action: 'SECURITY_UPDATED',
        target: currentUser.customerId,
        details: msg,
        severity: 'warning',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({ type: 'success', sound: 'security', title: 'Security settings saved' });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Could not save preferences.') };
      }
    },
    [currentUser, pushToast]
  );

  const submitSupportTicket = useCallback(
    async (subject: string, category: string, message: string): Promise<ActionResult<SupportTicket>> => {
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
      if (!subject.trim() || !message.trim()) {
        return { ok: false, error: 'Please provide both a subject and a detailed description.' };
      }

      const ticketId = `TKT-${Math.floor(4200 + Math.random() * 5700)}`;
      const batch = writeBatch(db);

      batch.set(doc(db, 'supportTickets', ticketId), {
        id: ticketId,
        userId: currentUser.id,
        userName: currentUser.fullName,
        subject: subject.trim(),
        category,
        message: message.trim(),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: currentUser.id,
        senderUserId: currentUser.id,
        category: 'account_activity',
        title: `Support Case ${ticketId} Registered`,
        message: `Your inquiry "${subject.trim()}" has been received by NexaBank Operations.`,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to submit ticket.') };
      }

      const ticket: SupportTicket = {
        id: ticketId,
        userId: currentUser.id,
        userName: currentUser.fullName,
        subject: subject.trim(),
        category,
        message: message.trim(),
        status: 'open',
        createdAt: new Date().toISOString(),
      };

      pushToast({
        type: 'success',
        sound: 'support',
        title: 'Support ticket submitted',
        description: `Case ${ticket.id} opened.`,
      });
      return { ok: true, data: ticket };
    },
    [currentUser, pushToast]
  );

  // --- ADMIN OPERATIONS ---
  const adminToggleUserStatus = useCallback(
    async (userId: string): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const target = users.find((u) => u.id === userId && u.role === 'customer');
      if (!target) return { ok: false, error: 'Customer not found.' };

      const nextStatus = target.status === 'active' ? 'suspended' : 'active';
      const batch = writeBatch(db);

      batch.update(doc(db, 'users', target.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: nextStatus === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_ACTIVATED',
        target: target.customerId,
        details: `${target.fullName} status changed to ${nextStatus}.`,
        severity: nextStatus === 'suspended' ? 'critical' : 'info',
        createdAt: serverTimestamp(),
      });

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: target.id,
        senderUserId: currentUser.id,
        category: 'security',
        title: nextStatus === 'suspended' ? 'Profile Access Suspended' : 'Profile Access Restored',
        message:
          nextStatus === 'suspended'
            ? 'Your NexaBank profile has been suspended by Bank Administration.'
            : 'Your NexaBank profile has been reinstated and is active.',
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({
          type: nextStatus === 'suspended' ? 'warning' : 'success',
          sound: nextStatus === 'suspended' ? 'warning' : 'security',
          title: `Customer ${nextStatus}`,
          description: `${target.fullName} is now ${nextStatus}.`,
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to update customer status.') };
      }
    },
    [currentUser, isAdminUser, users, pushToast]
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
      if (users.some((u) => u.email.toLowerCase() === email)) {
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
      const accountNumber = generateAccountNumber(accounts.map((a) => a.accountNumber));
      const balance = Math.max(0, Math.round(input.openingBalance * 100) / 100);
      const customerId = `CIF-${Math.floor(8860000 + Math.random() * 90000)}`;
      const txId = generateTransactionId();
      const addressVal = input.address?.trim() || '14 MG Road, Indiranagar';
      const cityVal = input.city.trim() || 'Mumbai, Maharashtra';
      const phoneVal = input.phone.trim() || '+91 98114 55210';
      const occupationVal = input.occupation?.trim() || 'Salaried Professional';
      const nomineeNameVal = input.nomineeName?.trim() || '';
      const nomineeRelationVal = input.nomineeRelation?.trim() || 'Spouse';
      const dobVal = (input.dateOfBirth ?? '').trim();
      const tierVal = input.accountTier ?? 'Preferred';
      const kycVal: 'verified' | 'pending' = cleanPan && cleanAadhaar.length === 4 ? 'verified' : 'pending';

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', userId), {
        id: userId,
        fullName: input.fullName.trim(),
        email,
        phone: phoneVal,
        address: addressVal,
        city: cityVal,
        role: 'customer',
        status: 'active',
        twoFactorEnabled: true,
        loginAlertsEnabled: true,
        emailNotificationsEnabled: true,
        customerId,
        panNumber: cleanPan,
        aadhaarLast4: cleanAadhaar,
        dateOfBirth: dobVal,
        occupation: occupationVal,
        nomineeName: nomineeNameVal,
        nomineeRelation: nomineeRelationVal,
        kycStatus: kycVal,
        accountTier: tierVal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });

      batch.set(doc(db, 'accounts', accountId), {
        id: accountId,
        userId,
        accountNumber,
        ifscCode: 'NEXA0001042',
        branchName: 'Bandra Kurla Complex (BKC) Branch, Mumbai',
        accountType: input.accountType,
        balance,
        dailyTransferLimit: systemSettings?.defaultDailyLimit ?? 250000,
        status: 'active',
        openedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'accountDirectory', accountNumber), {
        accountNumber,
        accountId,
        userId,
        ownerName: input.fullName.trim(),
        ifscCode: 'NEXA0001042',
        status: 'active',
        updatedAt: serverTimestamp(),
      });

      if (balance > 0) {
        batch.set(doc(db, 'transactions', txId), {
          id: txId,
          accountId,
          userId,
          senderUserId: currentUser.id,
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: 'ADMIN_CREATE_CUSTOMER',
        target: accountNumber,
        details: `Created customer ${input.fullName.trim()} with opening balance ${formatINR(balance)}.`,
        severity: 'info',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to onboard customer.') };
      }

      const nowIso = new Date().toISOString();
      const createdUser: User = {
        id: userId,
        fullName: input.fullName.trim(),
        email,
        phone: phoneVal,
        address: addressVal,
        city: cityVal,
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
        dateOfBirth: dobVal,
        occupation: occupationVal,
        nomineeName: nomineeNameVal,
        nomineeRelation: nomineeRelationVal,
        kycStatus: kycVal,
        accountTier: tierVal,
      };

      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Customer onboarded',
        description: `${createdUser.fullName} (${accountNumber}) saved to cloud database.`,
      });
      return { ok: true, data: createdUser };
    },
    [currentUser, isAdminUser, users, accounts, systemSettings, pushToast]
  );

  const adminToggleAccountFreeze = useCallback(
    async (accountId: string): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const account = accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };

      const nextStatus = account.status === 'active' ? 'frozen' : 'active';
      const batch = writeBatch(db);

      batch.update(doc(db, 'accounts', account.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'accountDirectory', account.accountNumber), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: account.userId,
        senderUserId: currentUser.id,
        category: 'security',
        title: nextStatus === 'frozen' ? 'Account Temporarily Frozen' : 'Account Freeze Lifted',
        message:
          nextStatus === 'frozen'
            ? `Outgoing transfers and withdrawals on account ${maskAccountNumber(account.accountNumber)} have been paused by Bank Administration.`
            : `Full transaction privileges have been restored on account ${maskAccountNumber(account.accountNumber)}.`,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: nextStatus === 'frozen' ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN',
        target: account.accountNumber,
        details: `Account ${maskAccountNumber(account.accountNumber)} changed to ${nextStatus}.`,
        severity: nextStatus === 'frozen' ? 'critical' : 'info',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({
          type: nextStatus === 'frozen' ? 'warning' : 'success',
          sound: nextStatus === 'frozen' ? 'warning' : 'security',
          title: nextStatus === 'frozen' ? 'Account frozen' : 'Account unfrozen',
          description: `${maskAccountNumber(account.accountNumber)} is now ${nextStatus}.`,
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to update account status.') };
      }
    },
    [currentUser, isAdminUser, accounts, pushToast]
  );

  const adminUpdateAccountLimit = useCallback(
    async (accountId: string, newLimit: number): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      const account = accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };
      if (!Number.isFinite(newLimit) || newLimit < 10000 || newLimit > 2500000) {
        return { ok: false, error: 'Limit must be between ₹10,000 and ₹25,00,000.' };
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'accounts', account.id), {
        dailyTransferLimit: newLimit,
        updatedAt: serverTimestamp(),
      });

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: account.userId,
        senderUserId: currentUser.id,
        category: 'account_activity',
        title: 'Daily Transfer Limit Updated',
        message: `Bank Administration updated the daily transfer limit for ${maskAccountNumber(account.accountNumber)} to ${formatINR(newLimit)}.`,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: 'LIMIT_ADJUSTED',
        target: account.accountNumber,
        details: `Set daily limit to ${formatINR(newLimit)}.`,
        severity: 'info',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({
          type: 'success',
          sound: 'admin',
          title: 'Daily limit updated',
          description: formatINR(newLimit),
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to update daily limit.') };
      }
    },
    [currentUser, isAdminUser, accounts, pushToast]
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

      const rounded = Math.round(amount * 100) / 100;
      const txId = generateTransactionId();
      const accountRef = doc(db, 'accounts', accountId);

      try {
        const result = await runTransaction(db, async (tx) => {
          const snap = await tx.get(accountRef);
          if (!snap.exists()) return { ok: false as const, error: 'Account not found.' };
          const account = mapAccountDoc(snap.id, snap.data() as Record<string, unknown>);
          if (type === 'debit' && rounded > account.balance) {
            return { ok: false as const, error: 'Debit adjustment cannot exceed current account balance.' };
          }

          const nextBalance =
            Math.round((type === 'credit' ? account.balance + rounded : account.balance - rounded) * 100) / 100;
          const cleanRemarks = remarks.trim() || `Manual adjustment by ${currentUser.fullName}`;

          tx.update(accountRef, {
            balance: nextBalance,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            accountId: account.id,
            userId: account.userId,
            senderUserId: currentUser.id,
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
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const ntfId = `ntf_${Date.now()}`;
          tx.set(doc(db, 'notifications', ntfId), {
            id: ntfId,
            userId: account.userId,
            senderUserId: currentUser.id,
            category: type === 'credit' ? 'money_received' : 'account_activity',
            title: `Account ${type === 'credit' ? 'Credit' : 'Debit'} Adjustment`,
            message: `${formatINR(rounded)} ${type === 'credit' ? 'credited to' : 'debited from'} ${maskAccountNumber(account.accountNumber)} (${cleanRemarks}).`,
            read: false,
            relatedTransactionId: txId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const audId = `aud_${Date.now()}`;
          tx.set(doc(db, 'auditLogs', audId), {
            id: audId,
            actorId: currentUser.id,
            actorName: currentUser.fullName,
            actorRole: 'admin',
            action: type === 'credit' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
            target: account.accountNumber,
            details: `Posted ${type} adjustment of ${formatINR(rounded)} (${cleanRemarks}).`,
            severity: 'warning',
            createdAt: serverTimestamp(),
          });

          const createdTx: Transaction = {
            id: txId,
            accountId: account.id,
            userId: account.userId,
            senderUserId: currentUser.id,
            timestamp: new Date().toISOString(),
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

          return { ok: true as const, data: createdTx, accountNumber: account.accountNumber };
        });

        if (!result.ok) {
          return { ok: false, error: result.error };
        }

        pushToast({
          type: 'success',
          sound: type === 'credit' ? 'deposit' : 'withdraw',
          title: 'Ledger adjustment posted',
          description: `${type === 'credit' ? '+' : '-'}${formatINR(rounded)} on ${maskAccountNumber(result.accountNumber)}.`,
        });
        return { ok: true, data: result.data };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Adjustment failed.') };
      }
    },
    [currentUser, isAdminUser, pushToast]
  );

  const adminToggleFlagTransaction = useCallback(
    async (txId: string) => {
      if (!currentUser || !isAdminUser) return;
      const target = transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextFlag = !target.flagged;

      const batch = writeBatch(db);
      batch.update(doc(db, 'transactions', txId), {
        flagged: nextFlag,
        updatedAt: serverTimestamp(),
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: nextFlag ? 'TX_FLAGGED' : 'TX_CLEARED',
        target: txId,
        details: nextFlag
          ? `Flagged transaction ${txId} (${formatINR(target.amount)}) for compliance review.`
          : `Cleared compliance review flag on transaction ${txId}.`,
        severity: nextFlag ? 'warning' : 'info',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({
          type: nextFlag ? 'warning' : 'success',
          sound: nextFlag ? 'warning' : 'security',
          title: nextFlag ? 'Transaction flagged for review' : 'Review flag cleared',
          description: txId,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
      }
    },
    [currentUser, isAdminUser, transactions, pushToast]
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
          ? users.filter((u) => u.role === 'customer' || u.id === currentUser.id)
          : users.filter((u) => u.id === input.targetUserId);

      if (recipients.length === 0) return { ok: false, error: 'No matching recipients found.' };

      const batch = writeBatch(db);
      recipients.forEach((user, idx) => {
        const ntfId = `ntf_${Date.now()}_${idx}`;
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          userId: user.id,
          senderUserId: currentUser.id,
          category: input.category,
          title: input.title.trim(),
          message: input.message.trim(),
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const audId = `aud_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', audId), {
        id: audId,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: 'NOTIFICATION_DISPATCHED',
        target: input.targetUserId === 'ALL' ? `All Users (${recipients.length})` : recipients[0].fullName,
        details: `Sent "${input.title.trim()}" notification.`,
        severity: 'info',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({
          type: 'success',
          sound: 'admin',
          title: 'Notification dispatched',
          description: `Delivered to ${recipients.length} recipient${recipients.length > 1 ? 's' : ''}.`,
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to dispatch notification.') };
      }
    },
    [currentUser, isAdminUser, users, pushToast]
  );

  const adminUpdateTicketStatus = useCallback(
    async (ticketId: string, status: SupportTicket['status']) => {
      if (!currentUser || !isAdminUser) return;
      const ticket = supportTickets.find((t) => t.id === ticketId);
      if (!ticket) return;

      const batch = writeBatch(db);
      batch.update(doc(db, 'supportTickets', ticketId), {
        status,
        updatedAt: serverTimestamp(),
      });

      const ntfId = `ntf_${Date.now()}`;
      batch.set(doc(db, 'notifications', ntfId), {
        id: ntfId,
        userId: ticket.userId,
        senderUserId: currentUser.id,
        category: 'account_activity',
        title: `Support Case ${ticket.id} Updated`,
        message: `Your support request "${ticket.subject}" is now marked as ${status.replace('_', ' ')}.`,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast({
          type: 'success',
          sound: 'support',
          title: `Ticket ${ticketId} marked ${status.replace('_', ' ')}`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `supportTickets/${ticketId}`);
      }
    },
    [currentUser, isAdminUser, supportTickets, pushToast]
  );

  const adminUpdateSystemSettings = useCallback(
    async (updates: {
      defaultDailyLimit: number;
      maxSingleTransfer: number;
      maintenanceBanner: string;
      allowNewRegistrations: boolean;
    }): Promise<ActionResult> => {
      if (!currentUser || !isAdminUser) return { ok: false, error: 'Administrator privileges required.' };
      try {
        await setDoc(doc(db, 'systemSettings', 'global'), {
          id: 'global',
          defaultDailyLimit: updates.defaultDailyLimit,
          maxSingleTransfer: updates.maxSingleTransfer,
          maintenanceBanner: updates.maintenanceBanner.trim(),
          allowNewRegistrations: updates.allowNewRegistrations,
          updatedBy: currentUser.fullName,
          updatedAt: serverTimestamp(),
        });
        pushToast({
          type: 'success',
          sound: 'admin',
          title: 'Admin settings saved',
          description: 'Global system settings updated in cloud database.',
        });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatPermissionOrGenericError(error, 'Failed to save system settings.') };
      }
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
