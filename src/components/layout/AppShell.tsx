import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  ChevronDown,
  FileSpreadsheet,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { useTheme } from '../../context/ThemeContext';
import { AdminNavId, CustomerNavId } from '../../types/banking';
import { formatINR, formatRelativeTime, maskAccountNumber } from '../../utils/formatters';
import { Avatar } from '../shared/Avatar';
import { NexaLogo } from '../shared/NexaLogo';

interface NavItem<T extends string> {
  id: T;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const CUSTOMER_NAV: NavItem<CustomerNavId>[] = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'accounts', label: 'Accounts', Icon: Wallet },
  { id: 'transfer', label: 'Transfer Money', Icon: ArrowLeftRight },
  { id: 'beneficiaries', label: 'Beneficiaries', Icon: Users },
  { id: 'transactions', label: 'Transactions', Icon: ListOrdered },
  { id: 'statements', label: 'Statements', Icon: FileSpreadsheet },
  { id: 'notifications', label: 'Notifications', Icon: Bell },
  { id: 'settings', label: 'Settings', Icon: Settings },
  { id: 'support', label: 'Help & Support', Icon: HelpCircle },
];

const ADMIN_NAV: NavItem<AdminNavId>[] = [
  { id: 'admin_overview', label: 'System Overview', Icon: LayoutDashboard },
  { id: 'admin_customers', label: 'Customers', Icon: Users },
  { id: 'admin_accounts', label: 'Accounts', Icon: Landmark },
  { id: 'admin_transactions', label: 'Transaction Monitor', Icon: ListOrdered },
  { id: 'admin_statistics', label: 'Statistics', Icon: BarChart3 },
  { id: 'admin_activity', label: 'User Activity', Icon: Activity },
  { id: 'admin_notifications', label: 'Notifications', Icon: Megaphone },
];

