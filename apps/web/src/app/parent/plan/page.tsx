'use client';

import { useQuery } from '@tanstack/react-query';
import { useChild } from '@/components/parent/ChildContext';
import { api } from '@/lib/api';
import { Stage, ResultSummary } from '@/components/workspace/practice';
import { BAND_STYLE } from '@/components/workspace/risk';
import type { Report } from '@/components/report/types';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';

export default function ParentPlanPage() {
  const { child, children } = useChild();
  const q = useQuery<Report>({
    queryKey: ['student-report', child?.id],
    queryFn: () => api('GET', `/students/${child!.id}/report`),
    enabled: !!child,
  });

  if (children.length === 0) return <p className="text-sm text-neutral-600">No children linked yet.</p>;
  if (!child || q.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;

  const r = q.data!;
  const recs = r.recommendations.topics;
  const active = r.interventions.filter((i) => i.status !== 'reassessed');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">What {child.name} should work on</h1>
        <p className="text-sm text-neutral-500">Priority topics and active practice for your child.</p>
      </div>

      <section className={card}>
        <h2 className="mb-3 text-sm font-semibold">Priority topics</h2>
        {recs.length === 0 ? (
          <p className="text-sm text-neutral-600">No priority topics yet — more marks are needed.</p>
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
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${BAND_STYLE['Needs improvement']}`}>{Math.round(rec.pct)}%</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-3 text-sm font-semibold">Active practice</h2>
        {active.length === 0 ? (
          <p className="text-sm text-neutral-600">No practice assigned yet.</p>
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
