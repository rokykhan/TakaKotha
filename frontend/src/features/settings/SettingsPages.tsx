import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  UserCog,
  Globe,
  Activity,
  HeadphonesIcon,
  Share2,
  Shield,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore, type AppbarTheme } from '@/stores/uiStore';
import i18n from '@/i18n';
import { PageHeader } from '@/components/PageHeader';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui';

export function SettingsHubPage() {
  const { t } = useTranslation();
  const items = [
    { to: '/settings/account', icon: UserCog, title: 'অ্যাকাউন্ট সেটিংস', desc: 'মুদ্রা, অটো-ক্যাটাগরি, থিম, ফন্ট, টাইমজোন, SMS টেমপ্লেট' },
    { to: '/security', icon: Shield, title: 'লগইন ও নিরাপত্তা', desc: 'পাসওয়ার্ড, লগইন পদ্ধতি ও ২-ধাপ যাচাইকরণ (2FA)' },
    { to: '/pin', icon: Shield, title: 'পিন লক', desc: '৪ সংখ্যার অ্যাপ লক সেট বা পরিবর্তন করুন' },
    { to: '/activity', icon: Activity, title: 'অ্যাক্টিভিটি লগ', desc: 'সকল গুরুত্বপূর্ণ পরিবর্তনের ইতিহাস' },
    { to: '/settings/account#language', icon: Globe, title: 'ভাষা ও সংখ্যা', desc: 'বাংলা / English এবং সংখ্যা ফরম্যাট' },
    { to: '/stars', icon: Share2, title: 'রেফারেল ও স্টার', desc: 'স্টার ব্যালেন্স ও রেফারেল তথ্য' },
    { to: '/premium', icon: HeadphonesIcon, title: 'সাপোর্ট ও প্রিমিয়াম', desc: 'প্ল্যান ও সহায়তা কেন্দ্র' },
  ];

  return (
    <div className="max-w-3xl">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <Card className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {items.map((item) => (
          <Link
            key={item.title}
            to={item.to}
            className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400">
              <item.icon className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
              <p className="text-xs text-slate-500 truncate">{item.desc}</p>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>
        ))}
      </Card>
    </div>
  );
}

export function AccountSettingsPage() {
  const { t } = useTranslation();
  const { user, activeAccount, refetchAuth, logout } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const setTheme = useUiStore((s) => s.setTheme);
  const appbarTheme = useUiStore((s) => s.appbarTheme);
  const setAppbarTheme = useUiStore((s) => s.setAppbarTheme);
  const setFontFamily = useUiStore((s) => s.setFontFamily);

  const APPBAR_SWATCHES: { id: AppbarTheme; label: string; swatch: string }[] = [
    { id: 'default', label: 'সাদা (ডিফল্ট)', swatch: 'bg-white border-2 border-slate-300' },
    { id: 'blue', label: 'নীল', swatch: 'bg-blue-600' },
    { id: 'teal', label: 'টিল', swatch: 'bg-teal-600' },
    { id: 'emerald', label: 'সবুজ', swatch: 'bg-emerald-600' },
    { id: 'indigo', label: 'ইন্ডিগো', swatch: 'bg-indigo-600' },
    { id: 'rose', label: 'লালচে', swatch: 'bg-rose-600' },
    { id: 'amber', label: 'কমলা', swatch: 'bg-amber-600' },
    { id: 'slate', label: 'ডার্ক স্লেট', swatch: 'bg-slate-900' },
  ];
  const setLocale = useUiStore((s) => s.setLocale);
  const setNumeralStyle = useUiStore((s) => s.setNumeralStyle);

  const [locale, setLocalLocale] = useState<'bn' | 'en'>(user?.preferences.locale || 'bn');
  const [numeralStyle, setLocalNumeralStyle] = useState<'bn' | 'en'>(user?.preferences.numeral_style || 'bn');
  const [theme, setLocalTheme] = useState<'light' | 'dark'>(
    user?.preferences.theme === 'dark' ? 'dark' : 'light'
  );
  const [fontFamily, setLocalFont] = useState<'hind' | 'noto' | 'inter'>(
    user?.preferences.font_family || 'hind'
  );
  const [timezone, setTimezone] = useState(user?.preferences.timezone || 'Asia/Dhaka');

  const [currencySymbol, setCurrencySymbol] = useState('৳');
  const [autoCategory, setAutoCategory] = useState(true);
  const [multiCurrency, setMultiCurrency] = useState(false);
  const [carryoverMode, setCarryoverMode] = useState<'none' | 'net_balance' | 'wallet_balances'>('net_balance');
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [smsTemplate, setSmsTemplate] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');

  useEffect(() => {
    if (!activeAccount?.settings) return;
    setCurrencySymbol(activeAccount.settings.custom_currency_symbol || '৳');
    setAutoCategory(Boolean(activeAccount.settings.auto_category_enabled));
    setMultiCurrency(Boolean(activeAccount.settings.multi_currency_enabled));
    setCarryoverMode(activeAccount.settings.carryover_mode || 'net_balance');
    setSmsEnabled(Boolean(activeAccount.settings.sms_enabled));
    setSmsTemplate(
      activeAccount.settings.sms_template ||
        'প্রিয় {person_name}, আপনার {amount} টাকা {direction} বাকি রয়েছে।'
    );
  }, [activeAccount]);

  const savePrefsMutation = useMutation({
    mutationFn: () =>
      apiRequest('/preferences', {
        method: 'PUT',
        body: { locale, numeral_style: numeralStyle, theme, font_family: fontFamily, timezone },
      }),
    onSuccess: async () => {
      setTheme(theme);
      setFontFamily(fontFamily);
      setLocale(locale);
      setNumeralStyle(numeralStyle);
      i18n.changeLanguage(locale);
      await refetchAuth();
      pushToast('success', 'ব্যক্তিগত পছন্দ সংরক্ষিত হয়েছে');
    },
  });

  const saveAccountSettingsMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${activeAccount?.id}/settings`, {
        method: 'PUT',
        body: {
          custom_currency_symbol: currencySymbol,
          auto_category_enabled: autoCategory,
          multi_currency_enabled: multiCurrency,
          carryover_mode: carryoverMode,
          sms_enabled: smsEnabled,
          sms_template: smsTemplate,
        },
      }),
    onSuccess: async () => {
      await refetchAuth();
      pushToast('success', 'অ্যাকাউন্ট সেটিংস সংরক্ষিত হয়েছে');
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  const deleteAccountMutation = useMutation({
    mutationFn: () =>
      apiRequest('/account/delete-request', {
        method: 'POST',
        body: { password: deletePassword },
      }),
    onSuccess: async () => {
      pushToast('info', 'অ্যাকাউন্ট মুছে ফেলার অনুরোধ গৃহীত হয়েছে');
      await logout();
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'মুছে ফেলা যায়নি'),
  });

