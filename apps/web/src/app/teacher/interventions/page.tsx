'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { PracticeActions, PracticeResult, ResultSummary, Stage, STAGES } from '@/components/workspace/practice';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';

interface Row {
  id: number;
  rec_id: number;
  student_id: number;
  student: string;
  topic: string | null;
  subject: string | null;
  status: 'assigned' | 'in_progress' | 'completed' | 'reassessed';
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  reassessment_id: number | null;
  result: PracticeResult | null;
}

const PAGE = 10;
const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const today = () => new Date().toISOString().slice(0, 10);
const overdue = (r: Row) => !!r.due_date && r.due_date < today() && (r.status === 'assigned' || r.status === 'in_progress');
// Needs-your-action first: reassessments to mark, then overdue practice, then the rest, finished ones last.
const URGENCY: Record<string, number> = { completed: 0, in_progress: 2, assigned: 3, reassessed: 4 };
const rank = (r: Row) => (overdue(r) ? 1 : URGENCY[r.status]);

export default function InterventionsPage() {
  const ws = useWorkspace();
  const [status, setStatus] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [status, term, ws.classId, ws.section]);

  const q = useQuery<Row[]>({
    queryKey: ['interventions', ws.classId, ws.section],
    queryFn: () => api('GET', `/interventions?class_id=${ws.classId}${ws.section ? `&section=${encodeURIComponent(ws.section)}` : ''}`),
    enabled: ws.classId !== null,
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const count = (s: string) => all.filter((r) => r.status === s).length;
  const rows = useMemo(() => {
    const t = term.trim().toLowerCase();
    return all
      .filter((r) => (!status || r.status === status) && (!t || r.student.toLowerCase().includes(t) || (r.topic ?? '').toLowerCase().includes(t)))
      .sort((a, b) => rank(a) - rank(b) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));
  }, [all, status, term]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);

  if (ws.loading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <p className="text-sm text-neutral-600">You have no classes assigned yet.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Practice tracker</h1>
        <p className="text-sm text-neutral-500">Each student works on up to three topics at a time. Assign practice from a student&apos;s report; follow it here.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Stage filter">
          {[['', `All (${all.length})`], ...STAGES.map(([k, label]) => [k, `${label} (${count(k)})`])].map(([v, label]) => (
            <button key={v} aria-pressed={status === v} onClick={() => setStatus(v)} className={`rounded-full px-3 py-1 text-sm font-medium ${status === v ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`}>{label}</button>
          ))}
        </div>
        <input aria-label="Search practice" placeholder="Search student or topic" value={term} onChange={(e) => setTerm(e.target.value)} className={`${input} ml-auto w-64`} />
      </div>

      {q.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>
      ) : q.isLoading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : all.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          No practice has been assigned yet. Open a student from the <Link href="/teacher/risk-queue" className="underline">risk queue</Link> and assign practice to one of their priority topics.
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-neutral-500">Nothing matches.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Practice cycles</caption>
            <thead className="bg-neutral-50 text-xs uppercase text-neutral-500"><tr><th className="px-4 py-2">Student and topic</th><th>Stage</th><th>Dates</th><th>Before → after</th><th className="pr-4">Next step</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-neutral-100 align-top">
                  <td className="px-4 py-2">
                    <Link href={`/teacher/students/${r.student_id}`} className="font-medium hover:underline">{r.student}</Link>
                    <span className="block text-xs text-neutral-500">{r.topic ?? 'Practice'}{r.subject ? ` · ${r.subject}` : ''}</span>
                  </td>
                  <td className="py-2"><Stage status={r.status} /></td>
                  <td className="py-2 text-xs tabular-nums">
                    {r.start_date ?? '—'} → {r.due_date ?? '—'}
                    {overdue(r) && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800">overdue</span>}
                  </td>
                  <td className="py-2">{r.status === 'reassessed' ? <ResultSummary result={r.result} subject={r.subject} /> : <span className="text-xs text-neutral-400">after the reassessment</span>}</td>
                  <td className="py-2 pr-4"><PracticeActions practice={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > PAGE && (
        <div className="flex items-center gap-3 text-sm">
          <button className={small} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className={small} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
