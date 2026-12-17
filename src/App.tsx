import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { CashActionModal } from './components/shared/CashActionModal';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { ReceiptDrawer } from './components/shared/ReceiptDrawer';
import { ToastStack } from './components/shared/ToastStack';
import { BankingProvider, useBanking } from './context/BankingContext';
import { ThemeProvider } from './context/ThemeContext';
import { AdminNavId, CustomerNavId, TransferPrefill } from './types/banking';

const AuthView = lazy(() =>
  import('./components/auth/AuthView').then((m) => ({ default: m.AuthView }))
);
const OverviewView = lazy(() =>
  import('./components/customer/OverviewView').then((m) => ({ default: m.OverviewView }))
);
const AccountsView = lazy(() =>
  import('./components/customer/AccountsView').then((m) => ({ default: m.AccountsView }))
);
const TransferView = lazy(() =>
  import('./components/customer/TransferView').then((m) => ({ default: m.TransferView }))
);
const BeneficiariesView = lazy(() =>
  import('./components/customer/BeneficiariesView').then((m) => ({ default: m.BeneficiariesView }))
);
const TransactionsView = lazy(() =>
  import('./components/customer/TransactionsView').then((m) => ({ default: m.TransactionsView }))
);
const StatementsView = lazy(() =>
  import('./components/customer/StatementsView').then((m) => ({ default: m.StatementsView }))
);
const NotificationsView = lazy(() =>
  import('./components/customer/NotificationsView').then((m) => ({ default: m.NotificationsView }))
);
const SettingsView = lazy(() =>
  import('./components/customer/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const SupportView = lazy(() =>
  import('./components/customer/SupportView').then((m) => ({ default: m.SupportView }))
);

const AdminOverviewView = lazy(() =>
  import('./components/admin/AdminOverviewView').then((m) => ({ default: m.AdminOverviewView }))
);
const AdminCustomersView = lazy(() =>
  import('./components/admin/AdminCustomersView').then((m) => ({ default: m.AdminCustomersView }))
);
const AdminAccountsView = lazy(() =>
  import('./components/admin/AdminAccountsView').then((m) => ({ default: m.AdminAccountsView }))
);
const AdminTransactionsView = lazy(() =>
  import('./components/admin/AdminTransactionsView').then((m) => ({
    default: m.AdminTransactionsView,
  }))
);
const AdminStatisticsView = lazy(() =>
  import('./components/admin/AdminStatisticsView').then((m) => ({ default: m.AdminStatisticsView }))
);
const AdminActivityView = lazy(() =>
  import('./components/admin/AdminActivityView').then((m) => ({ default: m.AdminActivityView }))
);
const AdminNotificationsView = lazy(() =>
  import('./components/admin/AdminNotificationsView').then((m) => ({
    default: m.AdminNotificationsView,
  }))
);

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

const CUSTOMER_ROUTE_PATHS: Record<CustomerNavId, string> = {
  overview: '/',
  accounts: '/accounts',
  transfer: '/transfer',
  beneficiaries: '/beneficiaries',
  transactions: '/transactions',
  statements: '/statements',
  notifications: '/notifications',
  settings: '/settings',
  support: '/support',
};

const ADMIN_ROUTE_PATHS: Record<AdminNavId, string> = {
  admin_overview: '/admin/overview',
  admin_customers: '/admin/customers',
  admin_accounts: '/admin/accounts',
  admin_transactions: '/admin/transactions',
  admin_statistics: '/admin/statistics',
  admin_activity: '/admin/activity',
  admin_notifications: '/admin/notifications',
};

const PATH_TO_CUSTOMER: Record<string, CustomerNavId> = {
  '/': 'overview',
  '/overview': 'overview',
  '/accounts': 'accounts',
  '/transfer': 'transfer',
  '/beneficiaries': 'beneficiaries',
  '/transactions': 'transactions',
  '/statements': 'statements',
  '/notifications': 'notifications',
  '/settings': 'settings',
  '/support': 'support',
};

const PATH_TO_ADMIN: Record<string, AdminNavId> = {
  '/admin': 'admin_overview',
  '/admin/overview': 'admin_overview',
  '/admin/customers': 'admin_customers',
  '/admin/accounts': 'admin_accounts',
  '/admin/transactions': 'admin_transactions',
  '/admin/statistics': 'admin_statistics',
  '/admin/activity': 'admin_activity',
  '/admin/notifications': 'admin_notifications',
};

function getBasePrefix(): string {
  const base = import.meta.env.BASE_URL || '/';
  if (!base.startsWith('/') || base === '/') return '';
  return base.replace(/\/+$/, '');
}

function getRelativeRoutePath(): string {
  const prefix = getBasePrefix();
  let pathname = window.location.pathname || '/';
  if (prefix && pathname.startsWith(prefix)) {
    pathname = pathname.slice(prefix.length) || '/';
  }
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return normalized.toLowerCase();
}

function buildRouteUrl(routePath: string): string {
  const prefix = getBasePrefix();
  if (routePath === '/' && prefix) return `${prefix}/`;
  return `${prefix}${routePath}`;
}

const ViewLoadingFallback: React.FC = () => (
  <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-8 text-center space-y-2">
    <div className="w-5 h-5 border-2 border-[var(--nb-primary)] border-t-transparent rounded-full animate-spin mx-auto" />
    <p className="text-xs text-[var(--nb-muted)]">Loading workspace view...</p>
  </div>
);

const NexaBankRouter: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    loading,
    workspaceError,
    currentUser,
    isAdminUser,
    workspaceMode,
    setWorkspaceMode,
  } = useBanking();
  const [authMode, setAuthMode] = useState<'login' | 'signup'>(() =>
    getRelativeRoutePath() === '/signup' ? 'signup' : 'login'
  );
  const [customerNav, setCustomerNav] = useState<CustomerNavId>(() => {
    const rel = getRelativeRoutePath();
    return PATH_TO_CUSTOMER[rel] ?? 'overview';
  });
  const [adminNav, setAdminNav] = useState<AdminNavId>(() => {
    const rel = getRelativeRoutePath();
    return PATH_TO_ADMIN[rel] ?? 'admin_overview';
  });
  const [transferPrefill, setTransferPrefill] = useState<TransferPrefill | null>(null);
  const [cashModal, setCashModal] = useState<{
    mode: 'deposit' | 'withdraw' | null;
    accountId?: string;
  }>({ mode: null });

  const isAdmin = isAdminUser && workspaceMode === 'admin';

  const syncUrl = useCallback((routePath: string, replace = false) => {
    const targetUrl = buildRouteUrl(routePath);
    if (window.location.pathname !== targetUrl) {
      if (replace) {
        window.history.replaceState(null, '', targetUrl);
      } else {
        window.history.pushState(null, '', targetUrl);
      }
    }
  }, []);

  // Honor initial deep-linked URL paths (including /admin/*) on direct load
  useEffect(() => {
    const rel = getRelativeRoutePath();
    if (rel === '/signup') {
      setAuthMode('signup');
    } else if (rel === '/login') {
      setAuthMode('login');
    } else if (isAdminUser && PATH_TO_ADMIN[rel]) {
      setAdminNav(PATH_TO_ADMIN[rel]);
      if (workspaceMode !== 'admin') setWorkspaceMode('admin');
    } else if (PATH_TO_CUSTOMER[rel]) {
      setCustomerNav(PATH_TO_CUSTOMER[rel]);
      if (workspaceMode !== 'customer') setWorkspaceMode('customer');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep URL synchronized with auth state and active dashboard route
  useEffect(() => {
    if (!authReady) return;
    const currentRel = getRelativeRoutePath();

    if (!firebaseUser) {
      const targetAuthPath = authMode === 'signup' ? '/signup' : '/login';
      if (currentRel !== '/login' && currentRel !== '/signup') {
        syncUrl(targetAuthPath, true);
      } else if (currentRel !== targetAuthPath) {
        syncUrl(targetAuthPath, false);
      }
      return;
    }

    if (loading || !currentUser) return;

    const expectedPath = isAdmin
      ? ADMIN_ROUTE_PATHS[adminNav]
      : CUSTOMER_ROUTE_PATHS[customerNav];

    if (!isAdmin && customerNav === 'overview' && (currentRel === '/' || currentRel === '/overview')) {
      return;
    }

    if (currentRel !== expectedPath) {
      const wasAuthRoute = currentRel === '/login' || currentRel === '/signup';
      const isUnknownPath = !PATH_TO_CUSTOMER[currentRel] && !PATH_TO_ADMIN[currentRel];
      syncUrl(expectedPath, wasAuthRoute || isUnknownPath);
    }
  }, [authReady, firebaseUser, authMode, loading, currentUser, workspaceMode, isAdmin, adminNav, customerNav, syncUrl]);

  // Handle browser Back / Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const rel = getRelativeRoutePath();
      if (rel === '/signup') {
        setAuthMode('signup');
        return;
      }
      if (rel === '/login') {
        setAuthMode('login');
        return;
      }
      if (isAdminUser && PATH_TO_ADMIN[rel]) {
        if (workspaceMode !== 'admin') setWorkspaceMode('admin');
        setAdminNav(PATH_TO_ADMIN[rel]);
      } else if (PATH_TO_CUSTOMER[rel]) {
        if (workspaceMode !== 'customer') setWorkspaceMode('customer');
        setCustomerNav(PATH_TO_CUSTOMER[rel]);
      } else if (isAdmin) {
        setAdminNav('admin_overview');
      } else {
        setCustomerNav('overview');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isAdminUser, isAdmin, workspaceMode, setWorkspaceMode]);

  if (!authReady || loading) {
    return (
      <div className="min-h-screen bg-[var(--nb-bg)] flex items-center justify-center p-6">
        <div className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg px-8 py-6 text-center space-y-2 shadow-sm">
          <div className="w-6 h-6 border-2 border-[var(--nb-primary)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-[var(--nb-ink)]">Connecting to NexaBank</p>
          <p className="text-xs text-[var(--nb-muted)]">Verifying secure session and cloud ledger...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <>
        <Suspense fallback={<ViewLoadingFallback />}>
          <AuthView
            mode={authMode}
            onSwitchMode={(next) => {
              setAuthMode(next);
              syncUrl(next === 'signup' ? '/signup' : '/login');
            }}
          />
        </Suspense>
        <ToastStack />
      </>
    );
  }

  if (workspaceError || !currentUser) {
    return (
      <div className="min-h-screen bg-[var(--nb-bg)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 text-center space-y-3 shadow-sm">
          <p className="text-sm font-bold text-[var(--nb-ink)]">Unable to load NexaBank workspace</p>
          <p className="text-xs text-[var(--nb-muted)] leading-relaxed">
            {workspaceError || 'Database connection could not be established.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md"
          >
            Retry Connection
          </button>
        </div>
        <ToastStack />
      </div>
    );
  }

  const activeNav = isAdmin ? adminNav : customerNav;

  const handleNavigate = (id: CustomerNavId | AdminNavId) => {
    if (isAdmin) {
      const next = id as AdminNavId;
      setAdminNav(next);
      syncUrl(ADMIN_ROUTE_PATHS[next]);
    } else {
      const next = id as CustomerNavId;
      setCustomerNav(next);
      syncUrl(CUSTOMER_ROUTE_PATHS[next]);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartTransfer = (prefill?: TransferPrefill) => {
    if (prefill) setTransferPrefill(prefill);
    setCustomerNav('transfer');
    syncUrl(CUSTOMER_ROUTE_PATHS.transfer);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderCustomerPage = () => {
    switch (customerNav) {
      case 'overview':
        return (
          <OverviewView
            onNavigate={(nav) => handleNavigate(nav)}
            onStartTransfer={handleStartTransfer}
            onOpenCashModal={(mode, accountId) => setCashModal({ mode, accountId })}
          />
        );
      case 'accounts':
        return (
          <AccountsView
            onNavigate={(nav) => handleNavigate(nav)}
            onStartTransfer={() => handleStartTransfer()}
            onOpenCashModal={(mode, accountId) => setCashModal({ mode, accountId })}
          />
        );
      case 'transfer':
        return (
          <TransferView
            prefill={transferPrefill}
            onClearPrefill={() => setTransferPrefill(null)}
            onNavigate={(nav) => handleNavigate(nav)}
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
        return <AdminOverviewView onNavigate={(nav) => handleNavigate(nav)} />;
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
        <Suspense fallback={<ViewLoadingFallback />}>
          {isAdmin ? renderAdminPage() : renderCustomerPage()}
        </Suspense>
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
