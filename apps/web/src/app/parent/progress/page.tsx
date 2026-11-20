'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useChild } from '@/components/parent/ChildContext';
import { api } from '@/lib/api';
import { RISK_BADGE } from '@/components/workspace/risk';
import type { Report } from '@/components/report/types';
import { chartLabel } from '@/components/report/StudentReport';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';


export default function ParentProgressPage() {
  const { child, children } = useChild();
  const q = useQuery<Report>({
    queryKey: ['student-report', child?.id],
    queryFn: () => api('GET', `/students/${child!.id}/report`),
    enabled: !!child,
  });
  const subjects = useMemo(() => q.data?.subjects ?? [], [q.data]);
  const [tab, setTab] = useState<string | null>(null);
  const selected = subjects.find((s) => s.name === (tab ?? subjects[0]?.name));

  if (children.length === 0) return <p className="text-sm text-neutral-600">No children linked yet.</p>;
  if (!child || q.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (subjects.length === 0) return <div className={card}><p className="text-sm text-neutral-600">No predictions yet.</p></div>;

  const histData = (selected?.history ?? []).map((h) => ({ label: chartLabel(h.event, selected?.name ?? ''), low: h.low, P: h.P, high: h.high }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">{child.name}&apos;s progress</h1>
        <p className="text-sm text-neutral-500">How the predicted range has moved over time.</p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Subject">
        {subjects.map((s) => (
          <button key={s.id} role="tab" aria-selected={s.name === (tab ?? subjects[0].name)} onClick={() => setTab(s.name)}
            className={`rounded-full px-3 py-1 text-sm font-medium ${s.name === (tab ?? subjects[0].name) ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`}>
            {s.name}
          </button>
        ))}
      </div>

      {selected && (
        <>
          <section className={card} aria-label="Current prediction">
            <h2 className="mb-1 text-sm font-semibold">{selected.name}</h2>
            <p className="-mt-2 mb-3 text-xs text-neutral-500">Where this subject is likely to finish in the final exam, based on the tests so far.</p>
            {selected.prediction ? (
              <div className="flex flex-wrap gap-6 text-sm">
                <div>
                  <p className="text-xs text-neutral-500">Predicted range</p>
                  <p className="text-[11px] text-neutral-400">likely final exam score</p>
                  <p className="mt-0.5 text-2xl font-bold tabular-nums">{selected.prediction.low}–{selected.prediction.high}%</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Risk</p>
                  <p className="text-[11px] text-neutral-400">chance of a poor result</p>
                  <p className="mt-0.5"><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BADGE[selected.prediction.risk]}`}>{selected.prediction.risk}</span></p>
                </div>
                <div><p className="text-xs text-neutral-500">Assessments</p><p className="text-[11px] text-neutral-400">tests counted so far</p><p className="mt-0.5 font-semibold">{selected.n}</p></div>
              </div>
            ) : (
              <p className="text-sm text-neutral-600">No prediction yet for this subject.</p>
            )}
          </section>

          {histData.length > 1 ? (
            <section className={card} aria-label="Prediction history">
              <h2 className="text-sm font-semibold">How the range has moved</h2>
              <p className="mb-3 mt-0.5 text-xs text-neutral-500">After each test, the forecast for the final exam is updated. The dark line is the best guess; the light lines are the lowest and highest likely scores.</p>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={histData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v, name) => [`${v}%`, name === 'P' ? 'Estimate' : name]} labelFormatter={(l) => l} />
                  <Line type="monotone" dataKey="high" stroke="#d1d5db" strokeWidth={1} dot={false} name="High" />
                  <Line type="monotone" dataKey="P" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} name="P" />
                  <Line type="monotone" dataKey="low" stroke="#d1d5db" strokeWidth={1} dot={false} name="Low" />
                </LineChart>
              </ResponsiveContainer>
            </section>
          ) : (
            <div className={card}><p className="text-sm text-neutral-600">The chart will appear after the next mark is published.</p></div>
          )}
        </>
      )}
    </div>
  );
}
