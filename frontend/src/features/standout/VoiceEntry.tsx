import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Mic, Square, Trash2 } from 'lucide-react';
import { apiRequest, ApiError, makeIdempotencyKey } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { useUiStore } from '@/stores/uiStore';
import { AmountInput } from '@/components/AmountInput';
import { MoneyText } from '@/components/MoneyText';
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { evaluateAmount } from '@/lib/calc';
import { parseSpokenEntries } from '@/lib/spoken';
import { todayIsoDate } from '@/lib/format';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const Speech = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

interface Row {
  key: string; // also the idempotency key, so a retry cannot save a row twice
  type: 'income' | 'expense';
  amount: string;
  description: string;
}

export function VoiceEntry({ wallets }: { wallets: { id: number; name: string }[] }) {
  const { activeAccount, currencySymbol } = useAuth();
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [walletId, setWalletId] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const supported = Boolean(Speech());
  const valid = rows.every((r) => (evaluateAmount(r.amount) ?? 0) > 0);
  const totalOf = (type: Row['type']) =>
    rows.filter((r) => r.type === type).reduce((sum, r) => sum + (evaluateAmount(r.amount) ?? 0), 0);

  useEffect(() => () => recognition.current?.abort(), []);

  const readText = (next: string) => {
    setText(next);
    setRows(parseSpokenEntries(next).map((e) => ({ ...e, amount: String(e.amount), key: makeIdempotencyKey() })));
  };
  const change = (key: string, patch: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const listen = () => {
    const Ctor = Speech();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = 'bn-BD';
    r.continuous = true; // keep listening until "থামুন"
    r.interimResults = false;
    const before = text.trim();
    r.onresult = (e) => {
      // Each pause gives a new result; "।" marks it as a break between entries.
      const heard = Array.from(e.results, (result) => result[0].transcript.trim());
      readText([before, ...heard].filter(Boolean).join('। '));
    };
    r.onerror = (e) =>
      setError(e.error === 'not-allowed' ? 'মাইক্রোফোনের অনুমতি দিন।' : 'শোনা যায়নি। আবার বলুন বা লিখে দিন।');
    r.onend = () => setListening(false);
    recognition.current = r;
    setError('');
    setListening(true);
    r.start();
  };

  const saveAll = async () => {
    recognition.current?.abort();
    setSaving(true);
    let saved = 0;
    try {
      for (const row of rows) {
        await apiRequest(`/accounts/${activeAccount?.id}/transactions`, {
          method: 'POST',
          idempotencyKey: row.key,
          body: {
            type: row.type,
            amount: evaluateAmount(row.amount),
            wallet_id: walletId ? Number(walletId) : null,
            occurred_at: todayIsoDate(),
            description: row.description.trim() || null,
          },
        });
        saved++;
        // Saved rows leave the list, so only the rest remain after a failure.
        setRows((all) => all.filter((r) => r.key !== row.key));
        setText('');
      }
      pushToast('success', `${saved}টি যোগ হয়েছে`);
    } catch (e) {
      pushToast('error', `${saved}টি যোগ হয়েছে, বাকিগুলো হয়নি। ${e instanceof ApiError ? e.message : ''}`);
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries();
    }
  };

  return (
    <Card className="p-5 space-y-3">
      <h2 className="font-semibold text-slate-900 dark:text-slate-100">বলে লিখুন (পরীক্ষামূলক)</h2>
      <p className="text-sm text-slate-500">
        একবারে অনেকগুলো বলতে পারেন: “বাজার পাঁচশো টাকা, রিকশা পঞ্চাশ টাকা আর বেতন পেলাম বিশ হাজার টাকা”
      </p>
      {supported ? (
        <>
          <Button onClick={() => (listening ? recognition.current?.stop() : listen())} disabled={saving}>
            {listening ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {listening ? 'থামুন (শুনছি...)' : rows.length ? 'আরও বলুন' : 'বলুন'}
          </Button>
          <p className="text-xs text-slate-500">
            কথা লেখায় বদলাতে আপনার ব্রাউজার অডিও তার নিজের সার্ভারে (যেমন Chrome হলে Google) পাঠাতে পারে।
          </p>
        </>
      ) : (
        <p className="text-sm text-slate-500">এই ব্রাউজারে ভয়েস চলে না। নিচে লিখে দিন।</p>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <Textarea rows={2} value={text} disabled={saving} onChange={(e) => readText(e.target.value)} placeholder="বাজার ৫০০ টাকা, রিকশা ৫০ টাকা" />
      {text.trim() && rows.length === 0 && <p className="text-sm text-rose-600">টাকার পরিমাণ বোঝা যায়নি।</p>}
      {rows.length > 0 && (
        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[90px_1fr_auto] sm:grid-cols-[100px_120px_1fr_auto] items-start gap-2">
              <Select value={r.type} onChange={(e) => change(r.key, { type: e.target.value as Row['type'] })}>
                <option value="expense">ব্যয়</option>
                <option value="income">আয়</option>
              </Select>
              <div>
                <AmountInput value={r.amount} onValueChange={(amount) => change(r.key, { amount })} />
              </div>
              <Input
                className="order-last col-span-3 sm:order-none sm:col-span-1"
                value={r.description}
                onChange={(e) => change(r.key, { description: e.target.value })}
                placeholder="বিবরণ"
              />
              <button
                type="button"
                aria-label="বাদ দিন"
                className="p-2 text-slate-400 hover:text-rose-600"
                onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <p>
            মোট ব্যয় <MoneyText amount={totalOf('expense')} symbol={currencySymbol} /> • মোট আয়{' '}
            <MoneyText amount={totalOf('income')} symbol={currencySymbol} />
          </p>
          <Field label="ওয়ালেট (সবগুলোর জন্য)">
            <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              <option value="">কোনো ওয়ালেট নয়</option>
              {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Button onClick={() => void saveAll()} disabled={saving || listening || !valid}>
            সব যোগ করুন ({rows.length}টি)
          </Button>
        </div>
      )}
    </Card>
  );
}
