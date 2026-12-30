import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { MoneyText } from '@/components/MoneyText';
import { Button, Field, Input } from '@/components/ui';
import { num, splitShares } from '@/lib/toolsMath';
import { todayIsoDate } from '@/lib/format';

interface Person { id: number; name: string }

export function BillSplit() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [bill, setBill] = useState('');
  const [note, setNote] = useState('');
  const [withMe, setWithMe] = useState(true);
  const [chosen, setChosen] = useState<number[]>([]);
  const [newName, setNewName] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const people = useQuery({
    queryKey: ['split-people', accountId, search],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Person[] }>(`/accounts/${accountId}/people?per_page=100&q=${encodeURIComponent(search)}`),
  });

  const shares = splitShares(num(bill), chosen.length + (withMe ? 1 : 0));
  const fail = (e: unknown) => pushToast('error', e instanceof ApiError ? e.message : 'যোগ করা যায়নি');

  const addPerson = async () => {
    try {
      const res = await apiRequest<{ data: Person }>(`/accounts/${accountId}/people`, { method: 'POST', body: { name: newName.trim() } });
      setChosen((c) => [...c, res.data.id]);
      setNewName('');
      void queryClient.invalidateQueries();
    } catch (e) {
      fail(e);
    }
  };

  const save = async () => {
    setSaving(true);
    let done = 0;
    try {
      for (const [i, personId] of chosen.entries()) {
        await apiRequest(`/accounts/${accountId}/dues`, {
          method: 'POST',
          body: {
            person_id: personId, direction: 'receivable', amount: shares[i],
            note: note.trim() || 'বিল ভাগ', occurred_at: todayIsoDate(),
          },
        });
        done++;
      }
      pushToast('success', 'দেনা-পাওনায় যোগ হয়েছে');
      setBill('');
      setNote('');
      setChosen([]);
    } catch (e) {
      // Keep only the ones not yet saved, so trying again does not add anyone twice.
      setChosen((c) => c.slice(done));
      fail(e);
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries();
    }
  };

  return (
    <>
      <p className="text-slate-500">আপনি পুরো বিল দিয়েছেন, বাকিদের ভাগ “পাবো” হিসেবে যোগ হবে।</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="মোট বিল"><Input inputMode="decimal" value={bill} onChange={(e) => setBill(e.target.value)} /></Field>
        <Field label="কিসের বিল"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={withMe} onChange={(e) => setWithMe(e.target.checked)} /> আমিও ভাগে আছি
      </label>
      <Input placeholder="নাম খুঁজুন" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {(people.data?.data ?? []).map((p) => (
          <Button
            key={p.id}
            size="sm"
            variant={chosen.includes(p.id) ? 'primary' : 'secondary'}
            aria-pressed={chosen.includes(p.id)}
            onClick={() => setChosen((c) => (c.includes(p.id) ? c.filter((x) => x !== p.id) : [...c, p.id]))}
          >
            {p.name}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input placeholder="নতুন নাম" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Button variant="secondary" disabled={!newName.trim()} onClick={() => void addPerson()}>যোগ</Button>
      </div>
      {chosen.length > 0 && shares.length > 0 && (
        <>
          <p>
            {chosen.length} জনের প্রত্যেকের ভাগ প্রায় <b><MoneyText amount={shares[0]} symbol={currencySymbol} /></b>
          </p>
          <Button loading={saving} onClick={() => void save()}>দেনা-পাওনায় যোগ করুন</Button>
        </>
      )}
    </>
  );
}
