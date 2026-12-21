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

