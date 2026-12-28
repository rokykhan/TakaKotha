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

