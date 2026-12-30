import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { PageHeader } from '@/components/PageHeader';
import { MoneyText } from '@/components/MoneyText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button, Card, Field, Input } from '@/components/ui';
import { currentYearMonth } from '@/lib/format';

interface Samity {
  id: number;
  name: string;
  monthly_amount: string;
  turn_member_id: number | null;
  collected: string;
  expected: string;
  members: { id: number; name: string; phone: string | null; paid: boolean }[];
}

type Call = { path: string; method: 'POST' | 'PUT' | 'DELETE'; body?: unknown };

export function SamityPage() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const canEdit = activeAccount?.role !== 'viewer';
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentYearMonth());
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [memberNames, setMemberNames] = useState<Record<number, string>>({});
  const [removing, setRemoving] = useState<{ path: string; label: string } | null>(null);
  const base = `/accounts/${accountId}/samities`;

  const list = useQuery({
    queryKey: ['samities', accountId, month],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Samity[] }>(`${base}?month=${month}`),
  });
  const act = useMutation({
    mutationFn: ({ path, method, body }: Call) => apiRequest(path, { method, body }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['samities', accountId] }),
    onError: (e) => pushToast('error', e instanceof ApiError ? e.message : 'করা যায়নি'),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="সমিতি / কমিটি" subtitle="কে চাঁদা দিল আর কার পালা। এটি ওয়ালেটের ব্যালেন্স বদলায় না।" />
      <Field label="মাস">
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </Field>

      {canEdit && (
        <Card className="p-4">
          <form
            className="grid grid-cols-1 sm:grid-cols-[1fr_160px_auto] gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              act.mutate({ path: base, method: 'POST', body: { name: name.trim(), monthly_amount: Number(amount), start_month: month } });
              setName('');
              setAmount('');
            }}
          >
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="সমিতির নাম" />
            <Input required type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="মাসিক চাঁদা" />
            <Button type="submit">তৈরি করুন</Button>
          </form>
        </Card>
      )}

      {list.isError && <p className="text-rose-600">তথ্য আনা যায়নি।</p>}
      {list.data?.data.length === 0 && <p className="text-slate-500">এখনো কোনো সমিতি নেই।</p>}

      {list.data?.data.map((s) => {
        const exp = Number(s.expected || 0);
        const col = Number(s.collected || 0);
        const pct = exp > 0 ? Math.min(100, Math.round((col / exp) * 100)) : 0;
        return (
        <Card key={s.id} className="overflow-hidden rounded-2xl sheet-elevated border-[#e1e4dc] dark:border-[#20302e] text-[#0f1c19] dark:text-slate-100">
          <div className="taka-guilloche text-white px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-lg">{s.name}</h2>
              <p className="text-xs text-emerald-100/85 tabular-nums">
                জমা <MoneyText amount={s.collected} symbol={currencySymbol} /> / <MoneyText amount={s.expected} symbol={currencySymbol} /> ({pct}%)
              </p>
            </div>
            {canEdit && (
              <button type="button" aria-label="সমিতি মুছুন" className="rounded-lg p-1.5 hover:bg-white/10 cursor-pointer" onClick={() => setRemoving({ path: `${base}/${s.id}`, label: s.name })}>
                <Trash2 className="h-4 w-4 text-rose-200" />
              </button>
            )}
          </div>
          <div className="h-1.5 bg-[#edf0ea] dark:bg-[#1a2725]">
            <div className="h-full bg-brass-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="p-5 space-y-3">
          {s.members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 text-sm rounded-xl px-3 py-2 bg-[#f7f8f4] dark:bg-[#14201e]">
              <label className="flex flex-1 items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={m.paid}
                  disabled={!canEdit || act.isPending}
                  className="h-4 w-4 rounded accent-[#06352e]"
                  onChange={() => act.mutate({ path: `${base}/${s.id}/members/${m.id}/payment`, method: 'PUT', body: { month, paid: !m.paid } })}
                />
                <span className="font-medium">{m.name}</span>
                {s.turn_member_id === m.id && (
                  <span className="rounded-md bg-brass-100 border border-brass-300/60 px-2 py-0.5 text-[11px] font-semibold text-brass-600">
                    এই মাসে পালা
                  </span>
                )}
              </label>
              {canEdit && (
                <button type="button" aria-label="সদস্য মুছুন" className="cursor-pointer p-1 hover:text-rose-700" onClick={() => setRemoving({ path: `${base}/${s.id}/members/${m.id}`, label: m.name })}>
                  <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                </button>
              )}
            </div>
          ))}
          {canEdit && (
            <form
              className="flex gap-2 pt-1"
              onSubmit={(e) => {
                e.preventDefault();
                act.mutate({ path: `${base}/${s.id}/members`, method: 'POST', body: { name: (memberNames[s.id] ?? '').trim() } });
                setMemberNames({ ...memberNames, [s.id]: '' });
              }}
            >
              <Input required value={memberNames[s.id] ?? ''} onChange={(e) => setMemberNames({ ...memberNames, [s.id]: e.target.value })} placeholder="সদস্যের নাম (পালার ক্রমে)" />
              <Button type="submit" variant="secondary">যোগ</Button>
            </form>
          )}
          </div>
        </Card>
        );
      })}

      <ConfirmDialog
        open={Boolean(removing)}
        title="মুছে ফেলবেন?"
        description={`${removing?.label ?? ''} — এর চাঁদার তথ্যও মুছে যাবে।`}
        onConfirm={() => {
          if (removing) act.mutate({ path: removing.path, method: 'DELETE' });
          setRemoving(null);
        }}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}
