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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4">
      <div className="mx-auto max-w-md space-y-4 text-slate-800 dark:text-slate-100">
        {query.isLoading && <p className="text-center py-10">লোড হচ্ছে...</p>}
        {query.isError && (
          <Card className="p-6 text-center">{query.error instanceof ApiError ? query.error.message : 'লিংকটি খোলা যায়নি।'}</Card>
        )}
        {data && (
          <>
            <Card className="p-5 text-center space-y-1">
              <p className="text-sm text-slate-500">{data.from} → {data.to}</p>
              {Number(data.you_pay) > 0 && <p className="text-2xl font-bold text-rose-600">আপনি দেবেন {money(data.you_pay)}</p>}
              {Number(data.you_get) > 0 && <p className="text-2xl font-bold text-emerald-600">আপনি পাবেন {money(data.you_get)}</p>}
              {Number(data.you_pay) <= 0 && Number(data.you_get) <= 0 && <p className="text-xl font-bold">কোনো বাকি নেই</p>}
            </Card>
            {data.entries.map((e, i) => (
              <Card key={i} className="p-4 flex justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold">{e.you_pay ? 'আপনার দেনা' : 'আপনার পাওনা'}</p>
                  <p className="text-slate-500">{e.date}{e.due_date ? ` • শেষ সময় ${e.due_date}` : ''}</p>
                </div>
                <div className="text-right">
                  <p>{money(e.amount)}</p>
                  <p className="text-slate-500">পরিশোধ {money(e.paid)} • বাকি {money(e.remaining)}</p>
                </div>
              </Card>
            ))}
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
