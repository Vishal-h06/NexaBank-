import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createSeedStore, STORAGE_KEY, STORE_VERSION } from '../data/seedData';
import {
  AccountType,
  AuditLog,
  BankAccount,
  BankingStore,
  BankNotification,
  Beneficiary,
  NotificationCategory,
  SupportTicket,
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
}

interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  city: string;
  accountType: AccountType;
}

interface BankingContextValue {
  store: BankingStore;
  currentUser: User | null;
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

  // Auth
  login: (email: string, password: string) => ActionResult<User>;
  register: (input: RegisterInput) => ActionResult<User>;
  logout: () => void;

  // Banking operations
  lookupInternalAccount: (accountNumber: string) => { account: BankAccount; owner: User } | null;
  executeTransfer: (input: TransferInput) => ActionResult<Transaction>;
  simulateDeposit: (accountId: string, amount: number, remarks: string) => ActionResult<Transaction>;
  simulateWithdrawal: (accountId: string, amount: number, remarks: string) => ActionResult<Transaction>;

  // Beneficiaries
  addBeneficiary: (data: {
    name: string;
    nickname: string;
    accountNumber: string;
    ifscCode: string;
    bankName: string;
  }) => ActionResult<Beneficiary>;
  removeBeneficiary: (beneficiaryId: string) => void;
  toggleBeneficiaryFavorite: (beneficiaryId: string) => void;

  // Notifications
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  deleteNotification: (notificationId: string) => void;

  // Profile & Settings
  updateProfile: (updates: { fullName: string; phone: string; address: string; city: string }) => ActionResult;
  updateSecuritySettings: (updates: {
    newPassword?: string;
    twoFactorEnabled?: boolean;
    loginAlertsEnabled?: boolean;
    emailNotificationsEnabled?: boolean;
    accountIdForLimit?: string;
    newDailyLimit?: number;
  }) => ActionResult;
  submitSupportTicket: (subject: string, category: string, message: string) => ActionResult<SupportTicket>;
  resetDemoData: () => void;

  // Admin operations
  adminToggleUserStatus: (userId: string) => ActionResult;
  adminCreateCustomer: (input: {
    fullName: string;
    email: string;
    phone: string;
    city: string;
    accountType: AccountType;
    openingBalance: number;
  }) => ActionResult<User>;
  adminToggleAccountFreeze: (accountId: string) => ActionResult;
  adminUpdateAccountLimit: (accountId: string, newLimit: number) => ActionResult;
  adminPostAdjustment: (
    accountId: string,
    type: 'credit' | 'debit',
    amount: number,
    remarks: string
  ) => ActionResult<Transaction>;
  adminToggleFlagTransaction: (txId: string) => void;
  adminSendNotification: (input: {
    targetUserId: string | 'ALL';
    category: NotificationCategory;
    title: string;
    message: string;
  }) => ActionResult;
  adminUpdateTicketStatus: (ticketId: string, status: SupportTicket['status']) => void;
}

const BankingContext = createContext<BankingContextValue | null>(null);

function loadInitialStore(): BankingStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedStore();
    const parsed = JSON.parse(raw) as BankingStore;
    if (
      !parsed ||
      parsed.version !== STORE_VERSION ||
      !Array.isArray(parsed.users) ||
      !Array.isArray(parsed.accounts) ||
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.beneficiaries) ||
      !Array.isArray(parsed.notifications) ||
      !Array.isArray(parsed.auditLogs) ||
      !Array.isArray(parsed.supportTickets)
    ) {
      return createSeedStore();
    }
    return parsed;
  } catch {
    return createSeedStore();
  }
}

