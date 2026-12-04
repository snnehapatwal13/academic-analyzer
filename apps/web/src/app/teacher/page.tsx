'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RISK_BADGE } from '@/components/workspace/risk';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface Dashboard {
  class: { id: number; grade: number; academic_year: string };
  section: string | null;
  summary: { students: number; high: number; medium: number; low: number; predicted_average: number; interventions_running: number; reassessments_to_mark: number; last_recompute: string | null };
  risk_by_subject: { subject_id: number; subject: string; high: number; medium: number; low: number; no_data: number }[];
  needs_attention: { student_id: number; name: string; predicted: number; low: number; high: number; risk: string; gap_to_target: number; top_priority: string | null }[];
  schedule: { kind: 'assessment' | 'marks_due' | 'practice_due' | 'reassessment'; date: string; title: string; detail: string; assessment_id: number | null }[];
  activity: { at: string; who: string; what: string }[];
  trend: { date: string; predicted_average: number; students: number }[];
  weakest_topics: { topic_id: number; topic: string; subject: string; average: number; students: number; below: number }[];
}

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';
const KIND: Record<string, { label: string; style: string }> = {
  assessment: { label: 'Assessment', style: 'bg-blue-100 text-blue-800' },
  marks_due: { label: 'Marks due', style: 'bg-red-100 text-red-800' },
  practice_due: { label: 'Practice due', style: 'bg-amber-100 text-amber-800' },
  reassessment: { label: 'Reassessment', style: 'bg-purple-100 text-purple-800' },
};

function Stat({ label, value, tone = '', hint, href }: { label: string; value: React.ReactNode; tone?: string; hint?: string; href?: string }) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase text-neutral-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] leading-snug text-neutral-500">{hint}</p>}
      {href && <p className="mt-1 text-[11px] font-semibold text-[var(--theme-primary)]">See the students →</p>}
    </>
  );
  return href ? <Link href={href} className={`${card} block hover:border-neutral-400`}>{body}</Link> : <div className={card}>{body}</div>;
}

