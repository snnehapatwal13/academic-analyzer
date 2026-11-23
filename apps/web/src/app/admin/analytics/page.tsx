'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

const card = 'rounded-2xl border border-neutral-200 bg-white p-6';

interface ClassRisk { class_id: number; grade: number; academic_year: string; High: number; Medium: number; Low: number; total: number }
interface WeakTopic { topic_id: number; topic: string; subject: string; avg_pct: number; n: number }
interface Analytics { class_risk: ClassRisk[]; weak_topics: WeakTopic[] }

function RiskBar({ high, medium, low, total }: { high: number; medium: number; low: number; total: number }) {
  if (total === 0) return <span className="text-sm text-neutral-500">No data</span>;
  return (
    <div className="flex h-4 w-full overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`High ${high}, Medium ${medium}, Low ${low}`}>
      {high > 0 && <div className="bg-red-400" style={{ width: `${(high / total) * 100}%` }} />}
      {medium > 0 && <div className="bg-amber-300" style={{ width: `${(medium / total) * 100}%` }} />}
      {low > 0 && <div className="bg-green-400" style={{ width: `${(low / total) * 100}%` }} />}
    </div>
  );
}

export default function AnalyticsPage() {
  const q = useQuery<Analytics>({ queryKey: ['admin', 'analytics'], queryFn: () => api('GET', '/school-analytics') });

  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">School analytics</h1>
              <p className="text-xs text-neutral-500">Where students are at risk across the school and which topics are weakest. Use it to decide where to focus teaching.</p>
            </div>
          </div>

          {q.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>}

          <section className={card}>
            <h2 className="text-sm font-semibold">Risk by class</h2>
            <p className="mt-1 text-sm text-neutral-600">Each bar shows the share of students with High (red), Medium (amber) and Low (green) overall risk.</p>
            <div className="mt-4">
              <div className="mb-2 flex gap-4 text-xs text-neutral-500">
                <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-red-400" />High</span>
                <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-300" />Medium</span>
                <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-green-400" />Low</span>
              </div>
              {q.isLoading && <p className="text-sm text-neutral-500">Loading…</p>}
              {q.data?.class_risk.length === 0 && <p className="text-sm text-neutral-500">No classes with data yet.</p>}
              <div className="space-y-3">
                {q.data?.class_risk.map((c) => (
                  <div key={c.class_id} className="flex items-center gap-3">
                    <div className="w-28 shrink-0 text-sm font-medium">Class {c.grade} · {c.academic_year}</div>
                    <div className="flex-1"><RiskBar high={c.High} medium={c.Medium} low={c.Low} total={c.total} /></div>
                    <div className="w-24 shrink-0 text-right text-xs text-neutral-500">
                      <span className="font-semibold text-red-600">{c.High}</span>
                      {' / '}<span className="font-semibold text-amber-700">{c.Medium}</span>
                      {' / '}<span className="font-semibold text-green-700">{c.Low}</span>
                      <span className="ml-1 text-neutral-500">({c.total})</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">Weakest topics school-wide</h2>
            <p className="mt-1 text-sm text-neutral-600">Topics with the lowest average percentage across all assessed students (minimum 3 students).</p>
            {q.isLoading && <p className="mt-3 text-sm text-neutral-500">Loading…</p>}
            {q.data?.weak_topics.length === 0 && <p className="mt-3 text-sm text-neutral-500">Not enough data yet (need ≥ 3 students assessed per topic).</p>}
            {(q.data?.weak_topics.length ?? 0) > 0 && (
              <table className="mt-4 w-full text-left text-sm">
                <thead className="text-xs uppercase text-neutral-500">
                  <tr><th className="py-2">Topic</th><th>Subject</th><th>Avg %</th><th>Students</th></tr>
                </thead>
                <tbody>
                  {q.data?.weak_topics.map((t, i) => (
                    <tr key={t.topic_id} className="border-t border-neutral-100">
                      <td className="py-2 font-medium">
                        <span className="mr-2 text-xs text-neutral-500">#{i + 1}</span>{t.topic}
                      </td>
                      <td className="text-neutral-600">{t.subject}</td>
                      <td className={`font-semibold ${t.avg_pct < 40 ? 'text-red-600' : t.avg_pct < 60 ? 'text-amber-700' : 'text-neutral-900'}`}>
                        {t.avg_pct}%
                      </td>
                      <td className="text-neutral-500">{t.n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">Prediction accuracy</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Actual vs. predicted scores are compared once Final exam marks are published.
              This section will populate automatically at the end of the academic year.
            </p>
          </section>
        </div>
      )}
    </RoleShell>
  );
}
