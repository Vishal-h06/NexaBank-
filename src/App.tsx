import React, { useEffect, useState } from 'react';
import { AdminAccountsView } from './components/admin/AdminAccountsView';
import { AdminActivityView } from './components/admin/AdminActivityView';
import { AdminCustomersView } from './components/admin/AdminCustomersView';
import { AdminNotificationsView } from './components/admin/AdminNotificationsView';
import { AdminOverviewView } from './components/admin/AdminOverviewView';
import { AdminStatisticsView } from './components/admin/AdminStatisticsView';
import { AdminTransactionsView } from './components/admin/AdminTransactionsView';
import { AuthScreen } from './components/auth/AuthScreen';
import { AccountsView } from './components/customer/AccountsView';
import { BeneficiariesView } from './components/customer/BeneficiariesView';
import { NotificationsView } from './components/customer/NotificationsView';
import { OverviewView } from './components/customer/OverviewView';
import { SettingsView } from './components/customer/SettingsView';
import { StatementsView } from './components/customer/StatementsView';
import { SupportView } from './components/customer/SupportView';
import { TransactionsView } from './components/customer/TransactionsView';
import { TransferView } from './components/customer/TransferView';
import { AppShell } from './components/layout/AppShell';
import { CashActionModal } from './components/shared/CashActionModal';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { ReceiptDrawer } from './components/shared/ReceiptDrawer';
import { ToastStack } from './components/shared/ToastStack';
import { BankingProvider, useBanking } from './context/BankingContext';
import { ThemeProvider } from './context/ThemeContext';
import { AdminNavId, CustomerNavId, TransferPrefill } from './types/banking';

const PAGE_TITLES: Record<CustomerNavId | AdminNavId, string> = {
  overview: 'Account Overview',
  accounts: 'Accounts & Balances',
  transfer: 'Transfer Money',
  beneficiaries: 'Beneficiaries',
  transactions: 'Transactions',
  statements: 'Statements',
  notifications: 'Notification Center',
  settings: 'Settings',
  support: 'Help & Support',
  admin_overview: 'Admin · System Overview',
  admin_customers: 'Admin · Customer Management',
  admin_accounts: 'Admin · Account Management',
  admin_transactions: 'Admin · Transaction Monitor',
  admin_statistics: 'Admin · Transaction Statistics',
  admin_activity: 'Admin · User Activity',
  admin_notifications: 'Admin · Notification Management',
};

const NexaBankRouter: React.FC = () => {
  const { authReady, authLoading, currentUser, isAdminUser, workspaceMode } = useBanking();
  const [customerNav, setCustomerNav] = useState<CustomerNavId>('overview');
  const [adminNav, setAdminNav] = useState<AdminNavId>('admin_overview');
  const [transferPrefill, setTransferPrefill] = useState<TransferPrefill | null>(null);
  const [cashModal, setCashModal] = useState<{
    mode: 'deposit' | 'withdraw' | null;
    accountId?: string;
  }>({ mode: null });

  const isAdmin = isAdminUser && workspaceMode === 'admin';

  // Reset landing section whenever the authenticated user or workspace changes
  useEffect(() => {
    if (!currentUser) return;
    if (isAdmin) {
      setAdminNav('admin_overview');
    } else {
      setCustomerNav('overview');
    }
  }, [currentUser?.id, isAdmin]);

  if (!authReady || authLoading) {
    return (
      <div className="min-h-screen bg-[var(--nb-bg)] flex items-center justify-center p-6">
        <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg px-8 py-6 text-center space-y-2 shadow-sm">
          <div className="w-6 h-6 border-2 border-[var(--nb-primary)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-[var(--nb-ink)]">Connecting to NexaBank</p>
          <p className="text-xs text-[var(--nb-muted)]">Synchronizing your encrypted account ledger...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <AuthScreen />
        <ToastStack />
      </>
    );
  }

  const activeNav = isAdmin ? adminNav : customerNav;

  const handleNavigate = (id: CustomerNavId | AdminNavId) => {
    if (isAdmin) {
      setAdminNav(id as AdminNavId);
    } else {
      setCustomerNav(id as CustomerNavId);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartTransfer = (prefill?: TransferPrefill) => {
    if (prefill) setTransferPrefill(prefill);
    setCustomerNav('transfer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderCustomerPage = () => {
    switch (customerNav) {
      case 'overview':
        return (
          <OverviewView
            onNavigate={setCustomerNav}
            onStartTransfer={handleStartTransfer}
            onOpenCashModal={(mode, accountId) => setCashModal({ mode, accountId })}
          />
        );
      case 'accounts':
        return (
          <AccountsView
            onNavigate={setCustomerNav}
            onStartTransfer={() => handleStartTransfer()}
            onOpenCashModal={(mode, accountId) => setCashModal({ mode, accountId })}
          />
        );
      case 'transfer':
        return (
          <TransferView
            prefill={transferPrefill}
            onClearPrefill={() => setTransferPrefill(null)}
            onNavigate={setCustomerNav}
          />
        );
      case 'beneficiaries':
        return <BeneficiariesView onStartTransfer={handleStartTransfer} />;
      case 'transactions':
        return <TransactionsView />;
      case 'statements':
        return <StatementsView />;
      case 'notifications':
        return <NotificationsView />;
      case 'settings':
        return <SettingsView />;
      case 'support':
        return <SupportView />;
      default:
        return null;
    }
  };

  const renderAdminPage = () => {
    switch (adminNav) {
      case 'admin_overview':
        return <AdminOverviewView onNavigate={setAdminNav} />;
      case 'admin_customers':
        return <AdminCustomersView />;
      case 'admin_accounts':
        return <AdminAccountsView />;
      case 'admin_transactions':
        return <AdminTransactionsView />;
      case 'admin_statistics':
        return <AdminStatisticsView />;
      case 'admin_activity':
        return <AdminActivityView />;
      case 'admin_notifications':
        return <AdminNotificationsView />;
      default:
        return null;
    }
  };

  return (
    <>
      <AppShell
        activeNav={activeNav}
        onNavigate={handleNavigate}
        pageTitle={PAGE_TITLES[activeNav]}
      >
        {isAdmin ? renderAdminPage() : renderCustomerPage()}
      </AppShell>

      {!isAdmin && (
        <CashActionModal
          mode={cashModal.mode}
          defaultAccountId={cashModal.accountId}
          onClose={() => setCashModal({ mode: null })}
        />
      )}

      <ReceiptDrawer />
      <ToastStack />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <BankingProvider>
          <NexaBankRouter />
        </BankingProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
