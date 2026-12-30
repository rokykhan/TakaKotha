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
      <Card className="divide-y divide-[#edf0ea] dark:divide-[#1a2725] overflow-hidden rounded-2xl sheet-elevated">
        {items.map((item) => (
          <Link
            key={item.title}
            to={item.to}
            className="flex items-center gap-4 px-5 py-4 hover:bg-[#f7f8f4] dark:hover:bg-[#14201e] transition-colors"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#06352e] text-brass-300">
              <item.icon className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-[#0f1c19] dark:text-slate-100">{item.title}</p>
              <p className="text-xs text-[#52635e] dark:text-slate-400 truncate">{item.desc}</p>
            </div>
            <ChevronRight className="h-4 w-4 text-[#8ea09a]" />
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

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={t('settings.accountTitle')}
        subtitle={t('settings.accountSubtitle')}
        backTo="/settings"
      />

      {/* Appearance & Language */}
      <Card id="language" className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">{t('settings.appearanceTitle')}</h2>
          <Link to="/security" className="text-xs font-medium text-brand-600 hover:underline">
            লগইন ও নিরাপত্তা
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label={t('settings.language')}>
            <Select value={locale} onChange={(e) => setLocalLocale(e.target.value as 'bn' | 'en')}>
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <Field label={t('settings.numeralStyle')}>
            <Select value={numeralStyle} onChange={(e) => setLocalNumeralStyle(e.target.value as 'bn' | 'en')}>
              <option value="bn">বাংলা সংখ্যা (১২৩)</option>
              <option value="en">English Digits (123)</option>
            </Select>
          </Field>
          <Field label={t('settings.theme')}>
            <Select value={theme} onChange={(e) => setLocalTheme(e.target.value as 'light' | 'dark')}>
              <option value="light">{t('common.lightMode')}</option>
              <option value="dark">{t('common.darkMode')}</option>
            </Select>
          </Field>
          <Field label={t('settings.font')}>
            <Select value={fontFamily} onChange={(e) => setLocalFont(e.target.value as 'hind' | 'noto' | 'inter')}>
              <option value="hind">Hind Siliguri</option>
              <option value="noto">Noto Sans Bengali</option>
              <option value="inter">Inter</option>
            </Select>
          </Field>
          <Field label={t('settings.timezone')}>
            <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              <option value="Asia/Dhaka">Asia/Dhaka (GMT+6)</option>
              <option value="UTC">UTC</option>
              <option value="Asia/Kolkata">Asia/Kolkata (GMT+5:30)</option>
            </Select>
          </Field>
        </div>
        <Button onClick={() => savePrefsMutation.mutate()} loading={savePrefsMutation.isPending}>
          {t('settings.savePrefs')}
        </Button>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">অ্যাপবার থিম (রঙ)</p>
          <div className="flex flex-wrap gap-2.5">
            {APPBAR_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                onClick={() => setAppbarTheme(sw.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-all ${
                  appbarTheme === sw.id
                    ? 'border-brand-600 ring-2 ring-brand-600/25 bg-brand-50/60 dark:bg-brand-900/25'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`h-4 w-4 rounded-full ${sw.swatch}`} />
                <span>{sw.label}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Active Account financial preferences */}
      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">
          আর্থিক ও SMS সেটিংস ({activeAccount?.name})
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="কাস্টম মুদ্রা চিহ্ন">
            <Input value={currencySymbol} onChange={(e) => setCurrencySymbol(e.target.value)} maxLength={6} />
          </Field>
          <Field label="গত মাসের ব্যালেন্স ক্যারিওভার">
            <Select value={carryoverMode} onChange={(e) => setCarryoverMode(e.target.value as 'none' | 'net_balance' | 'wallet_balances')}>
              <option value="none">কোনো ক্যারিওভার নয় (০ থেকে শুরু)</option>
              <option value="net_balance">নিট ব্যালেন্স যোগ হবে</option>
              <option value="wallet_balances">ওয়ালেট ব্যালেন্স অনুযায়ী</option>
            </Select>
          </Field>
        </div>

        <div className="space-y-2.5 text-sm">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={autoCategory} onChange={(e) => setAutoCategory(e.target.checked)} className="rounded" />
            <span>বিবরণ লেখার সময় অটো-ক্যাটাগরি প্রস্তাব দেখান</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={multiCurrency} onChange={(e) => setMultiCurrency(e.target.checked)} className="rounded" />
            <span>মাল্টি-কারেন্সি সমর্থন চালু করুন</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={smsEnabled} onChange={(e) => setSmsEnabled(e.target.checked)} className="rounded" />
            <span>পাওনা-দেনার তাগাদা SMS চালু রাখুন (ডেভ মোডে লগে সেভ হবে)</span>
          </label>
        </div>

        <Field
          label="SMS টেমপ্লেট"
          hint="ব্যবহারযোগ্য ভ্যারিয়েবল: {person_name}, {amount}, {direction}, {due_date}, {account_name}"
        >
          <Textarea rows={3} value={smsTemplate} onChange={(e) => setSmsTemplate(e.target.value)} />
        </Field>

        <Button
          onClick={() => saveAccountSettingsMutation.mutate()}
          loading={saveAccountSettingsMutation.isPending}
        >
          অ্যাকাউন্ট সেটিংস সংরক্ষণ করুন
        </Button>
      </Card>

      {/* Danger zone */}
      <Card className="p-5 border-rose-200 dark:border-rose-900/50 space-y-3">
        <h2 className="font-semibold text-rose-700 dark:text-rose-400">অ্যাকাউন্ট মুছে ফেলুন</h2>
        <p className="text-sm text-slate-500">
          সুরক্ষার জন্য আপনার অ্যাকাউন্ট তাৎক্ষণিকভাবে নষ্ট না করে ৩০ দিনের গ্রেস পিরিয়ডে সফট-ডিলিট করা হবে।
        </p>
        <div className="max-w-xs">
          <Field label="বর্তমান পাসওয়ার্ড">
            <Input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
          </Field>
        </div>
        <Button variant="danger" disabled={!deletePassword} onClick={() => setDeleteOpen(true)}>
          <Trash2 className="h-4 w-4" />
          অ্যাকাউন্ট মুছুন
        </Button>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteAccountMutation.mutate()}
        title="সত্যিই অ্যাকাউন্ট মুছে ফেলবেন?"
        description="আপনার সব সেশন লগআউট হবে এবং অ্যাকাউন্টটি ৩০ দিনের মধ্যে পুনরুদ্ধার না করলে স্থায়ীভাবে মুছে ফেলা হবে।"
        loading={deleteAccountMutation.isPending}
      />
    </div>
  );
}
