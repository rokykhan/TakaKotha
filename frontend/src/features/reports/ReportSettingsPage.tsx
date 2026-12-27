import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { ReportSettings } from '@/types';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, Field, Input, Select } from '@/components/ui';

const SAMPLE_ROWS = [
  { date: '2026-12-01', description: 'Monthly Sales / Salary (Sample)', category: 'Sales', type: 'income', amount: 25000 },
  { date: '2026-12-03', description: 'Office Rent (Sample)', category: 'Rent', type: 'expense', amount: 8500 },
  { date: '2026-12-05', description: 'Client Consulting Fee (Sample)', category: 'Service', type: 'income', amount: 12000 },
  { date: '2026-12-07', description: 'Internet & Utilities (Sample)', category: 'Bills', type: 'expense', amount: 2200 },
];

export function ReportSettingsPage() {
  const { activeAccount, refetchAuth } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const accountId = activeAccount?.id;

  const [companyName, setCompanyName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [signerName, setSignerName] = useState('');
  const [signerDesignation, setSignerDesignation] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('৳');
  const [entryOrder, setEntryOrder] = useState<'chronological' | 'income_first'>('chronological');
  const [reportLocale, setReportLocale] = useState<'bn' | 'en'>('bn');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['report-settings', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: ReportSettings }>(`/accounts/${accountId}/report/settings`),
  });

  useEffect(() => {
    const d = settingsQuery.data?.data;
    if (!d) return;
    setCompanyName(d.company_name || '');
    setSubtitle(d.subtitle || '');
    setPhone(d.phone || '');
    setEmail(d.email || '');
    setAddress(d.address || '');
    setSignerName(d.signer_name || '');
    setSignerDesignation(d.signer_designation || '');
    setCurrencySymbol(d.currency_symbol || '৳');
    setEntryOrder(d.entry_order || 'chronological');
    setReportLocale(d.report_locale || 'bn');
    setLogoPreview(d.logo_url);
    setSignaturePreview(d.signature_url);
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('company_name', companyName);
      form.append('subtitle', subtitle);
      form.append('phone', phone);
      form.append('email', email);
      form.append('address', address);
      form.append('signer_name', signerName);
      form.append('signer_designation', signerDesignation);
      form.append('currency_symbol', currencySymbol || '৳');
      form.append('entry_order', entryOrder);
      form.append('report_locale', reportLocale);
      if (logoFile) form.append('logo', logoFile);
      if (signatureFile) form.append('signature', signatureFile);
      return apiRequest(`/accounts/${accountId}/report/settings`, {
        method: 'POST',
        body: form,
      });
    },
    onSuccess: () => {
      pushToast('success', 'ইনভয়েস সেটিংস সংরক্ষিত হয়েছে');
      queryClient.invalidateQueries({ queryKey: ['report-settings', accountId] });
      void refetchAuth();
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'সংরক্ষণ করা যায়নি'),
  });

  const rows =
    entryOrder === 'income_first'
      ? [...SAMPLE_ROWS.filter((r) => r.type === 'income'), ...SAMPLE_ROWS.filter((r) => r.type === 'expense')]
      : SAMPLE_ROWS;

  const totalIncome = rows.filter((r) => r.type === 'income').reduce((a, b) => a + b.amount, 0);
  const totalExpense = rows.filter((r) => r.type === 'expense').reduce((a, b) => a + b.amount, 0);

  return (
    <div>
      <PageHeader
        title="ইনভয়েস সেটিংস"
        subtitle="PDF রিপোর্টের লোগো, প্রতিষ্ঠানের তথ্য, স্বাক্ষর ও বিন্যাস কাস্টমাইজ করুন"
        backTo="/report"
        actions={
          <Button onClick={() => saveMutation.mutate()} loading={saveMutation.isPending}>
            <Save className="h-4 w-4" />
            সেইভ
          </Button>
        }
      />