function RiskBars({ rows, total }: { rows: Dashboard['risk_by_subject']; total: number }) {
  if (total === 0) return <p className="text-sm text-neutral-500">No students to show.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.subject_id}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-medium">{r.subject}</span>
            <span className="text-xs text-neutral-600">
              {r.high} High · {r.medium} Medium · {r.low} Low{r.no_data ? ` · ${r.no_data} no data` : ''}
            </span>
          </div>
          <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`${r.subject}: ${r.high} high, ${r.medium} medium, ${r.low} low risk`}>
            <div className="bg-red-500" style={{ width: `${(r.high / total) * 100}%` }} />
            <div className="bg-amber-400" style={{ width: `${(r.medium / total) * 100}%` }} />
            <div className="bg-green-500" style={{ width: `${(r.low / total) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function TeacherDashboard() {
  const ws = useWorkspace();
  const q = useQuery<Dashboard>({
    queryKey: ['dashboard', ws.classId, ws.section],
    queryFn: () => api('GET', `/workspace/classes/${ws.classId}/dashboard${ws.section ? `?section=${encodeURIComponent(ws.section)}` : ''}`),
    enabled: ws.classId !== null,
  });

  if (ws.loading) return <p role="status" className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <div className={card}><h1 className="text-lg font-semibold">Welcome</h1><p className="mt-2 text-sm text-neutral-600">You have no classes assigned yet. Ask your school administrator to assign you on the Teachers page.</p></div>;
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <p role="status" className="text-sm text-neutral-500">Loading…</p>;
  const d = q.data;
  const s = d.summary;
  const noResults = d.trend.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <h1 className="text-xl font-semibold">
            {classLabel(d.class)}
            {d.section ? ` · Section ${d.section}` : ''}
          </h1>
          <p className="text-sm text-neutral-500">{s.last_recompute ? `Predictions last updated ${new Date(s.last_recompute).toLocaleString()}` : 'No predictions yet'}</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/teacher/students" className="btn_border">Manage students</Link>
          <Link href="/teacher/assessments?new=1" className="btn_primary">✛ Add test &amp; marks</Link>
        </div>
      </div>

      {s.students === 0 ? (
        <div className={card}><p className="text-sm text-neutral-600">There are no students to show for this {ws.section ? 'section' : 'class'} yet.</p></div>
      ) : (
        <>
          {noResults && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">There are no results yet. Predictions appear here once an assessment has been published.</p>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Stat label="Students" value={s.students} hint="Everyone in this class or section." />
            <Stat label="High risk" value={s.high} tone="text-red-700" hint="Weak: likely to do poorly. Start with these." href="/teacher/risk-queue?level=High" />
            <Stat label="Medium risk" value={s.medium} tone="text-amber-700" hint="Could slip. Keep an eye on them." href="/teacher/risk-queue?level=Medium" />
            <Stat label="Low risk" value={s.low} tone="text-green-700" hint="On track. No action needed." />
            <Stat label="Predicted average" value={noResults ? '—' : `${s.predicted_average}%`} hint="Where the class is likely to land." />
            <Stat label="Practice running" value={s.interventions_running} hint="Students currently working on a topic." />
            <Stat label="Reassessments to mark" value={s.reassessments_to_mark} hint="Short topic tests waiting for you." />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className={card} aria-label="Risk by subject">
              <h2 className="text-sm font-semibold">Risk by subject</h2>
              <p className="mt-0.5 text-xs text-neutral-500">How many students in each subject are at low, medium or high risk of a poor final result.</p>
              <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600" aria-label="Risk colours">
                <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />High risk</li>
                <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />Medium risk</li>
                <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-green-500" />Low risk</li>
              </ul>
              <div className="mt-3"><RiskBars rows={d.risk_by_subject} total={s.students} /></div>
            </section>

            <section className={card} aria-label="Needs attention">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-semibold">Needs attention</h2>
                {s.high + s.medium > d.needs_attention.length && <Link href="/teacher/risk-queue" className="ml-auto text-xs font-semibold text-[var(--theme-primary)] hover:underline">All {s.high + s.medium} →</Link>}
              </div>
              <p className="mt-0.5 text-xs text-neutral-500">Students most at risk, with their likely final score and the topic to focus on first.</p>
              {d.needs_attention.length === 0 ? (
                <p className="mt-3 text-sm text-neutral-500">{noResults ? 'Nobody to flag yet.' : 'Nobody is at medium or high risk. Well done.'}</p>
              ) : (
                <ul className="mt-3 divide-y divide-neutral-100">
                  {d.needs_attention.map((r) => (
                    <li key={r.student_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                      <Link href={`/teacher/students/${r.student_id}`} className="font-medium hover:underline">{r.name}</Link>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BADGE[r.risk] ?? ''}`}>{r.risk}</span>
                      <span className="tabular-nums text-neutral-700">{r.low}–{r.high}%</span>
                      <span className="text-xs text-neutral-500">{r.gap_to_target > 0 ? `${r.gap_to_target} below target` : 'at or above target'}{r.top_priority ? ` · focus: ${r.top_priority}` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={card} aria-label="Class trend">
              <h2 className="text-sm font-semibold">Class trend (predicted average)</h2>
              <p className="mt-0.5 text-xs text-neutral-500">The class average predicted final score over time. A line going up means the class is improving.</p>
              {d.trend.length < 2 ? (
                <p className="mt-3 text-sm text-neutral-500">{d.trend.length === 1 ? `Predicted average ${d.trend[0].predicted_average}%. The trend appears after the next update.` : 'No predictions yet.'}</p>
              ) : (
                <div className="mt-3 h-52" role="img" aria-label="Class predicted average trend over time">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={d.trend} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="predicted_average" stroke="#171717" strokeWidth={2} dot />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className={card} aria-label="Weakest topics">
              <h2 className="text-sm font-semibold">Weakest topics in the class</h2>
              <p className="mt-0.5 text-xs text-neutral-500">Topics with the lowest class average. Worth re-teaching in class.</p>
              {d.weakest_topics.length === 0 ? (
                <p className="mt-3 text-sm text-neutral-500">No topic results yet.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {d.weakest_topics.map((t) => (
                    <li key={t.topic_id}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span><span className="font-medium">{t.topic}</span> <span className="text-xs text-neutral-500">{t.subject}</span></span>
                        <span className="tabular-nums">{t.average}%</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full bg-neutral-800" style={{ width: `${Math.min(100, t.average)}%` }} /></div>
                      <p className="mt-0.5 text-xs text-neutral-500">{t.below} of {t.students} student{t.students === 1 ? '' : 's'} below the “needs improvement” line</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={card} aria-label="Schedule">
              <h2 className="text-sm font-semibold">Coming up</h2>
              <p className="mt-0.5 text-xs text-neutral-500">Assessments scheduled next.</p>
              {d.schedule.length === 0 ? (
                <p className="mt-3 text-sm text-neutral-500">Nothing scheduled. <Link href="/teacher/assessments" className="underline">Create an assessment</Link>.</p>
              ) : (
                <ul className="mt-3 divide-y divide-neutral-100">
                  {d.schedule.map((i, n) => (
                    <li key={n} className="flex flex-wrap items-center gap-x-3 py-2 text-sm">
                      <span className="w-24 shrink-0 tabular-nums text-neutral-600">{i.date}</span>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${KIND[i.kind].style}`}>{KIND[i.kind].label}</span>
                      {i.assessment_id ? <Link href={`/teacher/assessments/${i.assessment_id}`} className="font-medium underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}
                      <span className="text-xs text-neutral-500">{i.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={card} aria-label="Recent activity">
              <h2 className="text-sm font-semibold">Recent activity</h2>
              <p className="mt-0.5 text-xs text-neutral-500">The latest changes: marks published, practice assigned and so on.</p>
              {d.activity.length === 0 ? (
                <p className="mt-3 text-sm text-neutral-500">Nothing yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-neutral-100">
                  {d.activity.map((a, n) => (
                    <li key={n} className="py-2 text-sm"><span className="font-medium">{a.who}</span> {a.what} <span className="text-xs text-neutral-500">· {new Date(a.at).toLocaleString()}</span></li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
