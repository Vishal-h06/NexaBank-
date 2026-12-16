import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
import { db, testFirestoreConnection } from '../lib/firebase';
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
    timestamp: toIso(data.createdAt ?? data.timestamp),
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

const DEFAULT_PRIMARY_USER_ID = 'nexabank_primary_user';

export const BankingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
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

  // Admin Console remains accessible directly via workspace switcher without login gates
  const isAdminUser = true;

  const ensureWorkspaceUser = useCallback(async (): Promise<User> => {
    const primaryRef = doc(db, 'users', DEFAULT_PRIMARY_USER_ID);

    let primarySnap;
    try {
      primarySnap = await getDoc(primaryRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${DEFAULT_PRIMARY_USER_ID}`);
    }

    if (primarySnap.exists()) {
      const existingData = primarySnap.data() as Record<string, unknown>;
      const mapped = mapUserDoc(primarySnap.id, existingData);
      const isPlaceholderProfile =
        mapped.fullName === 'NexaBank Member' &&
        mapped.address === 'Registered NexaBank Address';
      const missingKycFields =
        !mapped.panNumber || !mapped.aadhaarLast4 || !mapped.nomineeName || !mapped.occupation;

      if (isPlaceholderProfile || missingKycFields) {
        try {
          const enrichedBatch = writeBatch(db);
          const profilePatch: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (isPlaceholderProfile) {
            profilePatch.fullName = 'Aarav Deshmukh';
            profilePatch.email = 'aarav.deshmukh@nexabank.in';
            profilePatch.phone = '+91 98204 71290';
            profilePatch.address = 'Flat 1402, Sea Breeze Towers, Prabhadevi';
            profilePatch.city = 'Mumbai, Maharashtra 400025';
          }
          if (!mapped.panNumber) profilePatch.panNumber = 'ABCPD4829F';
          if (!mapped.aadhaarLast4) profilePatch.aadhaarLast4 = '7842';
          if (!mapped.dateOfBirth) profilePatch.dateOfBirth = '1994-08-19';
          if (!mapped.occupation) profilePatch.occupation = 'Senior Product Architect';
          if (!mapped.nomineeName) profilePatch.nomineeName = 'Meera Deshmukh';
          if (!mapped.nomineeRelation) profilePatch.nomineeRelation = 'Spouse';
          if (!mapped.kycStatus) profilePatch.kycStatus = 'verified';
          if (!mapped.accountTier) profilePatch.accountTier = 'Imperia';

          enrichedBatch.update(primaryRef, profilePatch);
          if (isPlaceholderProfile) {
            const primaryAccSnap = await getDoc(doc(db, 'accounts', 'acc_nexabank_primary'));
            if (primaryAccSnap.exists()) {
              const accData = primaryAccSnap.data() as Record<string, unknown>;
              if (accData.branchName === 'NexaBank Digital Central Branch') {
                enrichedBatch.update(doc(db, 'accounts', 'acc_nexabank_primary'), {
                  branchName: 'Nariman Point Flagship Branch, Mumbai',
                  updatedAt: serverTimestamp(),
                });
              }
              const acctNum = String(accData.accountNumber ?? '');
              if (acctNum) {
                enrichedBatch.update(doc(db, 'accountDirectory', acctNum), {
                  ownerName: 'Aarav Deshmukh',
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
          await enrichedBatch.commit();
          return {
            ...mapped,
            ...(isPlaceholderProfile
              ? {
                  fullName: 'Aarav Deshmukh',
                  email: 'aarav.deshmukh@nexabank.in',
                  phone: '+91 98204 71290',
                  address: 'Flat 1402, Sea Breeze Towers, Prabhadevi',
                  city: 'Mumbai, Maharashtra 400025',
                }
              : {}),
            panNumber: mapped.panNumber ?? 'ABCPD4829F',
            aadhaarLast4: mapped.aadhaarLast4 ?? '7842',
            dateOfBirth: mapped.dateOfBirth ?? '1994-08-19',
            occupation: mapped.occupation ?? 'Senior Product Architect',
            nomineeName: mapped.nomineeName ?? 'Meera Deshmukh',
            nomineeRelation: mapped.nomineeRelation ?? 'Spouse',
            kycStatus: mapped.kycStatus ?? 'verified',
            accountTier: mapped.accountTier ?? 'Imperia',
          };
        } catch {
          return mapped;
        }
      }
      return mapped;
    }

    // Preserve any existing customer profile in Firestore before creating a default workspace user
    try {
      const existingCustomers = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'customer'), limit(1))
      );
      if (!existingCustomers.empty) {
        const firstDoc = existingCustomers.docs[0];
        return mapUserDoc(firstDoc.id, firstDoc.data() as Record<string, unknown>);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }

    // Fresh workspace bootstrap (atomic transaction so concurrent tabs never duplicate initial records)
    const fullName = 'Aarav Deshmukh';
    const email = 'aarav.deshmukh@nexabank.in';
    const phone = '+91 98204 71290';
    const address = 'Flat 1402, Sea Breeze Towers, Prabhadevi';
    const city = 'Mumbai, Maharashtra 400025';
    const accountType: AccountType = 'Savings Advantage';
    const customerId = 'CIF-8860001';
    const panNumber = 'ABCPD4829F';
    const aadhaarLast4 = '7842';
    const dateOfBirth = '1994-08-19';
    const occupation = 'Senior Product Architect';
    const nomineeName = 'Meera Deshmukh';
    const nomineeRelation = 'Spouse';
    const accountId = 'acc_nexabank_primary';
    const accountNumber = generateAccountNumber([]);
    const openingBalance = 25000;
    const txId = 'TXN_OPENING_PRIMARY';
    const ntfId = 'ntf_welcome_primary';
    const audId = 'aud_register_primary';

    try {
      const provisioned = await runTransaction(db, async (tx) => {
        const checkSnap = await tx.get(primaryRef);
        if (checkSnap.exists()) {
          return mapUserDoc(checkSnap.id, checkSnap.data() as Record<string, unknown>);
        }

        tx.set(primaryRef, {
          id: DEFAULT_PRIMARY_USER_ID,
          fullName,
          email,
          phone,
          address,
          city,
          role: 'customer',
          status: 'active',
          twoFactorEnabled: true,
          loginAlertsEnabled: true,
          emailNotificationsEnabled: true,
          customerId,
          panNumber,
          aadhaarLast4,
          dateOfBirth,
          occupation,
          nomineeName,
          nomineeRelation,
          kycStatus: 'verified',
          accountTier: 'Imperia',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });

        tx.set(doc(db, 'accounts', accountId), {
          id: accountId,
          userId: DEFAULT_PRIMARY_USER_ID,
          accountNumber,
          ifscCode: 'NEXA0001042',
          branchName: 'Nariman Point Flagship Branch, Mumbai',
          accountType,
          balance: openingBalance,
          dailyTransferLimit: 200000,
          status: 'active',
          openedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'accountDirectory', accountNumber), {
          accountNumber,
          accountId,
          userId: DEFAULT_PRIMARY_USER_ID,
          ownerName: fullName,
          ifscCode: 'NEXA0001042',
          status: 'active',
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'transactions', txId), {
          id: txId,
          accountId,
          userId: DEFAULT_PRIMARY_USER_ID,
          senderUserId: DEFAULT_PRIMARY_USER_ID,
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
          remarks: 'Initial Savings Advantage opening credit (Nariman Point Branch)',
          flagged: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          userId: DEFAULT_PRIMARY_USER_ID,
          senderUserId: DEFAULT_PRIMARY_USER_ID,
          category: 'account_activity',
          title: 'Welcome to NexaBank India',
          message: `Your ${accountType} (${maskAccountNumber(accountNumber)}) at Nariman Point Branch is active with ${formatINR(openingBalance)} opening balance.`,
          read: false,
          relatedTransactionId: txId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'auditLogs', audId), {
          id: audId,
          actorId: DEFAULT_PRIMARY_USER_ID,
          actorName: fullName,
          actorRole: 'customer',
          action: 'WORKSPACE_INITIALIZED',
          target: accountNumber,
          details: `Initialized primary workspace account ${maskAccountNumber(accountNumber)} with opening balance ${formatINR(openingBalance)}.`,
          severity: 'info',
          createdAt: serverTimestamp(),
        });

        const nowIso = new Date().toISOString();
        return {
          id: DEFAULT_PRIMARY_USER_ID,
          fullName,
          email,
          phone,
          address,
          city,
          role: 'customer' as const,
          status: 'active' as const,
          createdAt: nowIso,
          lastLoginAt: nowIso,
          twoFactorEnabled: true,
          loginAlertsEnabled: true,
          emailNotificationsEnabled: true,
          customerId,
          panNumber,
          aadhaarLast4,
          dateOfBirth,
          occupation,
          nomineeName,
          nomineeRelation,
          kycStatus: 'verified' as const,
          accountTier: 'Imperia' as const,
        };
      });

      return provisioned;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${DEFAULT_PRIMARY_USER_ID}`);
    }
  }, []);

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

  // Load workspace directly from Firestore on mount (no login required)
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      setLoading(true);
      setWorkspaceError(null);
      try {
        const profile = await ensureWorkspaceUser();
        if (!active) return;
        setCurrentUser(profile);
        void ensureIndianCustomerDirectory(profile.id);
      } catch (error) {
        if (!active) return;
        console.error('Failed to load NexaBank workspace:', error);
        setWorkspaceError(
          formatPermissionOrGenericError(error, 'Could not connect to NexaBank cloud database.')
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [ensureWorkspaceUser, ensureIndianCustomerDirectory]);

  // Real-time Firestore subscriptions for Customer Dashboard & Admin Console
  useEffect(() => {
    if (loading || !currentUser) return;

    const uid = currentUser.id;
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

    // 3. Beneficiaries for the active workspace profile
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

    // 4. Bank-wide collections for transfers & Admin Console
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

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'accounts'), limit(150)),
        (snap) => {
          setAccounts(snap.docs.map((d) => mapAccountDoc(d.id, d.data() as Record<string, unknown>)));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'accounts');
        }
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'transactions'), limit(200)),
        (snap) => {
          setRawTransactions(snap.docs.map((d) => mapTransactionDoc(d.id, d.data() as Record<string, unknown>)));
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'transactions');
        }
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'notifications'), limit(150)),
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

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'supportTickets'), limit(100)),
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
  }, [loading, currentUser?.id, pushToast]);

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
      if (!currentUser) return { ok: false, error: 'Workspace profile is initializing. Please try again.' };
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
      lookupInternalAccount,
      executeTransfer,
      simulateDeposit,
      simulateWithdrawal,
      addBeneficiary,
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
      lookupInternalAccount,
      executeTransfer,
      simulateDeposit,
      simulateWithdrawal,
      addBeneficiary,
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