interface AppShellProps {
  activeNav: CustomerNavId | AdminNavId;
  onNavigate: (id: CustomerNavId | AdminNavId) => void;
  pageTitle: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeNav,
  onNavigate,
  pageTitle,
  children,
}) => {
  const {
    currentUser,
    isAdminUser,
    workspaceMode,
    setWorkspaceMode,
    systemSettings,
    store,
    userTransactions,
    userBeneficiaries,
    userNotifications,
    unreadNotificationCount,
    markNotificationRead,
    setSelectedReceiptTx,
    soundEnabled,
    setSoundEnabled,
    pushToast,
    logout,
  } = useBanking();
  const { theme, toggleTheme } = useTheme();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isAdmin = isAdminUser && workspaceMode === 'admin';
  const navItems = isAdmin ? ADMIN_NAV : CUSTOMER_NAV;

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { pages: [], transactions: [], contacts: [] };

    const pages = navItems
      .filter((item) => item.label.toLowerCase().includes(q))
      .slice(0, 3);

    const txSource = isAdmin ? store.transactions : userTransactions;
    const transactions = txSource
      .filter(
        (t) =>
          t.description.toLowerCase().includes(q) ||
          t.counterpartyName.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q)
      )
      .slice(0, 4);

    const contacts = isAdmin
      ? store.users
          .filter(
            (u) =>
              u.role === 'customer' &&
              (u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
          )
          .slice(0, 3)
          .map((u) => ({ id: u.id, title: u.fullName, sub: u.email }))
      : userBeneficiaries
          .filter(
            (b) =>
              b.name.toLowerCase().includes(q) ||
              b.nickname.toLowerCase().includes(q) ||
              b.accountNumber.includes(q)
          )
          .slice(0, 3)
          .map((b) => ({
            id: b.id,
            title: b.name,
            sub: `${b.bankName} · ${maskAccountNumber(b.accountNumber)}`,
          }));

    return { pages, transactions, contacts };
  }, [searchQuery, navItems, isAdmin, store.transactions, store.users, userTransactions, userBeneficiaries]);

  const hasSearchHits =
    searchResults.pages.length > 0 ||
    searchResults.transactions.length > 0 ||
    searchResults.contacts.length > 0;

  const handleNavClick = (id: CustomerNavId | AdminNavId) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[var(--nb-surface)] border-r border-[var(--nb-border)]">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-[var(--nb-border)] flex items-center justify-between shrink-0">
        <NexaLogo size="sm" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[var(--nb-muted)] hover:text-[var(--nb-ink)] rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Role Context Line */}
      <div className="px-5 py-3 border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[var(--nb-link)] inline-flex items-center gap-1.5">
          {isAdmin ? <Shield className="w-3.5 h-3.5" /> : <Landmark className="w-3.5 h-3.5" />}
          <span>{isAdmin ? 'Admin Console' : 'Retail Banking'}</span>
        </span>
        <span className="text-[11px] text-[var(--nb-muted)]">Cloud</span>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Main navigation">
        {navItems.map(({ id, label, Icon }) => {
          const isActive = activeNav === id;
          const showBadge = !isAdmin && id === 'notifications' && unreadNotificationCount > 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-[13.5px] font-medium rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--nb-primary)] text-white'
                  : 'text-[var(--nb-ink)] hover:bg-[var(--nb-surface-hover)] hover:text-[var(--nb-brand-text)]'
              }`}
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[var(--nb-muted)]'}`}
                />
                <span className="truncate">{label}</span>
              </span>
              {showBadge && (
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    isActive ? 'text-white/90' : 'text-[var(--nb-error)]'
                  }`}
                >
                  {unreadNotificationCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Cloud Note & Sign Out */}
      <div className="p-3 border-t border-[var(--nb-border)] space-y-2 shrink-0">
        <div className="px-3 py-2 bg-[var(--nb-surface-subtle)] rounded-md text-[11px] text-[var(--nb-muted)] leading-snug">
          Cloud ledger · Real-time sync
        </div>
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            void logout();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[var(--nb-error)] hover:bg-[var(--nb-error)]/8 rounded-md transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--nb-bg)] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 fixed inset-y-0 left-0 z-30 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile / Tablet Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0A1628]/50 dark:bg-black/65 backdrop-blur-[1px] no-print"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="w-[264px] h-full" onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[252px]">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--nb-surface)] border-b border-[var(--nb-border)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          {/* Left: Mobile Trigger + Page Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-[var(--nb-ink)] hover:bg-[var(--nb-surface-hover)] rounded-md"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-[17px] font-bold text-[var(--nb-ink)] truncate">
              {pageTitle}
            </h1>
          </div>

          {/* Center/Right: Global Search + Bell + User Profile */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            {/* Search Input */}
            <div ref={searchRef} className="relative hidden md:block w-64 lg:w-72">
              <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAdmin ? 'Search customers, UTR, logs...' : 'Search transactions, payees...'}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md text-[var(--nb-ink)] placeholder:text-[var(--nb-muted)] focus:bg-[var(--nb-input)] focus:border-[var(--nb-link)] transition-colors"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute right-0 mt-1.5 w-80 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md shadow-md overflow-hidden z-40">
                  {!hasSearchHits ? (
                    <div className="p-4 text-xs text-[var(--nb-muted)]">
                      No matching records for &ldquo;{searchQuery}&rdquo;.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--nb-border)] max-h-80 overflow-y-auto">
                      {searchResults.pages.length > 0 && (
                        <div className="p-2">
                          <p className="px-2 py-1 text-[11px] font-semibold text-[var(--nb-muted)]">Pages</p>
                          {searchResults.pages.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                handleNavClick(p.id);
                                setSearchFocused(false);
                                setSearchQuery('');
                              }}
                              className="w-full px-2 py-1.5 text-xs text-left text-[var(--nb-ink)] hover:bg-[var(--nb-surface-hover)] rounded flex items-center gap-2"
                            >
                              <p.Icon className="w-3.5 h-3.5 text-[var(--nb-muted)]" />
                              <span>{p.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.transactions.length > 0 && (
                        <div className="p-2">
                          <p className="px-2 py-1 text-[11px] font-semibold text-[var(--nb-muted)]">Transactions</p>
                          {searchResults.transactions.map((tx) => (
                            <button
                              key={tx.id}
                              type="button"
                              onClick={() => {
                                setSelectedReceiptTx(tx);
                                setSearchFocused(false);
                                setSearchQuery('');
                              }}
                              className="w-full px-2 py-1.5 text-left hover:bg-[var(--nb-surface-hover)] rounded flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-[var(--nb-ink)] truncate">
                                  {tx.counterpartyName}
                                </p>
                                <p className="text-[11px] font-mono text-[var(--nb-muted)] truncate">{tx.id}</p>
                              </div>
                              <span
                                className={`text-xs font-mono tabular-nums font-medium shrink-0 ${
                                  tx.type === 'credit' ? 'text-[var(--nb-success)]' : 'text-[var(--nb-error)]'
                                }`}
                              >
                                {tx.type === 'credit' ? '+' : '-'}
                                {formatINR(tx.amount)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.contacts.length > 0 && (
                        <div className="p-2">
                          <p className="px-2 py-1 text-[11px] font-semibold text-[var(--nb-muted)]">
                            {isAdmin ? 'Customers' : 'Beneficiaries'}
                          </p>
                          {searchResults.contacts.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                handleNavClick(isAdmin ? 'admin_customers' : 'beneficiaries');
                                setSearchFocused(false);
                                setSearchQuery('');
                              }}
                              className="w-full px-2 py-1.5 text-left hover:bg-[var(--nb-surface-hover)] rounded"
                            >
                              <p className="text-xs font-medium text-[var(--nb-ink)]">{c.title}</p>
                              <p className="text-[11px] text-[var(--nb-muted)]">{c.sub}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Notification Bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative p-2 text-[var(--nb-ink)] hover:bg-[var(--nb-surface-hover)] rounded-md transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-[18px] h-[18px]" />
                {!isAdmin && unreadNotificationCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 bg-[var(--nb-error)] text-white text-[10px] font-mono font-semibold rounded-full flex items-center justify-center">
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md shadow-md overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[var(--nb-border)] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--nb-ink)]">
                      {isAdmin ? 'Recent Operations Alerts' : 'Recent Notifications'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        handleNavClick(isAdmin ? 'admin_notifications' : 'notifications');
                      }}
                      className="text-xs font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
                    >
                      View all
                    </button>
                  </div>

                  <div className="divide-y divide-[var(--nb-border)] max-h-80 overflow-y-auto">
                    {isAdmin ? (
                      store.auditLogs.slice(0, 5).map((log) => (
                        <div key={log.id} className="px-4 py-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--nb-ink)]">{log.action}</span>
                            <span className="text-[11px] text-[var(--nb-muted)] font-mono">
                              {formatRelativeTime(log.timestamp)}
                            </span>
                          </div>
                          <p className="text-[var(--nb-muted)] mt-0.5 leading-snug">{log.details}</p>
                        </div>
                      ))
                    ) : userNotifications.length === 0 ? (
                      <p className="p-4 text-xs text-[var(--nb-muted)]">No notifications yet.</p>
                    ) : (
                      userNotifications.slice(0, 5).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            setNotifOpen(false);
                            handleNavClick('notifications');
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-[var(--nb-surface-hover)] transition-colors ${
                            !n.read ? 'bg-[var(--nb-surface-subtle)]' : 'bg-[var(--nb-surface)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-xs ${!n.read ? 'font-semibold text-[var(--nb-brand-text)]' : 'font-medium text-[var(--nb-ink)]'}`}>
                              {n.title}
                            </span>
                            <span className="text-[11px] text-[var(--nb-muted)] font-mono shrink-0">
                              {formatRelativeTime(n.timestamp)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--nb-muted)] mt-0.5 line-clamp-2 leading-snug">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            {currentUser && (
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2.5 pl-1.5 pr-2 py-1 rounded-md hover:bg-[var(--nb-surface-hover)] transition-colors"
                >
                  <Avatar name={currentUser.fullName} src={currentUser.avatarUrl} size="sm" />
                  <div className="hidden sm:block text-left leading-tight">
                    <p className="text-xs font-semibold text-[var(--nb-ink)] whitespace-nowrap">
                      {currentUser.fullName}
                    </p>
                    <p className="text-[11px] text-[var(--nb-muted)] font-mono whitespace-nowrap">
                      {currentUser.customerId}
                    </p>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--nb-muted)] hidden sm:block" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md shadow-md py-1.5 z-40">
                    <div className="px-3.5 py-2 border-b border-[var(--nb-border)]">
                      <p className="text-xs font-semibold text-[var(--nb-ink)] truncate">{currentUser.fullName}</p>
                      <p className="text-[11px] text-[var(--nb-muted)] truncate">{currentUser.email}</p>
                    </div>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setWorkspaceMode(isAdmin ? 'customer' : 'admin');
                          setProfileOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-xs text-left text-[var(--nb-link)] font-semibold hover:bg-[var(--nb-surface-subtle)] flex items-center gap-2"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>{isAdmin ? 'Switch to Retail Portal' : 'Switch to Admin Console'}</span>
                      </button>
                    )}
                    {!isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          handleNavClick('settings');
                        }}
                        className="w-full px-3.5 py-2 text-xs text-left text-[var(--nb-ink)] hover:bg-[var(--nb-surface-subtle)] flex items-center gap-2"
                      >
                        <Settings className="w-3.5 h-3.5 text-[var(--nb-muted)]" />
                        <span>Account Settings</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        toggleTheme();
                        setProfileOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-xs text-left text-[var(--nb-ink)] hover:bg-[var(--nb-surface-subtle)] flex items-center gap-2"
                    >
                      {theme === 'dark' ? (
                        <Sun className="w-3.5 h-3.5 text-[var(--nb-muted)]" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-[var(--nb-muted)]" />
                      )}
                      <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !soundEnabled;
                        setSoundEnabled(next);
                        setProfileOpen(false);
                        pushToast({
                          type: 'info',
                          title: next ? 'Notification sound enabled' : 'Notification sound muted',
                        });
                      }}
                      className="w-full px-3.5 py-2 text-xs text-left text-[var(--nb-ink)] hover:bg-[var(--nb-surface-subtle)] flex items-center gap-2"
                    >
                      {soundEnabled ? (
                        <Volume2 className="w-3.5 h-3.5 text-[var(--nb-muted)]" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-[var(--nb-muted)]" />
                      )}
                      <span>{soundEnabled ? 'Mute Notification Sound' : 'Enable Notification Sound'}</span>
                    </button>
                    <div className="my-1 border-t border-[var(--nb-border)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                      }}
                      className="w-full px-3.5 py-2 text-xs text-left text-[var(--nb-error)] font-semibold hover:bg-[var(--nb-error)]/8 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {systemSettings?.maintenanceBanner?.trim() && (
            <div className="mb-5 px-4 py-2.5 bg-[var(--nb-surface)] border border-[var(--nb-warning)]/40 rounded-md text-xs text-[var(--nb-ink)] flex items-center gap-2.5 no-print">
              <Megaphone className="w-4 h-4 text-[var(--nb-warning)] shrink-0" />
              <span>{systemSettings.maintenanceBanner}</span>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
