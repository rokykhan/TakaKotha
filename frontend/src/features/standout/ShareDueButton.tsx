import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { Modal } from '@/components/Modal';
import { Button, Input } from '@/components/ui';
import { useUiStore } from '@/stores/uiStore';

interface LinkStatus {
  expires_at: string;
  response: 'confirmed' | 'disputed' | null;
  response_note: string | null;
  response_outdated: boolean;
}

/** Creates the private "দুই পক্ষের খাতা" link for one person and shows their reply. */
export function ShareDueButton({ accountId, personId, personName }: { accountId: number; personId: number; personName: string }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const pushToast = useUiStore((s) => s.pushToast);
  const queryClient = useQueryClient();
  const path = `/accounts/${accountId}/people/${personId}/share-link`;
  const key = ['share-link', accountId, personId];
  const status = useQuery({ queryKey: key, enabled: open, queryFn: () => apiRequest<{ data: LinkStatus | null }>(path) });
  const onError = (e: unknown) => pushToast('error', e instanceof ApiError ? e.message : 'করা যায়নি');

  const create = useMutation({
    mutationFn: () => apiRequest<{ token: string }>(path, { method: 'POST' }),
    onSuccess: (res) => {
      // The token goes after "#", so it is never sent to the web server.
      setUrl(`${window.location.origin}/d#${res.token}`);
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError,
  });
  const revoke = useMutation({
    mutationFn: () => apiRequest(path, { method: 'DELETE' }),
    onSuccess: () => {
      setUrl('');
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError,
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      pushToast('success', 'লিংক কপি হয়েছে');
    } catch {
      pushToast('info', 'লিংকটি সিলেক্ট করে কপি করুন');
    }
  };

  const link = status.data?.data;

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Link2 className="h-3.5 w-3.5" />
        হিসাব মেলান
      </Button>
      <Modal open={open} onClose={() => { setOpen(false); setUrl(''); }} title={`${personName} — দুই পক্ষের খাতা`} maxWidthClass="max-w-md">
        <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
          <p>
            এই লিংক যার কাছে থাকবে, সে {personName}-এর সব দেনা-পাওনা দেখতে পারবে। অন্য কারও হিসাব বা আপনার নোট দেখা যাবে না।
            লিংক ৩০ দিন চলবে।
          </p>
          {link && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3 space-y-1">
              <p className="font-semibold">
                {link.response === 'confirmed' ? '✅ বলেছেন: ঠিক আছে' : link.response === 'disputed' ? '⚠️ বলেছেন: ভুল আছে' : 'এখনো উত্তর আসেনি'}
              </p>
              {link.response_note && <p>“{link.response_note}”</p>}
              {link.response_outdated && <p className="text-amber-600">উত্তরের পরে হিসাব বদলেছে।</p>}
            </div>
          )}
          {url ? (
            <div className="space-y-2">
              <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              <Button onClick={() => void copy()}>লিংক কপি করুন</Button>
            </div>
          ) : (
            <Button onClick={() => create.mutate()} disabled={create.isPending}>
              {link ? 'নতুন লিংক তৈরি করুন (আগেরটি বন্ধ হবে)' : 'লিংক তৈরি করুন'}
            </Button>
          )}
          {link && (
            <Button variant="secondary" onClick={() => revoke.mutate()} disabled={revoke.isPending}>
              লিংক বন্ধ করুন
            </Button>
          )}
        </div>
      </Modal>
    </>
  );
}
