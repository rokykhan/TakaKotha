import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Plus, Check, Users, Building2, User as UserIcon } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import type { Account } from '@/types';
import { cn } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { Modal } from '@/components/Modal';
import { Badge, Button, Card, Field, Input, Select } from '@/components/ui';

export function AccountsPage() {
  const { user, accounts, activeAccount, setActiveAccount, refetchAuth } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Account['kind']>('business');
  const [currency, setCurrency] = useState('BDT');
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ data: Account }>('/accounts', {
        method: 'POST',
        body: { name: name.trim(), kind, base_currency: currency },
      }),
    onSuccess: async (res) => {
      pushToast('success', 'নতুন অ্যাকাউন্ট তৈরি হয়েছে');
      setOpen(false);
      setName('');
      await refetchAuth();
      setActiveAccount(res.data.id);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'তৈরি করা যায়নি'),
  });

  return (
    <div>
      <PageHeader
        title="মাল্টি একাউন্ট"
        subtitle="ব্যক্তিগত, ব্যবসায়িক বা পারিবারিক হিসাব আলাদা আলাদা রাখুন"
        actions={
          <Button
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            নতুন অ্যাকাউন্ট
          </Button>
        }
      />

      {/* Signature Profile Hero */}
      <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 mb-6 shadow-xl shadow-[#06352e]/15 flex items-center gap-4">
        <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-8 -right-3 text-[120px] font-bold leading-none text-white/[0.045]">৳</span>
        <div className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brass-400 text-[#06352e] text-2xl font-bold shadow-md">
          {user?.name?.charAt(0).toUpperCase() || 'A'}
        </div>
        <div className="relative z-10 min-w-0">
          <h2 className="text-lg font-bold truncate">{user?.name}</h2>
          <p className="text-xs text-emerald-100/80 truncate">{user?.email}{user?.phone ? `, ${user.phone}` : ''}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {accounts.map((acc) => {
          const isActive = acc.id === activeAccount?.id;
          const Icon = acc.kind === 'business' ? Building2 : acc.kind === 'family' ? Users : UserIcon;
          return (
            <Card
              key={acc.id}
              className={cn(
                'p-5 rounded-2xl sheet-elevated transition-colors',
                isActive
                  ? 'border-[#06352e] dark:border-brass-400 ring-1 ring-[#06352e]/15'
                  : 'border-[#e1e4dc] dark:border-[#20302e]'
              )}
            >
              <div className="flex items-start justify-between">
                <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl', isActive ? 'bg-[#06352e] text-brass-300' : 'bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300')}>
                  <Icon className="h-5 w-5" />
                </div>
                {isActive && (
                  <Badge tone="brand">
                    <Check className="h-3 w-3 mr-1" /> সক্রিয়
                  </Badge>
                )}
              </div>
              <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                {acc.name}
              </h3>
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                <span>
                  {acc.kind === 'personal' ? 'ব্যক্তিগত' : acc.kind === 'business' ? 'ব্যবসায়িক' : 'পারিবারিক'}
                </span>
                <span>•</span>
                <span>{acc.base_currency}</span>
                <span>•</span>
                <span className="capitalize">{acc.role}</span>
              </div>
              {!isActive && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-4 w-full"
                  onClick={() => {
                    setActiveAccount(acc.id);
                    pushToast('info', `${acc.name} নির্বাচিত হয়েছে`);
                  }}
                >
                  এই অ্যাকাউন্টে যান
                </Button>
              )}
            </Card>
          );
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="নতুন অ্যাকাউন্ট যোগ করুন" maxWidthClass="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Field label="অ্যাকাউন্টের নাম">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="যেমন: আমার দোকান, পারিবারিক হিসাব" />
          </Field>
          <Field label="ধরন">
            <Select value={kind} onChange={(e) => setKind(e.target.value as Account['kind'])}>
              <option value="personal">ব্যক্তিগত</option>
              <option value="business">ব্যবসায়িক</option>
              <option value="family">পারিবারিক</option>
            </Select>
          </Field>
          <Field label="মুদ্রা (Currency)">
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="BDT">BDT (৳)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="INR">INR (₹)</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>বাতিল</Button>
            <Button type="submit" loading={createMutation.isPending}>তৈরি করুন</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
