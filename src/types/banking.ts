export type UserRole = 'customer' | 'admin';
export type UserStatus = 'active' | 'suspended';
export type AccountType = 'Savings Advantage' | 'Current Reserve' | 'Salary Account';
export type AccountStatus = 'active' | 'frozen';
export type TransactionType = 'credit' | 'debit';
export type TransactionStatus = 'completed' | 'pending' | 'failed';
export type TransferRail = 'IMPS' | 'NEFT' | 'RTGS' | 'DEPOSIT' | 'WITHDRAWAL' | 'INTERNAL';

export type TransactionCategory =
  | 'Salary & Income'
  | 'Fund Transfer'
  | 'Rent & Housing'
  | 'Utilities & Bills'
  | 'Investments & SIP'
  | 'Dining & Retail'
  | 'Cash Deposit'
  | 'Cash Withdrawal'
  | 'Bank Adjustment'
  | 'General';

export type NotificationCategory =
  | 'transfer_success'
  | 'money_received'
  | 'transaction_failed'
  | 'security'
  | 'account_activity'
  | 'system';

export interface User {
  id: string;
  fullName: string;
  email: string;
  password?: string;
  phone: string;
  address: string;
  city: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string;
  avatarUrl?: string;
  twoFactorEnabled: boolean;
  loginAlertsEnabled: boolean;
  emailNotificationsEnabled: boolean;
  customerId: string;
  panNumber?: string;
  aadhaarLast4?: string;
  dateOfBirth?: string;
  occupation?: string;
  nomineeName?: string;
  nomineeRelation?: string;
  kycStatus?: 'verified' | 'pending';
  accountTier?: 'Classic' | 'Preferred' | 'Imperia';
}

export interface BankAccount {
  id: string;
  userId: string;
  accountNumber: string;
  ifscCode: string;
  branchName: string;
  accountType: AccountType;
  balance: number;
  dailyTransferLimit: number;
  status: AccountStatus;
  openedAt: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  userId: string;
  senderUserId?: string;
  timestamp: string;
  description: string;
  counterpartyName: string;
  counterpartyAccount: string;
  counterpartyIfsc: string;
  rail: TransferRail;
  category: TransactionCategory;
  type: TransactionType;
  amount: number;
  balanceAfter: number;
  status: TransactionStatus;
  remarks: string;
  flagged?: boolean;
}

export interface Beneficiary {
  id: string;
  userId: string;
  name: string;
  nickname: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  isFavorite: boolean;
  status?: 'active' | 'inactive';
  addedAt: string;
}

export interface BankNotification {
  id: string;
  userId: string;
  senderUserId?: string;
  category: NotificationCategory;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  relatedTransactionId?: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  details: string;
  timestamp: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  category: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
}

export interface SystemSetting {
  id: string;
  defaultDailyLimit: number;
  maxSingleTransfer: number;
  maintenanceBanner: string;
  allowNewRegistrations: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface BankingStore {
  version: number;
  users: User[];
  accounts: BankAccount[];
  transactions: Transaction[];
  beneficiaries: Beneficiary[];
  notifications: BankNotification[];
  auditLogs: AuditLog[];
  supportTickets: SupportTicket[];
  sessionUserId: string | null;
}

export type CustomerNavId =
  | 'overview'
  | 'accounts'
  | 'transfer'
  | 'beneficiaries'
  | 'transactions'
  | 'statements'
  | 'notifications'
  | 'settings'
  | 'support';

export type AdminNavId =
  | 'admin_overview'
  | 'admin_customers'
  | 'admin_accounts'
  | 'admin_transactions'
  | 'admin_statistics'
  | 'admin_activity'
  | 'admin_notifications';

export type NotificationSoundType =
  | 'deposit'
  | 'withdraw'
  | 'transfer'
  | 'login'
  | 'logout'
  | 'beneficiary'
  | 'security'
  | 'support'
  | 'export'
  | 'admin'
  | 'success'
  | 'error'
  | 'warning'
  | 'info';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  sound?: NotificationSoundType;
  title: string;
  description?: string;
}

export interface TransferPrefill {
  accountNumber?: string;
  ifscCode?: string;
  recipientName?: string;
  bankName?: string;
  beneficiaryId?: string;
}
