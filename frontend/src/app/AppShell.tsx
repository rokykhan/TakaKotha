import React, { useEffect, useState } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Home,
  ArrowLeftRight,
  PieChart,
  PiggyBank,
  CheckSquare,
  Users,
  FileText,
  StickyNote,
  Wallet,
  Lock,
  SlidersHorizontal,
  UsersRound,
  Crown,
  Settings,
  LogOut,
  Menu,
  X,
  Eye,
  EyeOff,
  Moon,
  Sun,
  Bell,
  Flame,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import { cn, formatDigits } from '@/lib/format';
import { useUiStore } from '@/stores/uiStore';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest } from '@/lib/api';
import { PinLockOverlay } from '@/features/pin/PinLockOverlay';
import { SupportChatPanel } from '@/features/support/SupportChat';
import { OfflineBanner } from '@/features/offline/OfflineBanner';
import { useOffline } from '@/features/offline/OfflineProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';

const NAV_GROUPS = [
  {
    label: 'দৈনন্দিন',
    items: [
      { to: '/', labelKey: 'nav.home', icon: Home, end: true },
      { to: '/dues', labelKey: 'nav.dues', icon: ArrowLeftRight },
      { to: '/wallets', labelKey: 'nav.wallets', icon: Wallet },
      { to: '/tools', labelKey: 'nav.tools', icon: Sparkles },
    ],
  },
  {
    label: 'পরিকল্পনা ও রিপোর্ট',
    items: [
      { to: '/budget', labelKey: 'nav.budget', icon: PieChart },
      { to: '/savings', labelKey: 'nav.savings', icon: PiggyBank },
      { to: '/tasks', labelKey: 'nav.tasks', icon: CheckSquare },
      { to: '/notes', labelKey: 'nav.notes', icon: StickyNote },
      { to: '/report', labelKey: 'nav.report', icon: FileText },
      { to: '/report/settings', labelKey: 'nav.reportSettings', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'অ্যাকাউন্ট',
    items: [
      { to: '/profile', labelKey: 'nav.profile', icon: Users },
      { to: '/family', labelKey: 'nav.family', icon: UsersRound },
      { to: '/pin', labelKey: 'nav.pin', icon: Lock },
      { to: '/premium', labelKey: 'nav.premium', icon: Crown },
      { to: '/settings', labelKey: 'nav.settings', icon: Settings },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [supportOpen, setSupportOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const { user, accounts, activeAccount, isOfflineAuth, setActiveAccount, logout } = useAuth();
  const { isOnline, pendingCount, failedCount } = useOffline();
  const activeNav = NAV_ITEMS.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
  );
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const mobileMenuOpen = useUiStore((s) => s.mobileMenuOpen);
  const setMobileMenuOpen = useUiStore((s) => s.setMobileMenuOpen);
  const privacyMode = useUiStore((s) => s.privacyMode);
  const togglePrivacyMode = useUiStore((s) => s.togglePrivacyMode);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const appbarTheme = useUiStore((s) => s.appbarTheme);
  const fontFamily = useUiStore((s) => s.fontFamily);
  const numeralStyle = useUiStore((s) => s.numeralStyle);

  const APPBAR_STYLES: Record<typeof appbarTheme, { bar: string; text: string; muted: string; icon: string }> = {
    default: {
      bar: 'bg-white/95 dark:bg-[#101918]/95 border-[#e1e4dc] dark:border-[#20302e]',
      text: 'text-[#0f1c19] dark:text-white',
      muted: 'text-[#52635e] dark:text-slate-400',
      icon: 'text-[#31423d] hover:bg-[#edf0ea] dark:text-slate-300 dark:hover:bg-[#1b2927]',
    },
    blue: {
      bar: 'bg-blue-600 border-blue-700/60',
      text: 'text-white',
      muted: 'text-blue-100',
      icon: 'text-white hover:bg-white/15',
    },
    teal: {
      bar: 'bg-teal-600 border-teal-700/60',
      text: 'text-white',
      muted: 'text-teal-100',
      icon: 'text-white hover:bg-white/15',
    },
    emerald: {
      bar: 'bg-emerald-600 border-emerald-700/60',
      text: 'text-white',
      muted: 'text-emerald-100',
      icon: 'text-white hover:bg-white/15',
    },
    indigo: {
      bar: 'bg-indigo-600 border-indigo-700/60',
      text: 'text-white',
      muted: 'text-indigo-100',
      icon: 'text-white hover:bg-white/15',
    },
    rose: {
      bar: 'bg-rose-600 border-rose-700/60',
      text: 'text-white',
      muted: 'text-rose-100',
      icon: 'text-white hover:bg-white/15',
    },
    amber: {
      bar: 'bg-amber-600 border-amber-700/60',
      text: 'text-white',
      muted: 'text-amber-100',
      icon: 'text-white hover:bg-white/15',
    },
    slate: {
      bar: 'bg-slate-900 border-slate-800',
      text: 'text-white',
      muted: 'text-slate-300',
      icon: 'text-slate-100 hover:bg-white/15',
    },
  };
  const barStyle = APPBAR_STYLES[appbarTheme] || APPBAR_STYLES.default;
  const isColoredBar = appbarTheme !== 'default';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    document.body.classList.remove('font-hind', 'font-noto', 'font-inter');
    document.body.classList.add(`font-${fontFamily}`);
  }, [fontFamily]);

  const unreadQuery = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: () => apiRequest<{ unread_count: number }>('/notifications?limit=1'),
    enabled: Boolean(user) && isOnline && !isOfflineAuth,
    refetchInterval: isOnline && !isOfflineAuth ? 60_000 : false,
  });

  const handleTogglePrivacy = () => {
    togglePrivacyMode();
    if (user) {
      void apiRequest('/preferences', {
        method: 'PUT',
        body: { privacy_mode: !privacyMode },
      }).catch(() => undefined);
    }
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (user) {
      void apiRequest('/preferences', {
        method: 'PUT',
        body: { theme: next },
      }).catch(() => undefined);
    }
  };

  const handleLogout = async () => {
    if (pendingCount + failedCount > 0) {
      setLogoutConfirmOpen(true);
      return;
    }
    await logout();
    navigate('/login');
  };

  const confirmLogout = async () => {
    setLogoutConfirmOpen(false);
    await logout();
    navigate('/login');
  };

  const sidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-[#062e29] text-emerald-50">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-white/10">
        <Link
          to="/"
          onClick={() => isMobile && setMobileMenuOpen(false)}
          className="flex items-center gap-3 overflow-hidden"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brass-400 text-[#06352e] font-bold text-lg shadow-sm">
            ৳
          </div>
          {(!sidebarCollapsed || isMobile) && (
            <div className="truncate">
              <p className="text-base font-bold text-white leading-tight tracking-tight">
                {t('appName')}
              </p>
              <p className="text-[11px] text-emerald-200/75 truncate">
                {t('appTagline')}
              </p>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-emerald-200 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            className="rounded-lg p-1.5 text-emerald-200/75 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Grouped Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            {(!sidebarCollapsed || isMobile) && (
              <p className="px-3 pb-1 text-[11px] font-medium text-emerald-300/60">
                {group.label}
              </p>
            )}
            {group.items.map(({ to, labelKey, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => isMobile && setMobileMenuOpen(false)}
                title={sidebarCollapsed && !isMobile ? t(labelKey) : undefined}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-white/[0.12] text-white before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-r before:bg-brass-400'
                      : 'text-emerald-100/75 hover:bg-white/[0.06] hover:text-white',
                    sidebarCollapsed && !isMobile && 'justify-center px-2'
                  )
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {(!sidebarCollapsed || isMobile) && <span className="truncate">{t(labelKey)}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {/* Live Support + Logout */}
      <div className="border-t border-white/10 p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            if (isMobile) setMobileMenuOpen(false);
            setSupportOpen(true);
          }}
          title={sidebarCollapsed && !isMobile ? 'লাইভ সাপোর্ট (Qora)' : undefined}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-emerald-100/85 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer',
            sidebarCollapsed && !isMobile && 'justify-center px-2'
          )}
        >
          <span className="relative shrink-0">
            <MessageCircle className="h-4.5 w-4.5 text-brass-400" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-[#062e29]" />
          </span>
          {(!sidebarCollapsed || isMobile) && (
            <span className="flex items-center gap-2 truncate">
              লাইভ সাপোর্ট
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 transition-colors cursor-pointer',
            sidebarCollapsed && !isMobile && 'justify-center px-2'
          )}
        >
          <LogOut className="h-4.5 w-4.5 shrink-0" />
          {(!sidebarCollapsed || isMobile) && <span>{t('nav.logout')}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f5f1] dark:bg-[#09100f] vellum-dots flex">
      <PinLockOverlay />

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block sticky top-0 h-screen shrink-0 bg-[#062e29] transition-all duration-200',
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#062e29] shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Global Top Bar */}
        <header className={cn('sticky top-0 z-30 h-16 border-b backdrop-blur px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 transition-colors', barStyle.bar)}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={cn('lg:hidden rounded-xl p-2', barStyle.icon)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <h1 className={cn('text-xl sm:text-2xl font-bold tracking-tight truncate', barStyle.text)}>
              {activeNav ? t(activeNav.labelKey) : t('nav.home')}
            </h1>

            {/* Subtle Account Switcher (when user has multiple accounts) */}
            {accounts.length > 1 && activeAccount && (
              <div className="hidden sm:flex relative items-center ml-2">
                <select
                  value={activeAccount.id}
                  onChange={(e) => setActiveAccount(Number(e.target.value))}
                  aria-label="Select account"
                  className={cn(
                    'appearance-none rounded-full border pl-3 pr-7 py-1 text-xs font-medium focus:outline-none max-w-[180px] truncate cursor-pointer',
                    isColoredBar
                      ? 'border-white/30 bg-white/15 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  )}
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id} className="text-slate-900">
                      {acc.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className={cn('pointer-events-none absolute right-2 h-3.5 w-3.5', isColoredBar ? 'text-white/80' : 'text-slate-400')} />
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {/* Warm peach streak / star pill */}
            <Link
              to="/stars"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-bold transition-colors',
                isColoredBar
                  ? 'bg-white/20 border-white/30 text-white hover:bg-white/30'
                  : 'bg-[#fff1e6] dark:bg-amber-900/30 border-[#ffd8be] dark:border-amber-800/60 text-[#c2410c] dark:text-amber-300 hover:bg-[#ffe4d0]'
              )}
              title={t('common.starBalance')}
            >
              <Flame className={cn('h-4 w-4', isColoredBar ? 'fill-amber-200 text-amber-100' : 'fill-[#f97316] text-[#ea580c]')} />
              <span>{formatDigits(user?.star_balance ?? 0, numeralStyle)}</span>
            </Link>

            {/* Privacy toggle */}
            <button
              type="button"
              onClick={handleTogglePrivacy}
              className={cn(
                'rounded-full p-2 transition-colors cursor-pointer',
                privacyMode && !isColoredBar
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                  : barStyle.icon
              )}
              title={privacyMode ? t('common.privacyShow') : t('common.privacyHide')}
              aria-label="Toggle privacy mode"
            >
              {privacyMode ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>

            {/* Dark mode */}
            <button
              type="button"
              onClick={handleToggleTheme}
              className={cn('rounded-full p-2 transition-colors cursor-pointer', barStyle.icon)}
              title={theme === 'dark' ? t('common.lightMode') : t('common.darkMode')}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            {/* Notifications with numeric unread badge */}
            <Link
              to="/notifications"
              className={cn('relative rounded-full p-2 transition-colors', barStyle.icon)}
              title={t('common.notifications')}
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {(unreadQuery.data?.unread_count ?? 0) > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
                  {formatDigits(
                    unreadQuery.data!.unread_count > 99 ? '99+' : unreadQuery.data!.unread_count,
                    numeralStyle
                  )}
                </span>
              )}
            </Link>

            <div className={cn('hidden sm:block h-7 w-px mx-1', isColoredBar ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-800')} />

            {/* User profile pill (Avatar + Name + Email) */}
            <Link
              to="/profile"
              className={cn('hidden sm:flex items-center gap-2.5 rounded-2xl pl-1 pr-2 py-1 transition-colors', isColoredBar ? 'hover:bg-white/15' : 'hover:bg-slate-100/80 dark:hover:bg-slate-800')}
            >
              <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold shadow-sm', isColoredBar ? 'bg-white text-slate-900' : 'bg-[#064e3b] text-white')}>
                {user?.name?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="text-left leading-tight max-w-[170px]">
                <p className={cn('text-sm font-semibold truncate', barStyle.text)}>
                  {user?.name}
                </p>
                <p className={cn('text-[11px] truncate', barStyle.muted)}>
                  {user?.email}
                </p>
              </div>
              <ChevronDown className={cn('h-4 w-4 shrink-0', isColoredBar ? 'text-white/80' : 'text-slate-400')} />
            </Link>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          <OfflineBanner />
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={() => void confirmLogout()}
        title="অফলাইন হিসাব পাঠানো বাকি আছে"
        description={`আপনার ${formatDigits(pendingCount + failedCount, numeralStyle)}টি হিসাব এখনো সার্ভারে পাঠানো হয়নি। লগ আউট করলে সেগুলো এই ডিভাইসে আপনার অ্যাকাউন্টের জন্য নিরাপদে জমা থাকবে এবং অন্য কেউ তা দেখতে বা পাঠাতে পারবে না। তবুও লগ আউট করবেন?`}
        confirmLabel="লগ আউট করুন"
      />

      {/* Qora Live Support Chat Drawer */}
      {supportOpen && (
        <div className="fixed bottom-4 right-4 z-[60] w-[calc(100vw-2rem)] sm:w-96 h-[520px] max-h-[82vh]">
          <SupportChatPanel onClose={() => setSupportOpen(false)} />
        </div>
      )}
    </div>
  );
}
