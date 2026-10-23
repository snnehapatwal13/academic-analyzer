'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';

interface Cell {
  pct: number;
  band: string;
  provisional: boolean;
  n: number;
}
interface Heatmap {
  subject_id: number;
  topics: { id: number; name: string; domain: string; exam_weight: number }[];
  students: { student_id: number; name: string; admission_no: string | null; cells: (Cell | null)[] }[];
}

const BAND_STYLE: Record<string, string> = {
  Strong: 'bg-green-200 text-green-900',
  Average: 'bg-lime-100 text-lime-900',
  'Needs improvement': 'bg-amber-200 text-amber-900',
  Weak: 'bg-red-200 text-red-900',
};
const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';

export default function HeatmapPage() {
  const ws = useWorkspace();
  const [subject, setSubject] = useState('');
  const [term, setTerm] = useState('');
  const subjectId = subject || (ws.subjects[0] ? String(ws.subjects[0].id) : '');
  useEffect(() => setSubject(''), [ws.classId]);

  const params = new URLSearchParams({ subject_id: subjectId });
  if (ws.section) params.set('section', ws.section);
  const q = useQuery<Heatmap>({
    queryKey: ['heatmap', ws.classId, subjectId, ws.section],
    queryFn: () => api('GET', `/classes/${ws.classId}/topic-heatmap?${params}`),
    enabled: ws.classId !== null && subjectId !== '',
  });

  const d = q.data;
  const rows = useMemo(() => (d?.students ?? []).map((s, i) => ({ s, i })).filter(({ s }) => !term.trim() || `${s.name} ${s.admission_no ?? ''}`.toLowerCase().includes(term.trim().toLowerCase())), [d, term]);
  const groups = useMemo(() => {
    const out: { domain: string; span: number }[] = [];
    (d?.topics ?? []).forEach((t) => (out.length && out[out.length - 1].domain === t.domain ? out[out.length - 1].span++ : out.push({ domain: t.domain, span: 1 })));
    return out;
  }, [d]);
  const averages = useMemo(
    () => (d?.topics ?? []).map((_, c) => {
      const vals = (d?.students ?? []).map((s) => s.cells[c]).filter((x): x is Cell => !!x);
      return vals.length ? { avg: Math.round((vals.reduce((a, b) => a + b.pct, 0) / vals.length) * 10) / 10, n: vals.length } : null;
    }),
    [d],
  );

  if (ws.loading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <p className="text-sm text-neutral-600">You have no classes assigned yet.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Topic heatmap</h1>
        <p className="text-sm text-neutral-500">Every student against every topic of one subject. Class {ws.cls?.grade}{ws.section ? ` · Section ${ws.section}` : ''}.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Subject" className={input} value={subjectId} onChange={(e) => setSubject(e.target.value)}>
          {ws.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input aria-label="Search students" placeholder="Search name or admission no." value={term} onChange={(e) => setTerm(e.target.value)} className={`${input} ml-auto w-64`} />
      </div>
      <ul className="flex flex-wrap items-center gap-3 text-xs" aria-label="Legend">
        {Object.entries(BAND_STYLE).map(([band, style]) => <li key={band} className={`rounded px-2 py-0.5 font-medium ${style}`}>{band}</li>)}
        <li className="rounded bg-white px-2 py-0.5 font-medium text-neutral-700 outline-2 outline-dashed outline-neutral-500">Dashed outline: provisional (too few assessments yet)</li>
        <li className="rounded bg-neutral-100 px-2 py-0.5 text-neutral-500">– no result</li>
      </ul>

      {ws.subjects.length === 0 ? (
        <p className="text-sm text-neutral-500">This class has no subjects yet.</p>
      ) : q.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>
      ) : !d ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : d.students.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">There are no students to show for this {ws.section ? 'section' : 'class'} yet.</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
          <table className="w-full border-separate border-spacing-1 text-center text-xs">
            <caption className="sr-only">Topic results by student</caption>
            <thead>
              <tr>
                <th rowSpan={2} className="sticky left-0 bg-white px-3 text-left text-sm font-semibold">Student</th>
                {groups.map((g, i) => <th key={i} colSpan={g.span} className="rounded bg-neutral-100 px-1 py-1 font-semibold text-neutral-700">{g.domain}</th>)}
              </tr>
              <tr>{d.topics.map((t) => <th key={t.id} title={`${t.name} (${Math.round(t.exam_weight * 100)}% of the exam)`} className="min-w-20 max-w-28 px-1 font-medium text-neutral-600">{t.name}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(({ s }) => (
                <tr key={s.student_id}>
                  <th scope="row" className="sticky left-0 bg-white px-3 py-1 text-left text-sm font-medium">{s.name}</th>
                  {s.cells.map((c, i) => c ? (
                    <td key={i} aria-label={`${s.name}, ${d.topics[i].name}: ${Math.round(c.pct)}%, ${c.band}${c.provisional ? ', provisional' : ''}`}
                      title={`${d.topics[i].name}: ${c.pct}% · ${c.band} · ${c.n} assessment${c.n === 1 ? '' : 's'}${c.provisional ? ' (provisional)' : ''}`}
                      className={`rounded px-1 py-1.5 font-semibold tabular-nums ${BAND_STYLE[c.band] ?? 'bg-neutral-100'} ${c.provisional ? 'outline-2 -outline-offset-2 outline-dashed outline-neutral-600' : ''}`}>
                      {Math.round(c.pct)}
                    </td>
                  ) : <td key={i} aria-label={`${s.name}, ${d.topics[i].name}: no result`} className="rounded bg-neutral-100 px-1 py-1.5 text-neutral-400">–</td>)}
                </tr>
              ))}
              <tr>
                <th scope="row" className="sticky left-0 bg-white px-3 py-1 text-left text-sm font-semibold">Class average</th>
                {averages.map((a, i) => <td key={i} title={a ? `${a.n} students with a result` : undefined} className="px-1 py-1.5 font-semibold tabular-nums">{a ? a.avg : '–'}</td>)}
              </tr>
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-4 text-sm text-neutral-500">No student matches.</p>}
        </div>
      )}
    </div>
  );
}
