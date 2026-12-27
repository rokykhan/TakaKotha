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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Form */}
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Company Logo">
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setLogoFile(file);
                  if (file) setLogoPreview(URL.createObjectURL(file));
                }}
              />
            </Field>
            <Field label="Signature আপলোড">
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSignatureFile(file);
                  if (file) setSignaturePreview(URL.createObjectURL(file));
                }}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Company Name">
              <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Your Business Name" />
            </Field>
            <Field label="Subtitle">
              <Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Income & Expense Statement" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Phone Number">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+880 1XXX-XXXXXX" />
            </Field>
            <Field label="Email">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="info@company.com" />
            </Field>
          </div>
          <Field label="Address">
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Dhaka, Bangladesh" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Signer Name">
              <Input value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Authorized Person" />
            </Field>
            <Field label="Designation">
              <Input value={signerDesignation} onChange={(e) => setSignerDesignation(e.target.value)} placeholder="Proprietor / Manager" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Currency Symbol">
              <Input value={currencySymbol} onChange={(e) => setCurrencySymbol(e.target.value)} maxLength={6} />
            </Field>
            <Field label="রিপোর্টে এন্ট্রির ক্রম">
              <Select value={entryOrder} onChange={(e) => setEntryOrder(e.target.value as 'chronological' | 'income_first')}>
                <option value="chronological">তারিখক্রমে একসাথে</option>
                <option value="income_first">আগে আয়, পরে ব্যয়</option>
              </Select>
            </Field>
            <Field label="রিপোর্টের ভাষা">
              <Select value={reportLocale} onChange={(e) => setReportLocale(e.target.value as 'bn' | 'en')}>
                <option value="bn">বাংলা</option>
                <option value="en">English</option>
              </Select>
            </Field>
          </div>
        </Card>

        {/* Live Preview (matches blueprint section 5 sample preview) */}
        <Card className="p-6 bg-white text-slate-900 border-slate-200 shadow-md">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-3">
            Live Preview — Sample Content
          </div>
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              {logoPreview ? (
                <img src={logoPreview} alt="Logo" className="h-12 w-12 rounded-lg object-contain border border-slate-100" />
              ) : (
                <div className="h-12 w-12 rounded-lg bg-brand-600 text-white flex items-center justify-center font-bold text-xl">
                  {currencySymbol}
                </div>
              )}
              <div>
                <h3 className="text-lg font-bold text-slate-900">{companyName || activeAccount?.name || 'Your Company Name'}</h3>
                <p className="text-xs text-slate-500">{subtitle || 'Financial Statement'}</p>
              </div>
            </div>
            <div className="text-right text-xs text-slate-500 space-y-0.5">
              {phone && <p>{phone}</p>}
              {email && <p>{email}</p>}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500 uppercase tracking-wide">
                  <th className="py-2 pr-2">DATE</th>
                  <th className="py-2 pr-2">DESCRIPTION</th>
                  <th className="py-2 pr-2">CATEGORY</th>
                  <th className="py-2 text-right">AMOUNT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-2 whitespace-nowrap text-slate-600">{r.date}</td>
                    <td className="py-2 pr-2 font-medium text-slate-800">{r.description}</td>
                    <td className="py-2 pr-2 text-slate-500">{r.category}</td>
                    <td className={`py-2 text-right font-semibold ${r.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {r.type === 'income' ? '+' : '-'}{currencySymbol}{r.amount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
            <div>
              <p className="text-slate-500">মোট আয়</p>
              <p className="font-bold text-emerald-600">{currencySymbol}{totalIncome.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-slate-500">মোট ব্যয়</p>
              <p className="font-bold text-rose-600">{currencySymbol}{totalExpense.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-slate-500">মোট ব্যালেন্স</p>
              <p className="font-bold text-slate-900">{currencySymbol}{(totalIncome - totalExpense).toLocaleString()}</p>
            </div>
          </div>

          <div className="mt-6 flex items-end justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
            <div>{address || 'Address will appear here'}</div>
            <div className="text-center">
              {signaturePreview && (
                <img src={signaturePreview} alt="Signature" className="h-9 mx-auto mb-1 object-contain" />
              )}
              <div className="border-t border-slate-300 pt-1 min-w-[130px]">
                <p className="font-semibold text-slate-800">{signerName || 'Authorized Signatory'}</p>
                <p className="text-[11px]">{signerDesignation || 'Designation'}</p>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
