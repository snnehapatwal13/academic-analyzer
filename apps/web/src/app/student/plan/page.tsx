'use client';

import { useQuery } from '@tanstack/react-query';
import { useMe } from '@/lib/auth';
import { api } from '@/lib/api';
import { Stage, ResultSummary } from '@/components/workspace/practice';
import { BAND_STYLE } from '@/components/workspace/risk';
import type { Report } from '@/components/report/types';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';

export default function StudentPlanPage() {
  const me = useMe();
  const studentId = me.data?.student_id;
  const q = useQuery<Report>({
    queryKey: ['student-report', studentId],
    queryFn: () => api('GET', `/students/${studentId}/report`),
    enabled: !!studentId,
  });

  if (!studentId) return <p className="text-sm text-neutral-500">Your student record is not linked yet.</p>;
  if (q.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;

  const r = q.data!;
  const recs = r.recommendations.topics;
  const extras = r.recommendations.extras;
  const active = r.interventions.filter((i) => i.status !== 'reassessed');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">What to do next</h1>
        <p className="text-sm text-neutral-500">Your top topics to work on, your active practice, and any extra guidance.</p>
      </div>

      {/* Priority topics */}
      <section className={card}>
        <h2 className="mb-3 text-sm font-semibold">Priority topics</h2>
        {recs.length === 0 ? (
          <p className="text-sm text-neutral-600">No priority topics yet — more marks are needed to rank them.</p>
        ) : (
          <ol className="space-y-3">
            {recs.map((rec, i) => (
              <li key={rec.topic_id} className="flex items-start gap-3 text-sm">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{rec.topic}</p>
                  <p className="text-xs text-neutral-500">{rec.subject}</p>
                  <p className="mt-0.5 text-xs text-neutral-600">{rec.action} · {rec.load}</p>
                </div>
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${BAND_STYLE[rec.action?.includes('Maintain') ? 'Average' : 'Needs improvement'] ?? ''}`}>
                  {Math.round(rec.pct)}%
                </span>
              </li>
            ))}
          </ol>
        )}
        {r.recommendations.blocked_by_limit && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            You are already working on the maximum number of topics. Finish one to unlock the next.
          </p>
        )}
      </section>

      {/* Extra guidance */}
      {extras.length > 0 && (
        <section className={card}>
          <h2 className="mb-3 text-sm font-semibold">Also worth knowing</h2>
          <ul className="space-y-2 text-sm text-neutral-700">
            {extras.map((e, i) => (
              <li key={i} className="rounded-lg bg-neutral-50 px-3 py-2">
                <span className="font-medium">{e.subject}: </span>{e.action} — {e.why}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Active practice */}
      <section className={card}>
        <h2 className="mb-3 text-sm font-semibold">Your practice</h2>
        {active.length === 0 ? (
          <p className="text-sm text-neutral-600">No practice assigned yet. Your teacher will assign a topic from the priorities above.</p>
        ) : (
          <ul className="space-y-4">
            {active.map((iv) => (
              <li key={iv.id} className="rounded-xl border border-neutral-200 p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm">{iv.topic ?? '—'}</p>
                    <p className="text-xs text-neutral-500">{iv.subject}</p>
                    {iv.due && <p className="mt-0.5 text-xs text-neutral-500">Due {iv.due}</p>}
                  </div>
                  <Stage status={iv.status} />
                </div>
                {iv.result && <div className="mt-2"><ResultSummary result={iv.result} subject={iv.subject} /></div>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
