'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import { ROMAN } from '@/components/admin/ClassPicker';
import TestAnalysis, { type TestRow } from '@/components/admin/TestAnalysis';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';

interface ClassRisk { class_id: number; grade: number; academic_year: string; High: number; Medium: number; Low: number; total: number }
interface WeakTopic { topic_id: number; topic: string; subject: string; avg_pct: number; n: number; grade?: number }
interface Analytics { class_risk: ClassRisk[]; weak_topics: WeakTopic[]; assessments?: TestRow[] }

const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const tone = (pct: number) => (pct < 40 ? 'bg-red-400' : pct < 60 ? 'bg-amber-300' : 'bg-green-400');

function Tile({ label, value, note, alert }: { label: string; value: string; note?: string; alert?: boolean }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white px-5 py-4">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold leading-tight ${alert ? 'text-red-600' : ''}`}>{value}</p>
      {note && <p className="mt-0.5 truncate text-xs text-neutral-500">{note}</p>}
    </div>
  );
}

function RiskBar({ high, medium, low, total }: { high: number; medium: number; low: number; total: number }) {
  if (total === 0) return <div className="flex h-3 items-center text-xs text-neutral-400">No predictions yet</div>;
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`High ${high}, Medium ${medium}, Low ${low}`}>
      {high > 0 && <div className="bg-red-400" style={{ width: `${(high / total) * 100}%` }} />}
      {medium > 0 && <div className="bg-amber-300" style={{ width: `${(medium / total) * 100}%` }} />}
      {low > 0 && <div className="bg-green-400" style={{ width: `${(low / total) * 100}%` }} />}
    </div>
  );
}

export default function AnalyticsPage() {
  const q = useQuery<Analytics>({ queryKey: ['admin', 'analytics'], queryFn: () => api('GET', '/school-analytics') });
  const [subject, setSubject] = useState('');

  const all = q.data?.class_risk ?? [];
  const years = [...new Set(all.map((c) => c.academic_year))].sort();
  const year = years[years.length - 1] ?? '';
  const classes = all.filter((c) => !year || c.academic_year === year).sort((a, b) => a.grade - b.grade);
  const sum = (k: 'High' | 'Medium' | 'Low' | 'total') => classes.reduce((n, c) => n + c[k], 0);
  const total = sum('total');
  const high = sum('High');
  const worstClass = [...classes].filter((c) => c.total > 0 && c.High > 0).sort((a, b) => b.High / b.total - a.High / a.total)[0];

  const topics = q.data?.weak_topics ?? [];
  const subjects = [...new Set(topics.map((t) => t.subject))].sort();
  const shown = topics.filter((t) => !subject || t.subject === subject);
  const weakest = topics[0];

  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">School analytics</h1>
              <p className="text-xs text-neutral-500">Where students are at risk and which topics are weakest, to decide where to focus teaching.</p>
            </div>
          </div>

          {q.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>}
          {q.isLoading && <p className="text-sm text-neutral-500">Loading…</p>}

          {q.data && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Tile label="Students with a prediction" value={String(total)} note={`${classes.filter((c) => c.total > 0).length} of ${classes.length} classes`} />
              <Tile label="At high risk" value={total ? `${share(high, total)}%` : '—'} note={total ? `${high} of ${total} students` : 'No predictions yet'} alert={share(high, total) >= 25} />
              <Tile label="Class needing most attention" value={worstClass ? `Class ${ROMAN[worstClass.grade - 1]}` : '—'} note={worstClass ? `${worstClass.High} of ${worstClass.total} at high risk` : 'No one at high risk'} />
              <Tile label="Weakest topic" value={weakest ? `${weakest.avg_pct}%` : '—'} note={weakest ? `${weakest.topic} · ${weakest.subject}${weakest.grade ? ` · ${classLabel({ grade: weakest.grade })}` : ''}` : 'Not enough marks yet'} />
            </div>
          )}

          {q.data && (
            <section className={card}>
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <h2 className="text-sm font-semibold">Risk by class</h2>
                  <p className="mt-0.5 text-xs text-neutral-500">Share of students at High, Medium and Low overall risk.</p>
                </div>
                <div className="ml-auto flex gap-4 text-xs text-neutral-500">
                  <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-red-400" />High</span>
                  <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-300" />Medium</span>
                  <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-green-400" />Low</span>
                </div>
              </div>
              {classes.length === 0 ? (
                <p className="mt-4 text-sm text-neutral-500">No classes with students yet.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {classes.map((c) => (
                    <li key={c.class_id} className="flex items-center gap-4">
                      <span className="w-20 shrink-0 text-sm font-medium">Class {ROMAN[c.grade - 1]}</span>
                      <div className="flex-1"><RiskBar high={c.High} medium={c.Medium} low={c.Low} total={c.total} /></div>
                      <span className="w-44 shrink-0 text-right text-xs text-neutral-500">
                        {c.total > 0 ? (
                          <>
                            <span className="font-semibold text-red-600">{c.High}</span> high · <span className="font-semibold text-amber-700">{c.Medium}</span> med · <span className="font-semibold text-green-700">{c.Low}</span> low
                          </>
                        ) : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {q.data && <TestAnalysis rows={q.data.assessments ?? []} />}

          {q.data && (
            <section className={card}>
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <h2 className="text-sm font-semibold">Weakest topics</h2>
                  <p className="mt-0.5 text-xs text-neutral-500">Lowest average marks across the school, for topics assessed on at least 3 students.</p>
                </div>
                {subjects.length > 1 && (
                  <select aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={`${input} ml-auto`}>
                    <option value="">All subjects</option>
                    {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                )}
              </div>
              {shown.length === 0 ? (
                <p className="mt-4 text-sm text-neutral-500">Not enough marks yet. A topic needs marks for at least 3 students.</p>
              ) : (
                <table className="mt-4 w-full text-left text-sm">
                  <thead className="text-xs uppercase text-neutral-500">
                    <tr><th className="py-2 pr-4">Topic</th><th className="pr-4">Subject</th><th className="pr-4">Class</th><th className="pr-4">Average</th><th>Students</th></tr>
                  </thead>
                  <tbody>
                    {shown.map((t, i) => (
                      <tr key={t.topic_id} className="border-t border-neutral-100">
                        <td className="py-2 pr-4 font-medium"><span className="mr-2 text-xs text-neutral-400">{i + 1}</span>{t.topic}</td>
                        <td className="pr-4 text-neutral-600">{t.subject}</td>
                        <td className="pr-4 text-neutral-600">{t.grade ? classLabel({ grade: t.grade }) : '—'}</td>
                        <td className="pr-4">
                          <span className="flex items-center gap-2">
                            <span className="h-2 w-28 overflow-hidden rounded-full bg-neutral-100"><span className={`block h-full ${tone(t.avg_pct)}`} style={{ width: `${Math.min(100, Math.max(0, t.avg_pct))}%` }} /></span>
                            <span className="w-12 font-semibold">{t.avg_pct}%</span>
                          </span>
                        </td>
                        <td className="text-neutral-500">{t.n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
        </div>
      )}
    </RoleShell>
  );
}