export const BankingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [store, setStore] = useState<BankingStore>(loadInitialStore);
  const [selectedReceiptTx, setSelectedReceiptTx] = useState<Transaction | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(isNotificationSoundEnabled);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore quota errors in restricted sandboxes
    }
  }, [store]);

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

  const currentUser = useMemo(
    () => store.users.find((u) => u.id === store.sessionUserId) ?? null,
    [store.users, store.sessionUserId]
  );

  const userAccounts = useMemo(
    () => (currentUser ? store.accounts.filter((a) => a.userId === currentUser.id) : []),
    [store.accounts, currentUser]
  );

  const userTransactions = useMemo(
    () =>
      currentUser
        ? store.transactions
            .filter((t) => t.userId === currentUser.id)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        : [],
    [store.transactions, currentUser]
  );

  const userBeneficiaries = useMemo(
    () => (currentUser ? store.beneficiaries.filter((b) => b.userId === currentUser.id) : []),
    [store.beneficiaries, currentUser]
  );

  const userNotifications = useMemo(
    () =>
      currentUser
        ? store.notifications
            .filter((n) => n.userId === currentUser.id)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        : [],
    [store.notifications, currentUser]
  );

  const unreadNotificationCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const login = useCallback(
    (email: string, password: string): ActionResult<User> => {
      const normalized = email.trim().toLowerCase();
      const user = store.users.find((u) => u.email.toLowerCase() === normalized);
      if (!user || user.password !== password) {
        return { ok: false, error: 'Invalid email address or password. Please verify your credentials.' };
      }
      if (user.status === 'suspended') {
        return {
          ok: false,
          error: 'This account has been suspended by Bank Administration. Contact NexaBank support.',
        };
      }

      const nowIso = new Date().toISOString();
      const newAudit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: user.role === 'admin' ? 'ADMIN_LOGIN' : 'USER_LOGIN',
        target: user.customerId,
        details: `Signed in via NexaBank Web Portal (${user.email}).`,
        timestamp: nowIso,
        severity: 'info',
      };

      const loginNotification: BankNotification | null =
        user.role === 'customer' && user.loginAlertsEnabled
          ? {
              id: `ntf_${Date.now()}`,
              userId: user.id,
              category: 'security',
              title: 'Portal Sign-In Detected',
              message: `New session started for ${user.fullName} on NexaBank Web Portal.`,
              timestamp: nowIso,
              read: false,
            }
          : null;

      setStore((prev) => ({
        ...prev,
        sessionUserId: user.id,
        users: prev.users.map((u) => (u.id === user.id ? { ...u, lastLoginAt: nowIso } : u)),
        auditLogs: [newAudit, ...prev.auditLogs],
        notifications: loginNotification ? [loginNotification, ...prev.notifications] : prev.notifications,
      }));

      pushToast({
        type: 'success',
        sound: 'login',
        title: `Welcome back, ${user.fullName.split(' ')[0]}`,
        description: user.role === 'admin' ? 'Administrative Console session active.' : 'Internet banking session secured.',
      });
      return { ok: true, data: user };
    },
    [store.users, pushToast]
  );

  const register = useCallback(
    (input: RegisterInput): ActionResult<User> => {
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || input.fullName.trim().length < 2) {
        return { ok: false, error: 'Please enter your full legal name.' };
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'Please enter a valid email address.' };
      }
      if (input.password.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters long.' };
      }
      if (store.users.some((u) => u.email.toLowerCase() === email)) {
        return { ok: false, error: 'An account with this email address already exists.' };
      }

      const nowIso = new Date().toISOString();
      const userId = `usr_${Date.now()}`;
      const accountId = `acc_${Date.now()}`;
      const existingAccNums = store.accounts.map((a) => a.accountNumber);
      const accountNumber = generateAccountNumber(existingAccNums);
      const openingBalance = 25000;

      const newUser: User = {
        id: userId,
        fullName: input.fullName.trim(),
        email,
        password: input.password,
        phone: input.phone.trim() || '+91 98000 00000',
        address: 'Registered Demo Address',
        city: input.city.trim() || 'Mumbai, Maharashtra',
        role: 'customer',
        status: 'active',
        createdAt: nowIso,
        lastLoginAt: nowIso,
        twoFactorEnabled: true,
        loginAlertsEnabled: true,
        emailNotificationsEnabled: true,
        customerId: `CIF-${Math.floor(8860000 + Math.random() * 90000)}`,
      };

      const newAccount: BankAccount = {
        id: accountId,
        userId,
        accountNumber,
        ifscCode: 'NEXA0001042',
        branchName: 'NexaBank Digital Central Branch',
        accountType: input.accountType,
        balance: openingBalance,
        dailyTransferLimit: 200000,
        status: 'active',
        openedAt: nowIso,
      };

      const openingTx: Transaction = {
        id: generateTransactionId(),
        accountId,
        userId,
        timestamp: nowIso,
        description: 'Educational Demo Opening Balance Credit',
        counterpartyName: 'NexaBank Demo Treasury',
        counterpartyAccount: '409200000001',
        counterpartyIfsc: 'NEXA0001042',
        rail: 'DEPOSIT',
        category: 'Cash Deposit',
        type: 'credit',
        amount: openingBalance,
        balanceAfter: openingBalance,
        status: 'completed',
        remarks: 'Simulated initial deposit for educational account',
      };

      const welcomeNotif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId,
        category: 'account_activity',
        title: 'NexaBank Account Provisioned',
        message: `Your ${input.accountType} (${maskAccountNumber(accountNumber)}) is active with a simulated opening balance of ${formatINR(openingBalance)}.`,
        timestamp: nowIso,
        read: false,
        relatedTransactionId: openingTx.id,
      };

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: userId,
        actorName: newUser.fullName,
        actorRole: 'customer',
        action: 'CUSTOMER_REGISTERED',
        target: accountNumber,
        details: `Registered new demo customer account (${input.accountType}).`,
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        sessionUserId: userId,
        users: [...prev.users, newUser],
        accounts: [...prev.accounts, newAccount],
        transactions: [openingTx, ...prev.transactions],
        notifications: [welcomeNotif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: 'login',
        title: 'Account created successfully',
        description: `Account ${maskAccountNumber(accountNumber)} funded with ${formatINR(openingBalance)} demo balance.`,
      });

      return { ok: true, data: newUser };
    },
    [store.users, store.accounts, pushToast]
  );

  const logout = useCallback(() => {
    setSelectedReceiptTx(null);
    setStore((prev) => ({ ...prev, sessionUserId: null }));
    pushToast({
      type: 'info',
      sound: 'logout',
      title: 'Signed out',
      description: 'Your NexaBank session has been closed.',
    });
  }, [pushToast]);

  const lookupInternalAccount = useCallback(
    (accountNumber: string) => {
      const cleaned = accountNumber.replace(/\D/g, '');
      if (cleaned.length < 8) return null;
      const account = store.accounts.find((a) => a.accountNumber === cleaned);
      if (!account) return null;
      const owner = store.users.find((u) => u.id === account.userId);
      if (!owner) return null;
      return { account, owner };
    },
    [store.accounts, store.users]
  );

  const executeTransfer = useCallback(
    (input: TransferInput): ActionResult<Transaction> => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };

      const sourceAccount = store.accounts.find(
        (a) => a.id === input.fromAccountId && a.userId === currentUser.id
      );
      if (!sourceAccount) return { ok: false, error: 'Source account not found.' };

      const cleanedAcct = input.recipientAccountNumber.replace(/\D/g, '');
      const normalizedIfsc = input.recipientIfsc.trim().toUpperCase();
      const amount = Math.round(input.amount * 100) / 100;

      if (cleanedAcct.length < 9 || cleanedAcct.length > 18) {
        return { ok: false, error: 'Enter a valid recipient account number (9–18 digits).' };
      }
      if (!validateIFSC(normalizedIfsc)) {
        return { ok: false, error: 'Invalid IFSC code format (e.g., NEXA0001042 or HDFC0000240).' };
      }
      if (cleanedAcct === sourceAccount.accountNumber) {
        return { ok: false, error: 'Source and destination account numbers cannot be identical.' };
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

      const nowIso = new Date().toISOString();
      const txId = generateTransactionId();

      // Check frozen account or insufficient balance -> log a real failed transaction alert!
      if (sourceAccount.status === 'frozen') {
        const failedTx: Transaction = {
          id: txId,
          accountId: sourceAccount.id,
          userId: currentUser.id,
          timestamp: nowIso,
          description: `Transfer to ${input.recipientName.trim()} (Blocked)`,
          counterpartyName: input.recipientName.trim(),
          counterpartyAccount: cleanedAcct,
          counterpartyIfsc: normalizedIfsc,
          rail: input.rail,
          category: input.category,
          type: 'debit',
          amount,
          balanceAfter: sourceAccount.balance,
          status: 'failed',
          remarks: 'Account is currently frozen by Bank Administration.',
        };
        const failedNotif: BankNotification = {
          id: `ntf_${Date.now()}`,
          userId: currentUser.id,
          category: 'transaction_failed',
          title: 'Transfer Declined – Account Frozen',
          message: `Attempted transfer of ${formatINR(amount)} to ${input.recipientName.trim()} failed because account ${maskAccountNumber(sourceAccount.accountNumber)} is frozen.`,
          timestamp: nowIso,
          read: false,
          relatedTransactionId: txId,
        };
        setStore((prev) => ({
          ...prev,
          transactions: [failedTx, ...prev.transactions],
          notifications: [failedNotif, ...prev.notifications],
        }));
        pushToast({
          type: 'error',
          sound: 'error',
          title: 'Transfer declined',
          description: `Account ${maskAccountNumber(sourceAccount.accountNumber)} is frozen.`,
        });
        return {
          ok: false,
          error: 'This account is frozen. Transfers are temporarily restricted; contact Bank Administration.',
        };
      }

      if (amount > sourceAccount.dailyTransferLimit) {
        return {
          ok: false,
          error: `Amount exceeds your daily transfer limit of ${formatINR(sourceAccount.dailyTransferLimit)}.`,
        };
      }

      if (amount > sourceAccount.balance) {
        const failedTx: Transaction = {
          id: txId,
          accountId: sourceAccount.id,
          userId: currentUser.id,
          timestamp: nowIso,
          description: `Transfer to ${input.recipientName.trim()} (Insufficient Funds)`,
          counterpartyName: input.recipientName.trim(),
          counterpartyAccount: cleanedAcct,
          counterpartyIfsc: normalizedIfsc,
          rail: input.rail,
          category: input.category,
          type: 'debit',
          amount,
          balanceAfter: sourceAccount.balance,
          status: 'failed',
          remarks: 'Declined due to insufficient available balance.',
        };
        const failedNotif: BankNotification = {
          id: `ntf_${Date.now()}`,
          userId: currentUser.id,
          category: 'transaction_failed',
          title: 'Transfer Failed – Insufficient Funds',
          message: `Your transfer of ${formatINR(amount)} to ${input.recipientName.trim()} could not be processed. Available balance: ${formatINR(sourceAccount.balance)}.`,
          timestamp: nowIso,
          read: false,
          relatedTransactionId: txId,
        };
        setStore((prev) => ({
          ...prev,
          transactions: [failedTx, ...prev.transactions],
          notifications: [failedNotif, ...prev.notifications],
        }));
        pushToast({
          type: 'error',
          sound: 'error',
          title: 'Transfer failed',
          description: `Insufficient balance in ${sourceAccount.accountType}.`,
        });
        return {
          ok: false,
          error: `Insufficient available balance (${formatINR(sourceAccount.balance)}). A failed transaction alert has been recorded.`,
        };
      }

      // Check if recipient is another registered NexaBank account
      const internalTarget = store.accounts.find((a) => a.accountNumber === cleanedAcct);
      const internalOwner = internalTarget
        ? store.users.find((u) => u.id === internalTarget.userId)
        : null;

      if (internalTarget && internalTarget.status === 'frozen') {
        return { ok: false, error: 'The recipient NexaBank account is currently frozen and cannot accept transfers.' };
      }

      const recipientDisplayName = internalOwner ? internalOwner.fullName : input.recipientName.trim();
      const senderNextBalance = Math.round((sourceAccount.balance - amount) * 100) / 100;

      const debitTx: Transaction = {
        id: txId,
        accountId: sourceAccount.id,
        userId: currentUser.id,
        timestamp: nowIso,
        description: `Transfer to ${recipientDisplayName}`,
        counterpartyName: recipientDisplayName,
        counterpartyAccount: cleanedAcct,
        counterpartyIfsc: internalTarget ? internalTarget.ifscCode : normalizedIfsc,
        rail: input.rail,
        category: input.category,
        type: 'debit',
        amount,
        balanceAfter: senderNextBalance,
        status: 'completed',
        remarks: input.remarks.trim() || `${input.rail} fund transfer`,
        flagged: amount >= 100000,
      };

      const newTransactions: Transaction[] = [debitTx];
      const newNotifications: BankNotification[] = [
        {
          id: `ntf_${Date.now()}_s`,
          userId: currentUser.id,
          category: 'transfer_success',
          title: 'Fund Transfer Successful',
          message: `${formatINR(amount)} transferred to ${recipientDisplayName} via ${input.rail} (Ref: ${txId}). New balance: ${formatINR(senderNextBalance)}.`,
          timestamp: nowIso,
          read: false,
          relatedTransactionId: txId,
        },
      ];

      let receiverNextBalance = 0;
      if (internalTarget && internalOwner) {
        receiverNextBalance = Math.round((internalTarget.balance + amount) * 100) / 100;
        const creditTxId = `${txId}C`;
        const creditTx: Transaction = {
          id: creditTxId,
          accountId: internalTarget.id,
          userId: internalOwner.id,
          timestamp: nowIso,
          description: `Received from ${currentUser.fullName}`,
          counterpartyName: currentUser.fullName,
          counterpartyAccount: sourceAccount.accountNumber,
          counterpartyIfsc: sourceAccount.ifscCode,
          rail: input.rail,
          category: 'Fund Transfer',
          type: 'credit',
          amount,
          balanceAfter: receiverNextBalance,
          status: 'completed',
          remarks: input.remarks.trim() || `${input.rail} transfer received`,
        };
        newTransactions.push(creditTx);
        newNotifications.push({
          id: `ntf_${Date.now()}_r`,
          userId: internalOwner.id,
          category: 'money_received',
          title: 'Money Received',
          message: `${formatINR(amount)} credited to account ${maskAccountNumber(internalTarget.accountNumber)} from ${currentUser.fullName} via ${input.rail}.`,
          timestamp: nowIso,
          read: false,
          relatedTransactionId: creditTxId,
        });
      }

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        action: internalTarget ? 'INTERNAL_TRANSFER' : 'EXTERNAL_TRANSFER',
        target: txId,
        details: `${input.rail} transfer of ${formatINR(amount)} to ${recipientDisplayName} (${maskAccountNumber(cleanedAcct)}).`,
        timestamp: nowIso,
        severity: amount >= 100000 ? 'warning' : 'info',
      };

      const shouldSaveBeneficiary =
        input.saveBeneficiary &&
        !store.beneficiaries.some(
          (b) => b.userId === currentUser.id && b.accountNumber === cleanedAcct
        );

      const newBen: Beneficiary | null = shouldSaveBeneficiary
        ? {
            id: `ben_${Date.now()}`,
            userId: currentUser.id,
            name: recipientDisplayName,
            nickname: recipientDisplayName.split(' ')[0],
            accountNumber: cleanedAcct,
            ifscCode: internalTarget ? internalTarget.ifscCode : normalizedIfsc,
            bankName: internalTarget ? 'NexaBank India' : input.beneficiaryBankName?.trim() || 'External Bank',
            isFavorite: false,
            addedAt: nowIso,
          }
        : null;

      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((acc) => {
          if (acc.id === sourceAccount.id) return { ...acc, balance: senderNextBalance };
          if (internalTarget && acc.id === internalTarget.id) return { ...acc, balance: receiverNextBalance };
          return acc;
        }),
        transactions: [...newTransactions, ...prev.transactions],
        notifications: [...newNotifications, ...prev.notifications],
        beneficiaries: newBen ? [newBen, ...prev.beneficiaries] : prev.beneficiaries,
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: 'transfer',
        title: 'Transfer completed',
        description: `${formatINR(amount)} sent to ${recipientDisplayName} (${txId}).`,
      });

      return { ok: true, data: debitTx };
    },
    [currentUser, store.accounts, store.users, store.beneficiaries, pushToast]
  );

  const simulateDeposit = useCallback(
    (accountId: string, amount: number, remarks: string): ActionResult<Transaction> => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };
      const account = store.accounts.find((a) => a.id === accountId && a.userId === currentUser.id);
      if (!account) return { ok: false, error: 'Account not found.' };
      if (account.status === 'frozen') return { ok: false, error: 'Frozen accounts cannot process deposits.' };
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
        return { ok: false, error: 'Enter a simulated deposit between ₹1.00 and ₹10,00,000.00.' };
      }

      const rounded = Math.round(amount * 100) / 100;
      const nextBalance = Math.round((account.balance + rounded) * 100) / 100;
      const nowIso = new Date().toISOString();
      const txId = generateTransactionId();

      const tx: Transaction = {
        id: txId,
        accountId: account.id,
        userId: currentUser.id,
        timestamp: nowIso,
        description: 'Simulated Branch / Cash Deposit',
        counterpartyName: 'Self Deposit (Demo)',
        counterpartyAccount: account.accountNumber,
        counterpartyIfsc: account.ifscCode,
        rail: 'DEPOSIT',
        category: 'Cash Deposit',
        type: 'credit',
        amount: rounded,
        balanceAfter: nextBalance,
        status: 'completed',
        remarks: remarks.trim() || 'Simulated educational deposit',
      };

      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: currentUser.id,
        category: 'money_received',
        title: 'Simulated Deposit Credited',
        message: `${formatINR(rounded)} credited to ${account.accountType} (${maskAccountNumber(account.accountNumber)}). Updated balance: ${formatINR(nextBalance)}.`,
        timestamp: nowIso,
        read: false,
        relatedTransactionId: txId,
      };

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        action: 'SIMULATED_DEPOSIT',
        target: maskAccountNumber(account.accountNumber),
        details: `Deposited ${formatINR(rounded)} (${remarks.trim() || 'Demo credit'}).`,
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, balance: nextBalance } : a)),
        transactions: [tx, ...prev.transactions],
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: 'deposit',
        title: 'Deposit credited',
        description: `${formatINR(rounded)} added to ${account.accountType}.`,
      });
      return { ok: true, data: tx };
    },
    [currentUser, store.accounts, pushToast]
  );

  const simulateWithdrawal = useCallback(
    (accountId: string, amount: number, remarks: string): ActionResult<Transaction> => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };
      const account = store.accounts.find((a) => a.id === accountId && a.userId === currentUser.id);
      if (!account) return { ok: false, error: 'Account not found.' };
      if (account.status === 'frozen') return { ok: false, error: 'Frozen accounts cannot process withdrawals.' };
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Enter a valid withdrawal amount greater than ₹0.00.' };
      }
      if (amount > account.balance) {
        return { ok: false, error: `Insufficient balance. Available: ${formatINR(account.balance)}.` };
      }

      const rounded = Math.round(amount * 100) / 100;
      const nextBalance = Math.round((account.balance - rounded) * 100) / 100;
      const nowIso = new Date().toISOString();
      const txId = generateTransactionId();

      const tx: Transaction = {
        id: txId,
        accountId: account.id,
        userId: currentUser.id,
        timestamp: nowIso,
        description: 'Simulated ATM / Cash Withdrawal',
        counterpartyName: 'NexaBank ATM Network (Demo)',
        counterpartyAccount: account.accountNumber,
        counterpartyIfsc: account.ifscCode,
        rail: 'WITHDRAWAL',
        category: 'Cash Withdrawal',
        type: 'debit',
        amount: rounded,
        balanceAfter: nextBalance,
        status: 'completed',
        remarks: remarks.trim() || 'Simulated educational withdrawal',
      };

      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: currentUser.id,
        category: 'account_activity',
        title: 'Cash Withdrawal Recorded',
        message: `${formatINR(rounded)} withdrawn from ${account.accountType} (${maskAccountNumber(account.accountNumber)}). Updated balance: ${formatINR(nextBalance)}.`,
        timestamp: nowIso,
        read: false,
        relatedTransactionId: txId,
      };

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        action: 'SIMULATED_WITHDRAWAL',
        target: maskAccountNumber(account.accountNumber),
        details: `Withdrew ${formatINR(rounded)} (${remarks.trim() || 'Demo debit'}).`,
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, balance: nextBalance } : a)),
        transactions: [tx, ...prev.transactions],
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: 'withdraw',
        title: 'Withdrawal processed',
        description: `${formatINR(rounded)} debited from ${account.accountType}.`,
      });
      return { ok: true, data: tx };
    },
    [currentUser, store.accounts, pushToast]
  );

  const addBeneficiary = useCallback(
    (data: {
      name: string;
      nickname: string;
      accountNumber: string;
      ifscCode: string;
      bankName: string;
    }): ActionResult<Beneficiary> => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };
      const cleanedAcct = data.accountNumber.replace(/\D/g, '');
      const normalizedIfsc = data.ifscCode.trim().toUpperCase();

      if (!data.name.trim()) return { ok: false, error: 'Beneficiary full name is required.' };
      if (cleanedAcct.length < 9 || cleanedAcct.length > 18) {
        return { ok: false, error: 'Account number must be 9 to 18 digits.' };
      }
      if (!validateIFSC(normalizedIfsc)) {
        return { ok: false, error: 'Enter a valid 11-character IFSC code.' };
      }
      if (store.beneficiaries.some((b) => b.userId === currentUser.id && b.accountNumber === cleanedAcct)) {
        return { ok: false, error: 'This account number is already saved in your beneficiaries.' };
      }

      const nowIso = new Date().toISOString();
      const ben: Beneficiary = {
        id: `ben_${Date.now()}`,
        userId: currentUser.id,
        name: data.name.trim(),
        nickname: data.nickname.trim() || data.name.trim(),
        accountNumber: cleanedAcct,
        ifscCode: normalizedIfsc,
        bankName: data.bankName.trim() || (normalizedIfsc.startsWith('NEXA') ? 'NexaBank India' : 'Partner Bank'),
        isFavorite: false,
        addedAt: nowIso,
      };

      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: currentUser.id,
        category: 'security',
        title: 'New Beneficiary Added',
        message: `${ben.name} (${maskAccountNumber(ben.accountNumber)}, ${ben.ifscCode}) was added to your payee list.`,
        timestamp: nowIso,
        read: false,
      };

      setStore((prev) => ({
        ...prev,
        beneficiaries: [ben, ...prev.beneficiaries],
        notifications: [notif, ...prev.notifications],
      }));

      pushToast({
        type: 'success',
        sound: 'beneficiary',
        title: 'Beneficiary saved',
        description: `${ben.name} is ready for transfers.`,
      });
      return { ok: true, data: ben };
    },
    [currentUser, store.beneficiaries, pushToast]
  );

  const removeBeneficiary = useCallback(
    (beneficiaryId: string) => {
      setStore((prev) => ({
        ...prev,
        beneficiaries: prev.beneficiaries.filter((b) => b.id !== beneficiaryId),
      }));
      pushToast({ type: 'info', sound: 'beneficiary', title: 'Beneficiary removed' });
    },
    [pushToast]
  );

  const toggleBeneficiaryFavorite = useCallback((beneficiaryId: string) => {
    setStore((prev) => ({
      ...prev,
      beneficiaries: prev.beneficiaries.map((b) =>
        b.id === beneficiaryId ? { ...b, isFavorite: !b.isFavorite } : b
      ),
    }));
  }, []);

  const markNotificationRead = useCallback((notificationId: string) => {
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === notificationId ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.userId === currentUser.id ? { ...n, read: true } : n
      ),
    }));
    pushToast({ type: 'info', title: 'All notifications marked as read' });
  }, [currentUser, pushToast]);

  const deleteNotification = useCallback((notificationId: string) => {
    setStore((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== notificationId),
    }));
  }, []);

  const updateProfile = useCallback(
    (updates: { fullName: string; phone: string; address: string; city: string }): ActionResult => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };
      if (!updates.fullName.trim()) return { ok: false, error: 'Full name cannot be empty.' };

      const nowIso = new Date().toISOString();
      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: currentUser.id,
        category: 'account_activity',
        title: 'Profile Information Updated',
        message: 'Your personal contact details on NexaBank have been updated.',
        timestamp: nowIso,
        read: false,
      };
      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: updates.fullName.trim(),
        actorRole: currentUser.role,
        action: 'PROFILE_UPDATED',
        target: currentUser.customerId,
        details: 'Updated profile contact details.',
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                fullName: updates.fullName.trim(),
                phone: updates.phone.trim(),
                address: updates.address.trim(),
                city: updates.city.trim(),
              }
            : u
        ),
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({ type: 'success', title: 'Profile updated' });
      return { ok: true };
    },
    [currentUser, pushToast]
  );

  const updateSecuritySettings = useCallback(
    (updates: {
      newPassword?: string;
      twoFactorEnabled?: boolean;
      loginAlertsEnabled?: boolean;
      emailNotificationsEnabled?: boolean;
      accountIdForLimit?: string;
      newDailyLimit?: number;
    }): ActionResult => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };
      if (updates.newPassword !== undefined && updates.newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters.' };
      }
      if (
        updates.newDailyLimit !== undefined &&
        (updates.newDailyLimit < 10000 || updates.newDailyLimit > 1000000)
      ) {
        return { ok: false, error: 'Daily transfer limit must be between ₹10,000 and ₹10,00,000.' };
      }

      const nowIso = new Date().toISOString();
      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: currentUser.id,
        category: 'security',
        title: 'Security Preferences Updated',
        message: updates.newPassword
          ? 'Your internet banking password was changed successfully.'
          : updates.newDailyLimit
          ? `Your daily transfer limit was updated to ${formatINR(updates.newDailyLimit)}.`
          : 'Your account security and alert preferences were updated.',
        timestamp: nowIso,
        read: false,
      };
      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        action: 'SECURITY_UPDATED',
        target: currentUser.customerId,
        details: notif.message,
        timestamp: nowIso,
        severity: 'warning',
      };

      setStore((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                password: updates.newPassword ?? u.password,
                twoFactorEnabled: updates.twoFactorEnabled ?? u.twoFactorEnabled,
                loginAlertsEnabled: updates.loginAlertsEnabled ?? u.loginAlertsEnabled,
                emailNotificationsEnabled: updates.emailNotificationsEnabled ?? u.emailNotificationsEnabled,
              }
            : u
        ),
        accounts:
          updates.accountIdForLimit && updates.newDailyLimit
            ? prev.accounts.map((a) =>
                a.id === updates.accountIdForLimit && a.userId === currentUser.id
                  ? { ...a, dailyTransferLimit: updates.newDailyLimit! }
                  : a
              )
            : prev.accounts,
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({ type: 'success', sound: 'security', title: 'Security settings saved' });
      return { ok: true };
    },
    [currentUser, pushToast]
  );

  const submitSupportTicket = useCallback(
    (subject: string, category: string, message: string): ActionResult<SupportTicket> => {
      if (!currentUser) return { ok: false, error: 'Authentication required.' };
      if (!subject.trim() || !message.trim()) {
        return { ok: false, error: 'Please provide both a subject and a detailed description.' };
      }

      const nowIso = new Date().toISOString();
      const ticket: SupportTicket = {
        id: `TKT-2026-${Math.floor(420 + Math.random() * 500)}`,
        userId: currentUser.id,
        userName: currentUser.fullName,
        subject: subject.trim(),
        category,
        message: message.trim(),
        status: 'open',
        createdAt: nowIso,
      };

      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: currentUser.id,
        category: 'account_activity',
        title: `Support Case Logged (${ticket.id})`,
        message: `Your inquiry "${ticket.subject}" has been routed to NexaBank Client Operations.`,
        timestamp: nowIso,
        read: false,
      };

      setStore((prev) => ({
        ...prev,
        supportTickets: [ticket, ...prev.supportTickets],
        notifications: [notif, ...prev.notifications],
      }));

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

  const resetDemoData = useCallback(() => {
    const fresh = createSeedStore();
    localStorage.removeItem(STORAGE_KEY);
    setSelectedReceiptTx(null);
    setStore(fresh);
    pushToast({
      type: 'info',
      sound: 'logout',
      title: 'Demo environment reset',
      description: 'All accounts, transactions, and notifications restored to initial seed state.',
    });
  }, [pushToast]);

  // --- ADMIN OPERATIONS ---
  const ensureAdmin = (): ActionResult => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { ok: false, error: 'Administrator privileges required.' };
    }
    return { ok: true };
  };

  const adminToggleUserStatus = useCallback(
    (userId: string): ActionResult => {
      const check = ensureAdmin();
      if (!check.ok || !currentUser) return check;
      const target = store.users.find((u) => u.id === userId && u.role === 'customer');
      if (!target) return { ok: false, error: 'Customer not found.' };

      const nextStatus = target.status === 'active' ? 'suspended' : 'active';
      const nowIso = new Date().toISOString();
      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: nextStatus === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_ACTIVATED',
        target: target.customerId,
        details: `${target.fullName} status changed to ${nextStatus}.`,
        timestamp: nowIso,
        severity: nextStatus === 'suspended' ? 'critical' : 'info',
      };
      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: target.id,
        category: 'security',
        title: nextStatus === 'suspended' ? 'Profile Access Suspended' : 'Profile Access Restored',
        message:
          nextStatus === 'suspended'
            ? 'Your NexaBank profile has been suspended by Bank Administration.'
            : 'Your NexaBank profile has been reinstated and is active.',
        timestamp: nowIso,
        read: false,
      };

      setStore((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === target.id ? { ...u, status: nextStatus } : u)),
        auditLogs: [audit, ...prev.auditLogs],
        notifications: [notif, ...prev.notifications],
      }));
      pushToast({
        type: nextStatus === 'suspended' ? 'warning' : 'success',
        sound: nextStatus === 'suspended' ? 'warning' : 'security',
        title: `Customer ${nextStatus}`,
        description: `${target.fullName} is now ${nextStatus}.`,
      });
      return { ok: true };
    },
    [currentUser, store.users, pushToast]
  );

  const adminCreateCustomer = useCallback(
    (input: {
      fullName: string;
      email: string;
      phone: string;
      city: string;
      accountType: AccountType;
      openingBalance: number;
    }): ActionResult<User> => {
      const check = ensureAdmin();
      if (!check.ok || !currentUser) return { ok: false, error: check.error };
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'Provide a valid full name and email address.' };
      }
      if (store.users.some((u) => u.email.toLowerCase() === email)) {
        return { ok: false, error: 'Email already registered.' };
      }

      const nowIso = new Date().toISOString();
      const userId = `usr_${Date.now()}`;
      const accountId = `acc_${Date.now()}`;
      const accountNumber = generateAccountNumber(store.accounts.map((a) => a.accountNumber));
      const balance = Math.max(0, Math.round(input.openingBalance * 100) / 100);

      const newUser: User = {
        id: userId,
        fullName: input.fullName.trim(),
        email,
        password: 'Nexa@123',
        phone: input.phone.trim() || '+91 98111 00000',
        address: 'Branch Onboarded Address',
        city: input.city.trim() || 'Mumbai, Maharashtra',
        role: 'customer',
        status: 'active',
        createdAt: nowIso,
        lastLoginAt: nowIso,
        twoFactorEnabled: true,
        loginAlertsEnabled: true,
        emailNotificationsEnabled: true,
        customerId: `CIF-${Math.floor(8860000 + Math.random() * 90000)}`,
      };

      const newAcc: BankAccount = {
        id: accountId,
        userId,
        accountNumber,
        ifscCode: 'NEXA0001042',
        branchName: 'NexaBank Operations Onboarding Branch',
        accountType: input.accountType,
        balance,
        dailyTransferLimit: 250000,
        status: 'active',
        openedAt: nowIso,
      };

      const tx: Transaction = {
        id: generateTransactionId(),
        accountId,
        userId,
        timestamp: nowIso,
        description: 'Admin Opening Deposit Credit',
        counterpartyName: 'NexaBank Operations',
        counterpartyAccount: '409200000001',
        counterpartyIfsc: 'NEXA0001042',
        rail: 'DEPOSIT',
        category: 'Cash Deposit',
        type: 'credit',
        amount: balance,
        balanceAfter: balance,
        status: 'completed',
        remarks: `Onboarded by ${currentUser.fullName}`,
      };

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: 'ADMIN_CREATE_CUSTOMER',
        target: accountNumber,
        details: `Created customer ${newUser.fullName} with opening balance ${formatINR(balance)}.`,
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        users: [...prev.users, newUser],
        accounts: [...prev.accounts, newAcc],
        transactions: balance > 0 ? [tx, ...prev.transactions] : prev.transactions,
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Customer onboarded',
        description: `${newUser.fullName} (${accountNumber}) created. Default demo password: Nexa@123`,
      });
      return { ok: true, data: newUser };
    },
    [currentUser, store.users, store.accounts, pushToast]
  );

  const adminToggleAccountFreeze = useCallback(
    (accountId: string): ActionResult => {
      const check = ensureAdmin();
      if (!check.ok || !currentUser) return check;
      const account = store.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };

      const nextStatus = account.status === 'active' ? 'frozen' : 'active';
      const nowIso = new Date().toISOString();
      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: account.userId,
        category: 'security',
        title: nextStatus === 'frozen' ? 'Account Temporarily Frozen' : 'Account Freeze Lifted',
        message:
          nextStatus === 'frozen'
            ? `Outgoing transfers and withdrawals on account ${maskAccountNumber(account.accountNumber)} have been paused by Bank Administration.`
            : `Full transaction privileges have been restored on account ${maskAccountNumber(account.accountNumber)}.`,
        timestamp: nowIso,
        read: false,
      };
      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: nextStatus === 'frozen' ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN',
        target: account.accountNumber,
        details: `Account ${maskAccountNumber(account.accountNumber)} changed to ${nextStatus}.`,
        timestamp: nowIso,
        severity: nextStatus === 'frozen' ? 'critical' : 'info',
      };

      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, status: nextStatus } : a)),
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: nextStatus === 'frozen' ? 'warning' : 'success',
        sound: nextStatus === 'frozen' ? 'warning' : 'security',
        title: nextStatus === 'frozen' ? 'Account frozen' : 'Account unfrozen',
        description: `${maskAccountNumber(account.accountNumber)} is now ${nextStatus}.`,
      });
      return { ok: true };
    },
    [currentUser, store.accounts, pushToast]
  );

  const adminUpdateAccountLimit = useCallback(
    (accountId: string, newLimit: number): ActionResult => {
      const check = ensureAdmin();
      if (!check.ok || !currentUser) return check;
      const account = store.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };
      if (!Number.isFinite(newLimit) || newLimit < 10000 || newLimit > 2500000) {
        return { ok: false, error: 'Limit must be between ₹10,000 and ₹25,00,000.' };
      }

      const nowIso = new Date().toISOString();
      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: account.userId,
        category: 'account_activity',
        title: 'Daily Transfer Limit Updated',
        message: `Bank Administration updated the daily transfer limit for ${maskAccountNumber(account.accountNumber)} to ${formatINR(newLimit)}.`,
        timestamp: nowIso,
        read: false,
      };
      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: 'LIMIT_ADJUSTED',
        target: account.accountNumber,
        details: `Set daily limit to ${formatINR(newLimit)}.`,
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) =>
          a.id === account.id ? { ...a, dailyTransferLimit: newLimit } : a
        ),
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));
      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Daily limit updated',
        description: formatINR(newLimit),
      });
      return { ok: true };
    },
    [currentUser, store.accounts, pushToast]
  );

  const adminPostAdjustment = useCallback(
    (
      accountId: string,
      type: 'credit' | 'debit',
      amount: number,
      remarks: string
    ): ActionResult<Transaction> => {
      const check = ensureAdmin();
      if (!check.ok || !currentUser) return { ok: false, error: check.error };
      const account = store.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, error: 'Account not found.' };
      if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Enter a valid amount.' };
      if (type === 'debit' && amount > account.balance) {
        return { ok: false, error: 'Debit adjustment cannot exceed current account balance.' };
      }

      const rounded = Math.round(amount * 100) / 100;
      const nextBalance =
        Math.round((type === 'credit' ? account.balance + rounded : account.balance - rounded) * 100) / 100;
      const nowIso = new Date().toISOString();
      const txId = generateTransactionId();

      const tx: Transaction = {
        id: txId,
        accountId: account.id,
        userId: account.userId,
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
        remarks: remarks.trim() || `Manual adjustment by ${currentUser.fullName}`,
      };

      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: account.userId,
        category: type === 'credit' ? 'money_received' : 'account_activity',
        title: `Account ${type === 'credit' ? 'Credit' : 'Debit'} Adjustment`,
        message: `${formatINR(rounded)} ${type === 'credit' ? 'credited to' : 'debited from'} ${maskAccountNumber(account.accountNumber)} (${tx.remarks}).`,
        timestamp: nowIso,
        read: false,
        relatedTransactionId: txId,
      };

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: type === 'credit' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
        target: account.accountNumber,
        details: `Posted ${type} adjustment of ${formatINR(rounded)} (${tx.remarks}).`,
        timestamp: nowIso,
        severity: 'warning',
      };

      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === account.id ? { ...a, balance: nextBalance } : a)),
        transactions: [tx, ...prev.transactions],
        notifications: [notif, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: type === 'credit' ? 'deposit' : 'withdraw',
        title: 'Ledger adjustment posted',
        description: `${type === 'credit' ? '+' : '-'}${formatINR(rounded)} on ${maskAccountNumber(account.accountNumber)}.`,
      });
      return { ok: true, data: tx };
    },
    [currentUser, store.accounts, pushToast]
  );

  const adminToggleFlagTransaction = useCallback(
    (txId: string) => {
      if (!currentUser || currentUser.role !== 'admin') return;
      const target = store.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextFlag = !target.flagged;
      const nowIso = new Date().toISOString();

      const audit: AuditLog = {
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
      };

      setStore((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === txId ? { ...t, flagged: nextFlag } : t)),
        auditLogs: [audit, ...prev.auditLogs],
      }));
      pushToast({
        type: nextFlag ? 'warning' : 'success',
        sound: nextFlag ? 'warning' : 'security',
        title: nextFlag ? 'Transaction flagged for review' : 'Review flag cleared',
        description: txId,
      });
    },
    [currentUser, store.transactions, pushToast]
  );

  const adminSendNotification = useCallback(
    (input: {
      targetUserId: string | 'ALL';
      category: NotificationCategory;
      title: string;
      message: string;
    }): ActionResult => {
      const check = ensureAdmin();
      if (!check.ok || !currentUser) return check;
      if (!input.title.trim() || !input.message.trim()) {
        return { ok: false, error: 'Title and message are required.' };
      }

      const nowIso = new Date().toISOString();
      const recipients =
        input.targetUserId === 'ALL'
          ? store.users.filter((u) => u.role === 'customer')
          : store.users.filter((u) => u.id === input.targetUserId);

      if (recipients.length === 0) return { ok: false, error: 'No matching recipients found.' };

      const created: BankNotification[] = recipients.map((user, idx) => ({
        id: `ntf_${Date.now()}_${idx}`,
        userId: user.id,
        category: input.category,
        title: input.title.trim(),
        message: input.message.trim(),
        timestamp: nowIso,
        read: false,
      }));

      const audit: AuditLog = {
        id: `aud_${Date.now()}`,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: 'admin',
        action: 'NOTIFICATION_DISPATCHED',
        target: input.targetUserId === 'ALL' ? `All Customers (${recipients.length})` : recipients[0].fullName,
        details: `Sent "${input.title.trim()}" notification.`,
        timestamp: nowIso,
        severity: 'info',
      };

      setStore((prev) => ({
        ...prev,
        notifications: [...created, ...prev.notifications],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      pushToast({
        type: 'success',
        sound: 'admin',
        title: 'Notification dispatched',
        description: `Delivered to ${recipients.length} customer${recipients.length > 1 ? 's' : ''}.`,
      });
      return { ok: true };
    },
    [currentUser, store.users, pushToast]
  );

  const adminUpdateTicketStatus = useCallback(
    (ticketId: string, status: SupportTicket['status']) => {
      if (!currentUser || currentUser.role !== 'admin') return;
      const ticket = store.supportTickets.find((t) => t.id === ticketId);
      if (!ticket) return;
      const nowIso = new Date().toISOString();

      const notif: BankNotification = {
        id: `ntf_${Date.now()}`,
        userId: ticket.userId,
        category: 'account_activity',
        title: `Support Case ${ticket.id} Updated`,
        message: `Your support request "${ticket.subject}" is now marked as ${status.replace('_', ' ')}.`,
        timestamp: nowIso,
        read: false,
      };

      setStore((prev) => ({
        ...prev,
        supportTickets: prev.supportTickets.map((t) => (t.id === ticketId ? { ...t, status } : t)),
        notifications: [notif, ...prev.notifications],
      }));
      pushToast({
        type: 'success',
        sound: 'support',
        title: `Ticket ${ticketId} marked ${status.replace('_', ' ')}`,
      });
    },
    [currentUser, store.supportTickets, pushToast]
  );

  const value = useMemo<BankingContextValue>(
    () => ({
      store,
      currentUser,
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
      login,
      register,
      logout,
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
      resetDemoData,
      adminToggleUserStatus,
      adminCreateCustomer,
      adminToggleAccountFreeze,
      adminUpdateAccountLimit,
      adminPostAdjustment,
      adminToggleFlagTransaction,
      adminSendNotification,
      adminUpdateTicketStatus,
    }),
    [
      store,
      currentUser,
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
      login,
      register,
      logout,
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
      resetDemoData,
      adminToggleUserStatus,
      adminCreateCustomer,
      adminToggleAccountFreeze,
      adminUpdateAccountLimit,
      adminPostAdjustment,
      adminToggleFlagTransaction,
      adminSendNotification,
      adminUpdateTicketStatus,
    ]
  );

  return <BankingContext.Provider value={value}>{children}</BankingContext.Provider>;
};

export function useBanking(): BankingContextValue {
  const ctx = useContext(BankingContext);
  if (!ctx) throw new Error('useBanking must be used within a BankingProvider');
  return ctx;
}
