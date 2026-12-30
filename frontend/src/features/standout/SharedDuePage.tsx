import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest, ApiError } from '@/lib/api';
import { Button, Card, Textarea } from '@/components/ui';

interface SharedDues {
  from: string;
  to: string;
  currency: string;
  fingerprint: string;
  response: 'confirmed' | 'disputed' | null;
  response_outdated: boolean;
  you_pay: string;
  you_get: string;
  entries: { date: string; due_date: string | null; you_pay: boolean; amount: string; paid: string; remaining: string }[];
}

/** Public page: no login, no app shell. */
export function SharedDuePage() {
  const token = window.location.hash.slice(1);
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');

  const query = useQuery({
    queryKey: ['shared-dues', token],
    retry: false,
    queryFn: () => apiRequest<SharedDues>('/shared-dues/view', { method: 'POST', body: { token } }),
  });
  const respond = useMutation({
    mutationFn: (response: 'confirmed' | 'disputed') =>
      apiRequest('/shared-dues/respond', {
        method: 'POST',
        body: { token, response, note: response === 'disputed' ? note.trim() || null : null, fingerprint: query.data?.fingerprint },
      }),
    onSuccess: () => {
      setDisputing(false);
      void query.refetch();
    },
    onError: () => void query.refetch(),
  });

  const data = query.data;
  const money = (v: string) => `${Number(v).toLocaleString('bn-BD', { maximumFractionDigits: 2 })} ${data?.currency === 'BDT' ? '৳' : data?.currency}`;

  return (
    <div className="min-h-screen bg-[#f4f5f1] dark:bg-[#09100f] vellum-dots p-4 sm:p-6">
      <div className="mx-auto max-w-md space-y-4 text-[#0f1c19] dark:text-slate-100">
        {/* Branded public header */}
        <div className="flex items-center justify-center gap-2.5 pt-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#06352e] text-brass-400 font-bold text-lg">
            ৳
          </div>
          <span className="text-lg font-bold tracking-tight">টাকাকথা হিসাব বিবরণী</span>
        </div>

        {query.isLoading && <p className="text-center py-10 text-[#52635e]">লোড হচ্ছে...</p>}
        {query.isError && (
          <Card className="p-6 text-center rounded-2xl sheet-elevated">{query.error instanceof ApiError ? query.error.message : 'লিংকটি খোলা যায়নি।'}</Card>
        )}
        {data && (
          <>
            <div className="relative overflow-hidden rounded-2xl taka-guilloche text-white p-6 text-center shadow-xl shadow-[#06352e]/15 space-y-1.5">
              <span aria-hidden="true" className="pointer-events-none select-none absolute -bottom-8 -right-2 text-[120px] font-bold leading-none text-white/[0.05]">৳</span>
              <p className="relative z-10 text-xs text-emerald-200/85">{data.from} থেকে {data.to}</p>
              {Number(data.you_pay) > 0 && (
                <p className="relative z-10 text-3xl font-bold tabular-nums text-rose-200">আপনি দেবেন {money(data.you_pay)}</p>
              )}
              {Number(data.you_get) > 0 && (
                <p className="relative z-10 text-3xl font-bold tabular-nums text-emerald-200">আপনি পাবেন {money(data.you_get)}</p>
              )}
              {Number(data.you_pay) <= 0 && Number(data.you_get) <= 0 && (
                <p className="relative z-10 text-2xl font-bold text-brass-300">কোনো বাকি নেই</p>
              )}
            </div>
            <Card className="divide-y divide-[#edf0ea] dark:divide-[#1a2725] rounded-2xl sheet-elevated overflow-hidden">
              {data.entries.map((e, i) => (
                <div key={i} className="p-4 flex justify-between gap-3 text-sm">
                  <div>
                    <p className="font-bold">{e.you_pay ? 'আপনার দেনা' : 'আপনার পাওনা'}</p>
                    <p className="text-xs text-[#52635e] dark:text-slate-400 mt-0.5">{e.date}{e.due_date ? `, শেষ সময় ${e.due_date}` : ''}</p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-bold">{money(e.amount)}</p>
                    <p className="text-xs text-[#52635e] dark:text-slate-400">পরিশোধ {money(e.paid)}, বাকি {money(e.remaining)}</p>
                  </div>
                </div>
              ))}
            </Card>
            {data.response && !data.response_outdated ? (
              <Card className="p-4 text-center">
                আপনার উত্তর পাঠানো হয়েছে: {data.response === 'confirmed' ? 'ঠিক আছে' : 'ভুল আছে'}
              </Card>
            ) : null}
            {disputing ? (
              <div className="space-y-2">
                <Textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="কী ভুল আছে লিখুন (ঐচ্ছিক)" />
                <Button onClick={() => respond.mutate('disputed')} disabled={respond.isPending}>আপত্তি পাঠান</Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Button onClick={() => respond.mutate('confirmed')} disabled={respond.isPending}>ঠিক আছে</Button>
                <Button variant="secondary" onClick={() => setDisputing(true)}>ভুল আছে</Button>
              </div>
            )}
            {respond.isError && <p className="text-center text-sm text-rose-600">{respond.error instanceof ApiError ? respond.error.message : 'পাঠানো যায়নি'}</p>}
          </>
        )}
      </div>
    </div>
  );
}
