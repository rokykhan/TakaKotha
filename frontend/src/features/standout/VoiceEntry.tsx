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

