'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { RISK_BADGE } from '@/components/workspace/risk';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface Row {
  student_id: number;
  name: string;
  admission_no: string | null;
  predicted: number;
  low: number;
  high: number;
  confidence: string;
  risk: 'High' | 'Medium' | 'Low';
  trend: string | null;
  gap_to_target: number;
  target: number | null;
  escalation: string[];
  top_priority: string | null;
  subject: string;
}

const PAGE = 10;
const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const SORTS: Record<string, { label: string; fn: (a: Row, b: Row) => number }> = {
  risk: { label: 'Highest risk first', fn: () => 0 }, // the server already sorts High risk first, then by the gap
  gap: { label: 'Biggest gap to target', fn: (a, b) => b.gap_to_target - a.gap_to_target },
  predicted: { label: 'Lowest predicted score', fn: (a, b) => a.predicted - b.predicted },
  name: { label: 'Name', fn: (a, b) => a.name.localeCompare(b.name) },
};

export default function RiskQueuePage() {
  const ws = useWorkspace();
  const [subject, setSubject] = useState('');
  const [risk, setRisk] = useState('');
  const [term, setTerm] = useState('');
  const [sort, setSort] = useState('risk');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [subject, risk, term, sort, ws.classId, ws.section]);
  useEffect(() => {      // the dashboard cards link here with ?level=High or ?level=Medium
    const l = new URLSearchParams(window.location.search).get('level');
    if (l === 'High' || l === 'Medium' || l === 'Low') setRisk(l);
  }, []);

  const params = new URLSearchParams();
  if (subject) params.set('subject_id', subject);
  if (ws.section) params.set('section', ws.section);
  const q = useQuery<{ queue: Row[] }>({
    queryKey: ['risk-queue', ws.classId, subject, ws.section],
    queryFn: () => api('GET', `/classes/${ws.classId}/risk-queue${params.size ? `?${params}` : ''}`),
    enabled: ws.classId !== null,
  });

  const all = useMemo(() => q.data?.queue ?? [], [q.data]);
  const counts = useMemo(() => ({ High: all.filter((r) => r.risk === 'High').length, Medium: all.filter((r) => r.risk === 'Medium').length, Low: all.filter((r) => r.risk === 'Low').length }), [all]);
  const rows = useMemo(() => {
    const t = term.trim().toLowerCase();
    const filtered = all.filter((r) => (!risk || r.risk === risk) && (!t || r.name.toLowerCase().includes(t) || (r.admission_no ?? '').toLowerCase().includes(t)));
    return [...filtered].sort(SORTS[sort].fn); // a stable sort keeps the server's order for ties
  }, [all, risk, term, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);

  if (ws.loading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <p className="text-sm text-neutral-600">You have no classes assigned yet.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Risk queue</h1>
        <p className="text-sm text-neutral-500">Who to look at first. {ws.cls ? classLabel(ws.cls) : ''}{ws.section ? ` · Section ${ws.section}` : ''}.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Subject" className={input} value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">Overall</option>
          {ws.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <div className="flex gap-1" role="group" aria-label="Risk filter">
          {[['', `All (${all.length})`], ['High', `High (${counts.High})`], ['Medium', `Medium (${counts.Medium})`], ['Low', `Low (${counts.Low})`]].map(([v, label]) => (
            <button key={v} aria-pressed={risk === v} onClick={() => setRisk(v)} className={`rounded-full px-3 py-1 text-sm font-medium ${risk === v ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`}>
              {label}
            </button>
          ))}
        </div>
        <select aria-label="Sort by" className={input} value={sort} onChange={(e) => setSort(e.target.value)}>
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input aria-label="Search students" placeholder="Search name or admission no." value={term} onChange={(e) => setTerm(e.target.value)} className={`${input} ml-auto w-64`} />
      </div>

      {q.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>
      ) : q.isLoading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : all.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          No predictions {subject ? 'for this subject ' : ''}yet. They appear once marks have been published for the students in this {ws.section ? 'section' : 'class'}.
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-neutral-500">No student matches.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Students by risk, {all[0]?.subject}</caption>
            <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
              <tr><th className="px-4 py-2">Student</th><th>Risk</th><th>Predicted</th><th>Trend</th><th>Gap to target</th><th className="pr-4">Focus topic</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.student_id} className="border-t border-neutral-100 align-top">
                  <td className="px-4 py-2"><Link href={`/teacher/students/${r.student_id}`} className="font-medium hover:underline">{r.name}</Link><span className="block text-xs text-neutral-500">{r.admission_no}</span></td>
                  <td className="py-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BADGE[r.risk]}`}>{r.risk}</span>
                    {r.escalation.length > 0 && (
                      <details className="mt-1 text-xs text-neutral-600">
                        <summary className="cursor-pointer">Why</summary>
                        <ul className="mt-1 list-disc pl-4">{r.escalation.map((e) => <li key={e}>{e}</li>)}</ul>
                      </details>
                    )}
                  </td>
                  <td className="py-2 tabular-nums">
                    <span className="font-medium">{r.low}–{r.high}%</span>
                    <span className="block text-xs text-neutral-500">about {r.predicted}% · {r.confidence} confidence</span>
                  </td>
                  <td className="py-2">{r.trend ?? '—'}</td>
                  <td className="py-2 tabular-nums">
                    {r.gap_to_target > 0 ? `${r.gap_to_target} below` : 'on target'}
                    {r.target !== null && <span className="block text-xs text-neutral-500">own target {r.target}%</span>}
                  </td>
                  <td className="py-2 pr-4">{r.top_priority ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex items-center gap-3 text-sm">
          <span aria-label="Showing" className="text-neutral-600">Showing {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, rows.length)} of {rows.length}</span>
          {pages > 1 && (
            <>
              <button className={small} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button className={small} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
