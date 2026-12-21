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

const NAV_ITEMS = [
  { to: '/', labelKey: 'nav.home', icon: Home, end: true },
  { to: '/dues', labelKey: 'nav.dues', icon: ArrowLeftRight },
  { to: '/tools', labelKey: 'nav.tools', icon: Sparkles },
  { to: '/budget', labelKey: 'nav.budget', icon: PieChart },
  { to: '/savings', labelKey: 'nav.savings', icon: PiggyBank },
  { to: '/tasks', labelKey: 'nav.tasks', icon: CheckSquare },
  { to: '/wallets', labelKey: 'nav.wallets', icon: Wallet },
  { to: '/notes', labelKey: 'nav.notes', icon: StickyNote },
  { to: '/report', labelKey: 'nav.report', icon: FileText },
  { to: '/report/settings', labelKey: 'nav.reportSettings', icon: SlidersHorizontal },
  { to: '/profile', labelKey: 'nav.profile', icon: Users },
  { to: '/pin', labelKey: 'nav.pin', icon: Lock },
  { to: '/family', labelKey: 'nav.family', icon: UsersRound },
  { to: '/premium', labelKey: 'nav.premium', icon: Crown },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings },
];

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [supportOpen, setSupportOpen] = useState(false);
  const { user, accounts, activeAccount, setActiveAccount, logout } = useAuth();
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
      bar: 'bg-white/95 dark:bg-slate-900/95 border-slate-200/70 dark:border-slate-800',
      text: 'text-slate-900 dark:text-white',
      muted: 'text-slate-500 dark:text-slate-400',
      icon: 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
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
    enabled: Boolean(user),
    refetchInterval: 60_000,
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
    await logout();
    navigate('/login');
  };

  const sidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-slate-100 dark:border-slate-800/80">
        <Link
          to="/"
          onClick={() => isMobile && setMobileMenuOpen(false)}
          className="flex items-center gap-2.5 overflow-hidden"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white font-bold text-lg shadow-sm">
            ৳
          </div>
          {(!sidebarCollapsed || isMobile) && (
            <div className="truncate">
              <p className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                {t('appName')}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t('appTagline')}
              </p>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {NAV_ITEMS.map(({ to, labelKey, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => isMobile && setMobileMenuOpen(false)}
            title={sidebarCollapsed && !isMobile ? t(labelKey) : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100',
                sidebarCollapsed && !isMobile && 'justify-center px-2'
              )
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            {(!sidebarCollapsed || isMobile) && <span className="truncate">{t(labelKey)}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Live Support + Logout */}
      <div className="border-t border-slate-100 dark:border-slate-800/80 p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            if (isMobile) setMobileMenuOpen(false);
            setSupportOpen(true);
          }}
          title={sidebarCollapsed && !isMobile ? 'লাইভ সাপোর্ট (Qora)' : undefined}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-900/20 dark:hover:text-blue-300 transition-colors cursor-pointer',
            sidebarCollapsed && !isMobile && 'justify-center px-2'
          )}
        >
          <span className="relative shrink-0">
            <MessageCircle className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-rose-500 ring-1 ring-white dark:ring-slate-900" />
          </span>
          {(!sidebarCollapsed || isMobile) && (
            <span className="flex items-center gap-2 truncate">
              লাইভ সাপোর্ট
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 transition-colors cursor-pointer',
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
    <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex">
      <PinLockOverlay />

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block sticky top-0 h-screen shrink-0 border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200',
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        {sidebarContent(false)}
      </aside>

