'use client';

import { useMemo, useState } from 'react';
import { classLabel } from '@/lib/classLabel';

export interface TestRow {
  assessment_id: number;
  title: string;
  date: string;
  grade: number;
  subject: string;
  type: string;
  students: number;
  average: number;
  highest: number;
  lowest: number;
  passed: number;
  weak: number;
}

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const PAGE = 10;
const tone = (pct: number) => (pct < 40 ? 'bg-red-400' : pct < 60 ? 'bg-amber-300' : 'bg-green-400');

/** How each test or exam went: who sat it, the average and spread, how many passed and how many did badly. */
export default function TestAnalysis({ rows }: { rows: TestRow[] }) {
  const [grade, setGrade] = useState('');
  const [subject, setSubject] = useState('');
  const [page, setPage] = useState(1);
  const grades = useMemo(() => [...new Set(rows.map((r) => r.grade))].sort((a, b) => a - b), [rows]);
  const subjects = useMemo(() => [...new Set(rows.map((r) => r.subject))].sort(), [rows]);
  const shown = rows.filter((r) => (!grade || r.grade === Number(grade)) && (!subject || r.subject === subject));
  const sat = shown.reduce((n, r) => n + r.students, 0);
  const passed = shown.reduce((n, r) => n + r.passed, 0);
  const weak = shown.reduce((n, r) => n + r.weak, 0);
  const avg = sat ? Math.round((shown.reduce((n, r) => n + r.average * r.students, 0) / sat) * 10) / 10 : 0;
  const worst = [...shown].sort((a, b) => a.average - b.average)[0];
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const p = Math.min(page, pages);
  const slice = shown.slice((p - 1) * PAGE, p * PAGE);

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6" aria-label="Tests and exams">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-sm font-semibold">Tests &amp; exams</h2>
          <p className="mt-0.5 text-xs text-neutral-500">How each published test went. Weak means below the school&apos;s &ldquo;needs improvement&rdquo; line.</p>
        </div>
        <div className="ml-auto flex gap-2">
          <select aria-label="Filter tests by class" value={grade} onChange={(e) => { setGrade(e.target.value); setPage(1); }} className={input}>
            <option value="">All classes</option>
            {grades.map((g) => <option key={g} value={g}>{classLabel({ grade: g })}</option>)}
          </select>
          <select aria-label="Filter tests by subject" value={subject} onChange={(e) => { setSubject(e.target.value); setPage(1); }} className={input}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">No published tests yet. Results appear here once marks are published.</p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-neutral-50 px-3 py-2"><p className="text-xs text-neutral-500">Tests</p><p className="text-lg font-semibold">{shown.length}</p></div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2"><p className="text-xs text-neutral-500">Average score</p><p className="text-lg font-semibold">{sat ? `${avg}%` : '—'}</p></div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2"><p className="text-xs text-neutral-500">Passed</p><p className="text-lg font-semibold text-green-700">{sat ? `${Math.round((passed / sat) * 100)}%` : '—'}</p></div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2"><p className="text-xs text-neutral-500">Results that were weak</p><p className="text-lg font-semibold text-red-600">{weak}</p></div>
          </div>
          {worst && shown.length > 1 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Lowest average: <strong>{worst.title}</strong>, {classLabel(worst)} {worst.subject}, at {worst.average}%. {worst.weak > 0 ? `${worst.weak} of ${worst.students} students did badly.` : ''}
            </p>
          )}
          {shown.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">No tests match these filters.</p>
          ) : (
            <table className="mt-4 w-full text-left text-sm">
              <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr><th className="px-3 py-2">Test</th><th className="pr-3">Class</th><th className="pr-3">Date</th><th className="pr-3">Students</th><th className="pr-3">Average</th><th className="pr-3">Highest / lowest</th><th className="pr-3">Passed</th><th className="pr-3">Weak</th></tr>
              </thead>
              <tbody>
                {slice.map((r) => (
                  <tr key={r.assessment_id} className="border-t border-neutral-100">
                    <td className="px-3 py-2"><span className="font-medium">{r.title}</span><span className="block text-xs text-neutral-500">{r.subject} · {r.type}</span></td>
                    <td className="pr-3">{classLabel(r)}</td>
                    <td className="pr-3 tabular-nums text-neutral-600">{r.date}</td>
                    <td className="pr-3 tabular-nums">{r.students}</td>
                    <td className="pr-3">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-20 overflow-hidden rounded-full bg-neutral-100"><span className={`block h-full rounded-full ${tone(r.average)}`} style={{ width: `${Math.min(100, r.average)}%` }} /></span>
                        <span className="tabular-nums font-medium">{r.average}%</span>
                      </span>
                    </td>
                    <td className="pr-3 tabular-nums text-neutral-600">{r.highest}% / {r.lowest}%</td>
                    <td className="pr-3 tabular-nums">{r.passed} of {r.students}</td>
                    <td className={`pr-3 tabular-nums ${r.weak ? 'font-semibold text-red-600' : 'text-neutral-400'}`}>{r.weak}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {shown.length > PAGE && (
            <div className="mt-3 flex items-center justify-end gap-3 text-sm text-neutral-600">
              <span>{(p - 1) * PAGE + 1}–{Math.min(p * PAGE, shown.length)} of {shown.length}</span>
              <button type="button" disabled={p <= 1} onClick={() => setPage(p - 1)} className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold disabled:opacity-40">‹ Previous</button>
              <button type="button" disabled={p >= pages} onClick={() => setPage(p + 1)} className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold disabled:opacity-40">Next ›</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
