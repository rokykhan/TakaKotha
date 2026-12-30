import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { MoneyText } from '@/components/MoneyText';
import { Button, Field, Input, Select } from '@/components/ui';
import { num } from '@/lib/toolsMath';
import { formatDateDisplay, todayIsoDate } from '@/lib/format';

interface Item {
  id: number;
  item: string;
  unit: string;
  price: string;
  previous_price: string | null;
  bought_at: string;
}

export function PriceTracker() {
  const { activeAccount, currencySymbol } = useAuth();
  const accountId = activeAccount?.id;
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('কেজি');
  const [quantity, setQuantity] = useState('');
  const [total, setTotal] = useState('');

  const list = useQuery({
    queryKey: ['prices', accountId],
    enabled: Boolean(accountId),
    queryFn: () => apiRequest<{ data: Item[] }>(`/accounts/${accountId}/prices`),
  });
  const failed = (e: unknown) => pushToast('error', e instanceof ApiError ? e.message : 'কাজটি করা যায়নি');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['prices', accountId] });

  const add = useMutation({
    mutationFn: () =>
      apiRequest(`/accounts/${accountId}/prices`, {
        method: 'POST',
        body: { item: item.trim(), unit, quantity: num(quantity), total: num(total), bought_at: todayIsoDate() },
      }),
    onSuccess: () => {
      setItem('');
      setQuantity('');
      setTotal('');
      void refresh();
    },
    onError: failed,
  });
  const remove = useMutation({
    mutationFn: (id: number) => apiRequest(`/accounts/${accountId}/prices/${id}`, { method: 'DELETE' }),
    onSuccess: () => void refresh(),
    onError: failed,
  });

  const items = list.data?.data ?? [];

  return (
    <>
      <p className="text-slate-500">এখানে শুধু দাম রাখা হয়, খরচের হিসাবে কিছু যোগ হয় না।</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="জিনিস"><Input placeholder="চাল" list="price-items" value={item} onChange={(e) => setItem(e.target.value)} /></Field>
        <Field label="একক">
          <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
            {['কেজি', 'লিটার', 'টি', 'হালি', 'ডজন', 'প্যাকেট'].map((u) => <option key={u}>{u}</option>)}
          </Select>
        </Field>
        <Field label="কতটুকু"><Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
        <Field label="মোট দাম"><Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
      </div>
      <datalist id="price-items">
        {items.map((i) => <option key={i.id} value={i.item} />)}
      </datalist>
      <Button disabled={!item.trim() || !num(quantity) || !num(total) || add.isPending} onClick={() => add.mutate()}>
        দাম রাখুন
      </Button>
      {list.isError && <p className="text-rose-600">তালিকা আনা যায়নি।</p>}
      {items.map((i) => {
        const diff = i.previous_price === null ? 0 : Number(i.price) - Number(i.previous_price);
        return (
          <div key={i.id} className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
            <div>
              <p className="font-semibold">
                {i.item}: <MoneyText amount={i.price} symbol={currencySymbol} /> / {i.unit}
              </p>
              <p className={diff > 0 ? 'text-xs text-rose-600' : diff < 0 ? 'text-xs text-emerald-600' : 'text-xs text-slate-500'}>
                {formatDateDisplay(i.bought_at)}
                {diff !== 0 && <> • আগের চেয়ে <MoneyText amount={Math.abs(diff)} symbol={currencySymbol} /> {diff > 0 ? 'বেড়েছে' : 'কমেছে'}</>}
              </p>
            </div>
            <Button variant="ghost" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(i.id)}>
              শেষটি মুছুন
            </Button>
          </div>
        );
      })}
    </>
  );
}
