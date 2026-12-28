import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Send, Trash2, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/lib/format';
import { Button, Input } from '@/components/ui';

interface SupportMessage {
  id: number;
  sender: 'user' | 'qora';
  body: string;
  created_at: string;
}

const QUICK_PROMPTS = [
  'পিন লক কিভাবে চালু করবো?',
  'PDF রিপোর্ট কিভাবে বের করবো?',
  'ট্র্যাশ থেকে রিস্টোর করবো কিভাবে?',
  'ওয়ালেট ট্রান্সফার নিয়ম',
  'প্রিমিয়াম ও পেমেন্ট',
];

export function SupportChatPanel({ onClose }: { onClose?: () => void }) {
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const query = useQuery({
    queryKey: ['support-messages'],
    queryFn: () => apiRequest<{ data: SupportMessage[] }>('/support/messages'),
  });

  const sendMutation = useMutation({
    mutationFn: (body: string) =>
      apiRequest<{ data: SupportMessage[] }>('/support/messages', {
        method: 'POST',
        body: { body },
      }),
    onSuccess: () => {
      setText('');
      queryClient.invalidateQueries({ queryKey: ['support-messages'] });
    },
    onError: (err) => pushToast('error', err instanceof ApiError ? err.message : 'বার্তা পাঠানো যায়নি'),
  });

  const clearMutation = useMutation({
    mutationFn: () => apiRequest('/support/messages', { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['support-messages'] });
    },
  });

  const messages = query.data?.data ?? [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const send = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || sendMutation.isPending) return;
    sendMutation.mutate(trimmed);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">Qora লাইভ সাপোর্ট</p>
            <p className="text-[11px] text-blue-100 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> অনলাইন
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => clearMutation.mutate()}
              className="rounded-lg p-1.5 text-blue-100 hover:bg-white/15 cursor-pointer"
              title="Clear chat"
              aria-label="Clear chat"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-blue-100 hover:bg-white/15 cursor-pointer"
              aria-label="Close support chat"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70 dark:bg-slate-950/50">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="rounded-2xl rounded-tl-sm bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 max-w-[90%]">
              হ্যালো! আমি <strong>Qora</strong>, আপনার টাকাকথা সহায়তা সহকারী। নিচের যেকোনো প্রশ্ন বা আপনার নিজের প্রশ্ন লিখুন।
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => send(q)}
                  className="rounded-full border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                'flex',
                m.sender === 'user' ? 'justify-end' : 'justify-start'
              )}
            >
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line',
                  m.sender === 'user'
                    ? 'bg-blue-600 text-white rounded-tr-sm'
                    : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-tl-sm'
                )}
              >
                {m.body}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-900"
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="আপনার প্রশ্ন লিখুন..."
          className="flex-1"
        />
        <Button type="submit" size="sm" loading={sendMutation.isPending} className="h-10 px-3.5 bg-blue-600 hover:bg-blue-700">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
