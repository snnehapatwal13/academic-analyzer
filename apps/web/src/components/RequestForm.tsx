'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Report } from '@/components/report/types';
import { api } from '@/lib/api';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';
const inp = 'w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm';
const KINDS = ['Help with this topic', 'A short topic test'];

interface Req { id: number; student_id: number; student: string; topic: string | null; kind: string; message: string | null; status: string; reason: string | null }

/** The "send a request" form and the list of earlier requests. Used by the student page and the parent page. */
export default function RequestForm({ studentId, who, family }: { studentId: number; who: string; family: boolean }) {
  const qc = useQueryClient();
  const reportQ = useQuery<Report>({ queryKey: ['student-report', studentId], queryFn: () => api('GET', `/students/${studentId}/report`) });
  const requestsQ = useQuery<Req[]>({ queryKey: ['student-requests', studentId], queryFn: () => api('GET', '/student-requests') });

  const [topicId, setTopicId] = useState('');
  const [kind, setKind] = useState(KINDS[0]);
  const [message, setMessage] = useState('');

  const mut = useMutation({
    mutationFn: () => api('POST', '/student-requests', { topic_id: Number(topicId), kind, message: message || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['student-requests'] });
      setMessage('');
      setTopicId('');
    },
  });

  const topics = reportQ.data?.priorities ?? [];
  const requests = (requestsQ.data ?? []).filter((r) => r.student_id === studentId);

  return (
    <div className="space-y-6">
      <section className={card}>
        <h2 className="mb-4 text-sm font-semibold">New request</h2>
        <div className="space-y-3">
          <div>
            <label htmlFor="req-topic" className="mb-1 block text-xs font-semibold uppercase text-neutral-500">Topic</label>
            <select id="req-topic" className={inp} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">— Choose a topic —</option>
              {topics.map((t) => <option key={t.topic_id} value={t.topic_id}>{t.topic} ({t.subject})</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="req-kind" className="mb-1 block text-xs font-semibold uppercase text-neutral-500">Kind</label>
            <select id="req-kind" aria-label="Request kind" className={inp} value={kind} onChange={(e) => setKind(e.target.value)}>
              {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="req-message" className="mb-1 block text-xs font-semibold uppercase text-neutral-500">Message (optional)</label>
            <textarea id="req-message" aria-label="Message" rows={3} className={inp} placeholder={family ? `Anything you'd like the teacher to know about ${who}…` : "Anything you'd like the teacher to know…"} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          {mut.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(mut.error as Error).message}</p>}
          {mut.isSuccess && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Request sent. The teacher will be in touch.</p>}
          <button disabled={mut.isPending || !topicId} onClick={() => mut.mutate()} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-40">
            {mut.isPending ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </section>

      {requests.length > 0 && (
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold">Previous requests</h2>
          <ul className="space-y-3 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl border border-neutral-200 p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{r.topic ?? 'General'} · {r.kind}</p>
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
