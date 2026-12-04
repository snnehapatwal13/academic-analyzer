'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { BAND_STYLE } from '@/components/workspace/risk';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface Cell {
  pct: number;
  band: string;
  provisional: boolean;
  n: number;
}
interface Taken { id: number; title: string; date: string; type: string; max_marks: number; students: number; average: number | null; highest: number | null; lowest: number | null; passed: number }
interface Heatmap {
  subject_id: number;
  assessment_id?: number | null;
  assessments?: Taken[];
  bands?: { strong: number; average: number; needs_improvement: number };
  topics: { id: number; name: string; domain: string; exam_weight: number }[];
  students: { student_id: number; name: string; admission_no: string | null; cells: (Cell | null)[]; overall?: number | null; overall_band?: string | null; tests?: Record<string, number | null> }[];
}

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';

export default function HeatmapPage() {
  const ws = useWorkspace();
  const [subject, setSubject] = useState('');
  const [term, setTerm] = useState('');
  const [test, setTest] = useState('');                  // '' = every assessment so far (overall)
  const subjectId = subject || (ws.subjects[0] ? String(ws.subjects[0].id) : '');
  useEffect(() => { setSubject(''); setTest(''); }, [ws.classId]);

  const params = new URLSearchParams({ subject_id: subjectId });
  if (ws.section) params.set('section', ws.section);
  if (test) params.set('assessment_id', test);
  const q = useQuery<Heatmap>({
    queryKey: ['heatmap', ws.classId, subjectId, ws.section, test],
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

  const taken = d?.assessments ?? [];
  const chosen = taken.find((a) => String(a.id) === test);
  const bandOf = (p: number) => { const b = d?.bands ?? { strong: 80, average: 60, needs_improvement: 40 }; return p >= b.strong ? 'Strong' : p >= b.average ? 'Average' : p >= b.needs_improvement ? 'Needs improvement' : 'Weak'; };
  const overallAvg = useMemo(() => {
    const v = (d?.students ?? []).map((s) => s.overall).filter((x): x is number => typeof x === 'number');
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  }, [d]);

  if (ws.loading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <p className="text-sm text-neutral-600">You have no classes assigned yet.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Topic heatmap</h1>
        <p className="text-sm text-neutral-500">Every student against every topic of one subject, across the tests taken. {ws.cls ? classLabel(ws.cls) : ''}{ws.section ? ` · Section ${ws.section}` : ''}.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Subject" className={input} value={subjectId} onChange={(e) => { setSubject(e.target.value); setTest(''); }}>
          {ws.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {taken.length > 0 && (
          <select aria-label="Assessment" className={input} value={test} onChange={(e) => setTest(e.target.value)}>
            <option value="">All assessments ({taken.length})</option>
            {taken.map((a) => <option key={a.id} value={a.id}>{a.title} · {a.date}</option>)}
          </select>
        )}
        {taken.length > 0 && (
          <span className="text-xs text-neutral-600" aria-live="polite">
            {chosen
              ? <>{chosen.type ? `${chosen.type} · ` : ''}out of {chosen.max_marks} · class average <strong className="tabular-nums">{chosen.average ?? '–'}%</strong> · {chosen.passed} of {chosen.students} passed · {chosen.highest ?? '–'}% / {chosen.lowest ?? '–'}% highest / lowest</>
              : <>{taken.length} test{taken.length === 1 ? '' : 's'} so far · class average <strong className="tabular-nums">{overallAvg ?? '–'}%</strong></>}
          </span>
        )}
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
                <th rowSpan={2} className="min-w-16 px-1 text-sm font-semibold" title={chosen ? `Result in ${chosen.title}` : 'Total marks over every test so far'}>{chosen ? 'Result' : 'Overall'}</th>
                {groups.map((g, i) => <th key={i} colSpan={g.span} className="rounded bg-neutral-100 px-1 py-1 font-semibold text-neutral-700">{g.domain}</th>)}
              </tr>
              <tr>{d.topics.map((t) => <th key={t.id} title={`${t.name} (${Math.round(t.exam_weight * 100)}% of the exam)`} className="min-w-20 max-w-28 px-1 font-medium text-neutral-600">{t.name}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(({ s }) => (
                <tr key={s.student_id}>
                  <th scope="row" className="sticky left-0 bg-white px-3 py-1 text-left text-sm font-medium"><Link href={`/teacher/students/${s.student_id}`} className="hover:underline">{s.name}</Link></th>
                  {typeof s.overall === 'number' ? (
                    <td aria-label={`${s.name}, ${chosen ? chosen.title : 'overall'}: ${Math.round(s.overall)}%`} className={`rounded px-1 py-1.5 font-bold tabular-nums ${BAND_STYLE[s.overall_band ?? bandOf(s.overall)] ?? 'bg-neutral-100'}`}>{Math.round(s.overall)}%</td>
                  ) : <td className="rounded bg-neutral-100 px-1 py-1.5 text-neutral-600">–</td>}
                  {s.cells.map((c, i) => c ? (
                    <td key={i} aria-label={`${s.name}, ${d.topics[i].name}: ${Math.round(c.pct)}%, ${c.band}${c.provisional ? ', provisional' : ''}`}
                      title={`${d.topics[i].name}: ${c.pct}% · ${c.band} · ${c.n} assessment${c.n === 1 ? '' : 's'}${c.provisional ? ' (provisional)' : ''}`}
                      className={`rounded px-1 py-1.5 font-semibold tabular-nums ${BAND_STYLE[c.band] ?? 'bg-neutral-100'} ${c.provisional ? 'outline-2 -outline-offset-2 outline-dashed outline-neutral-600' : ''}`}>
                      {Math.round(c.pct)}
                    </td>
                  ) : <td key={i} aria-label={`${s.name}, ${d.topics[i].name}: no result`} className="rounded bg-neutral-100 px-1 py-1.5 text-neutral-600">–</td>)}
                </tr>
              ))}
              <tr>
                <th scope="row" className="sticky left-0 bg-white px-3 py-1 text-left text-sm font-semibold">Class average</th>
                <td className="px-1 py-1.5 font-bold tabular-nums">{overallAvg !== null ? `${overallAvg}%` : '–'}</td>
                {averages.map((a, i) => <td key={i} title={a ? `${a.n} students with a result` : undefined} className="px-1 py-1.5 font-semibold tabular-nums">{a ? a.avg : '–'}</td>)}
              </tr>
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-4 text-sm text-neutral-500">No student matches.</p>}
        </div>
      )}

      {d && d.students.length > 0 && test === '' && taken.length > 0 && (
        <section className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white p-4" aria-label="Results by assessment">
          <h2 className="text-sm font-semibold">Results by assessment</h2>
          <p className="mt-0.5 text-xs text-neutral-500">Each student&apos;s total % in every test, in the order they were taken.</p>
          <table className="mt-3 w-full border-separate border-spacing-1 text-center text-xs">
            <caption className="sr-only">Each student&apos;s result in every test</caption>
            <thead>
              <tr>
                <th className="px-3 text-left text-sm font-semibold">Student</th>
                {taken.map((a) => <th key={a.id} title={`${a.title} · ${a.date}`} className="min-w-20 max-w-28 px-1 font-medium text-neutral-600">{a.title}<span className="block font-normal text-neutral-400">{a.date}</span></th>)}
                <th className="min-w-16 px-1 text-sm font-semibold">Overall</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s }) => (
                <tr key={s.student_id}>
                  <th scope="row" className="px-3 py-1 text-left text-sm font-medium">{s.name}</th>
                  {taken.map((a) => {
                    const v = s.tests?.[String(a.id)];
                    return typeof v === 'number'
                      ? <td key={a.id} aria-label={`${s.name}, ${a.title}: ${Math.round(v)}%`} className={`rounded px-1 py-1.5 font-semibold tabular-nums ${BAND_STYLE[bandOf(v)] ?? ''}`}>{Math.round(v)}%</td>
                      : <td key={a.id} aria-label={`${s.name}, ${a.title}: absent`} className="rounded bg-neutral-100 px-1 py-1.5 text-neutral-500">–</td>;
                  })}
                  {typeof s.overall === 'number' ? <td className={`rounded px-1 py-1.5 font-bold tabular-nums ${BAND_STYLE[s.overall_band ?? bandOf(s.overall)] ?? ''}`}>{Math.round(s.overall)}%</td> : <td className="rounded bg-neutral-100 px-1 py-1.5 text-neutral-500">–</td>}
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-3 py-1 text-left text-sm font-semibold">Class average</th>
                {taken.map((a) => <td key={a.id} className="px-1 py-1.5 font-semibold tabular-nums">{a.average !== null ? `${a.average}%` : '–'}</td>)}
                <td className="px-1 py-1.5 font-bold tabular-nums">{overallAvg !== null ? `${overallAvg}%` : '–'}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
