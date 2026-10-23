'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useChild } from '@/components/parent/ChildContext';
import { api } from '@/lib/api';
import type { Report } from '@/components/report/types';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';
const inp = 'w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm';

export default function ParentRequestPage() {
  const { child, children } = useChild();
  const qc = useQueryClient();
  const reportQ = useQuery<Report>({
    queryKey: ['student-report', child?.id],
    queryFn: () => api('GET', `/students/${child!.id}/report`),
    enabled: !!child,
  });
  const requestsQ = useQuery<{ id: number; topic_id: number | null; topic: string | null; kind: string; message: string | null; status: string; decided_at: string | null; reason: string | null }[]>({
    queryKey: ['student-requests', child?.id],
    queryFn: () => api('GET', `/student-requests`),
    enabled: !!child,
  });

  const [topicId, setTopicId] = useState('');
  const [kind, setKind] = useState('extra_practice');
  const [message, setMessage] = useState('');

  const mut = useMutation({
    mutationFn: () => api('POST', '/student-requests', { topic_id: topicId ? Number(topicId) : null, kind, message: message || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['student-requests', child?.id] });
      setMessage('');
      setTopicId('');
    },
  });

  if (children.length === 0) return <p className="text-sm text-neutral-600">No children linked yet.</p>;
  if (!child) return <p className="text-sm text-neutral-500">Loading…</p>;

  const topics = reportQ.data?.priorities ?? [];
  const requests = requestsQ.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Send a request</h1>
        <p className="text-sm text-neutral-500">Ask the teacher to assign extra practice for {child.name}.</p>
      </div>

      <section className={card}>
        <h2 className="mb-4 text-sm font-semibold">New request</h2>
        <div className="space-y-3">
          <div>
            <label htmlFor="req-topic" className="block text-xs font-semibold uppercase text-neutral-500 mb-1">Topic (optional)</label>
            <select id="req-topic" className={inp} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">— No specific topic —</option>
              {topics.map((t) => <option key={t.topic_id} value={t.topic_id}>{t.topic} ({t.subject})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-neutral-500 mb-1">Kind</label>
            <select aria-label="Request kind" className={inp} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="extra_practice">Extra practice</option>
              <option value="clarification">Clarification / extra help</option>
              <option value="reassessment">Reassessment</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-neutral-500 mb-1">Message (optional)</label>
            <textarea aria-label="Message" rows={3} className={inp} placeholder="Anything you'd like the teacher to know…" value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          {mut.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(mut.error as Error).message}</p>}
          {mut.isSuccess && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Request sent. The teacher will be in touch.</p>}
          <button disabled={mut.isPending} onClick={() => mut.mutate()} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-40">
            {mut.isPending ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </section>

      {/* Previous requests */}
      {requests.length > 0 && (
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold">Previous requests</h2>
          <ul className="space-y-3 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl border border-neutral-200 p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{r.topic ?? 'General'} · {r.kind.replace(/_/g, ' ')}</p>
                    {r.message && <p className="mt-0.5 text-neutral-600">{r.message}</p>}
                    {r.reason && <p className="mt-0.5 text-xs text-neutral-500">Response: {r.reason}</p>}
                  </div>
                  <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${r.status === 'approved' ? 'bg-green-100 text-green-800' : r.status === 'declined' ? 'bg-red-100 text-red-700' : 'bg-neutral-100 text-neutral-700'}`}>
                    {r.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
