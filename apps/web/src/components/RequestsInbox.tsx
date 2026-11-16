'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { kindLabel, statusLabel } from '@/lib/requestLabels';

export interface StudentRequest {
  id: number;
  student_id: number;
  student: string;
  topic: string;
  kind: string;
  message: string | null;
  status: 'pending' | 'approved' | 'declined';
  reason: string | null;
  created: string;
  decided: string | null;
}

const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const BADGE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800',
  approved: 'bg-green-100 text-green-800',
  declined: 'bg-red-100 text-red-700',
};

/** Requests from students and parents. Approving assigns the practice through the normal loop; declining needs a reason the family can read. */
export default function RequestsInbox() {
  const qc = useQueryClient();
  const list = useQuery<StudentRequest[]>({ queryKey: ['student-requests', 'staff'], queryFn: () => api('GET', '/student-requests') });
  const [declining, setDeclining] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [showDecided, setShowDecided] = useState(false);

  const decide = useMutation({
    mutationFn: (v: { id: number; action: 'approve' | 'decline'; reason?: string }) =>
      api('PATCH', `/student-requests/${v.id}`, { action: v.action, reason: v.reason }),
    onSuccess: () => {
      setDeclining(null);
      setReason('');
      qc.invalidateQueries({ queryKey: ['student-requests'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  if (list.isLoading) return <p role="status" className="text-sm text-neutral-500">{t('common.loading')}</p>;
  if (list.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(list.error as Error).message}</p>;

  const all = [...(list.data ?? [])].reverse(); // newest first
  const pending = all.filter((r) => r.status === 'pending');
  const decided = all.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-5">
      {decide.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(decide.error as Error).message}</p>}

      <section aria-labelledby="req-pending" className="rounded-2xl border border-neutral-200 bg-white p-5">
        <h2 id="req-pending" className="mb-3 text-sm font-semibold">{t('inbox.waiting', { n: pending.length })}</h2>
        {pending.length === 0 && <p className="text-sm text-neutral-500">{t('inbox.none')}</p>}
        <ul className="space-y-3">
          {pending.map((r) => (
            <li key={r.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
              <p className="font-medium">{r.student} · {r.topic}</p>
              <p className="text-xs text-neutral-500">{t('inbox.sent', { kind: kindLabel(r.kind), when: r.created })}</p>
              {r.message && <p className="mt-1 text-neutral-700">“{r.message}”</p>}
              {declining === r.id ? (
                <div className="mt-3 space-y-2">
                  <label htmlFor={`reason-${r.id}`} className="block text-xs font-semibold uppercase text-neutral-500">{t('inbox.reasonLabel')}</label>
                  <textarea id={`reason-${r.id}`} rows={2} maxLength={500} className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <div className="flex gap-2">
                    <button className={small} disabled={!reason.trim() || decide.isPending} onClick={() => decide.mutate({ id: r.id, action: 'decline', reason })}>{t('inbox.sendDecline')}</button>
                    <button className={small} onClick={() => { setDeclining(null); setReason(''); }}>{t('common.cancel')}</button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex gap-2">
                  <button className={small} disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, action: 'approve' })} aria-label={t('inbox.approveAria', { student: r.student })}>{t('inbox.approve')}</button>
                  <button className={small} disabled={decide.isPending} onClick={() => { setDeclining(r.id); setReason(''); }} aria-label={t('inbox.declineAria', { student: r.student })}>{t('inbox.decline')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {decided.length > 0 && (
        <section aria-labelledby="req-decided" className="rounded-2xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 id="req-decided" className="text-sm font-semibold">{t('inbox.decided', { n: decided.length })}</h2>
            <button className={small} aria-expanded={showDecided} onClick={() => setShowDecided((v) => !v)}>{showDecided ? t('inbox.hide') : t('inbox.show')}</button>
          </div>
          {showDecided && (
            <ul className="mt-3 space-y-2 text-sm">
              {decided.map((r) => (
                <li key={r.id} className="flex items-start gap-3 rounded-xl border border-neutral-200 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{r.student} · {r.topic}</p>
                    <p className="text-xs text-neutral-500">{t('inbox.decidedOn', { kind: kindLabel(r.kind), when: r.decided?.slice(0, 10) ?? '' })}</p>
                    {r.reason && <p className="mt-1 text-neutral-600">{t('inbox.reason', { reason: r.reason })}</p>}
                  </div>
                  <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${BADGE[r.status]}`}>{statusLabel(r.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
