'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useMe } from '@/lib/auth';
import { api } from '@/lib/api';
import { RISK_BADGE } from '@/components/workspace/risk';
import type { Report } from '@/components/report/types';
import { chartLabel } from '@/components/report/StudentReport';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';


export default function StudentProgressPage() {
  const me = useMe();
  const studentId = me.data?.student_id;
  const q = useQuery<Report>({
    queryKey: ['student-report', studentId],
    queryFn: () => api('GET', `/students/${studentId}/report`),
    enabled: !!studentId,
  });
  const subjects = useMemo(() => q.data?.subjects ?? [], [q.data]);
  const [tab, setTab] = useState<string | null>(null);
  const selected = subjects.find((s) => s.name === (tab ?? subjects[0]?.name));

  if (!studentId) return <p className="text-sm text-neutral-500">Your student record is not linked yet.</p>;
  if (q.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (subjects.length === 0) return (
    <div className={card}>
      <p className="text-sm text-neutral-600">No predictions yet — they appear once marks have been published for you.</p>
    </div>
  );

  const chartData = (selected?.points ?? []).map((p) => ({ label: chartLabel(p.title, selected?.name ?? ''), score: Math.round(p.pct * 10) / 10 }));
  const histData = (selected?.history ?? []).map((h) => ({ label: chartLabel(h.event, selected?.name ?? ''), low: h.low, high: h.high, P: h.P }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">My progress</h1>
        <p className="text-sm text-neutral-500">Your assessment scores and how your predicted range has moved over time.</p>
      </div>

      {/* Subject tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Subject">
        {subjects.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={s.name === (tab ?? subjects[0].name)}
            onClick={() => setTab(s.name)}
            className={`rounded-full px-3 py-1 text-sm font-medium ${s.name === (tab ?? subjects[0].name) ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {selected && (
        <>
          {/* Current summary */}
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
                  <p className="mt-0.5">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BADGE[selected.prediction.risk]}`}>{selected.prediction.risk}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Assessments</p>
                  <p className="text-[11px] text-neutral-400">tests counted so far</p>
                  <p className="mt-0.5 font-semibold">{selected.n}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Coverage</p>
                  <p className="text-[11px] text-neutral-400">share of the syllabus tested</p>
                  <p className="mt-0.5 font-semibold tabular-nums">{Math.round(selected.coverage)}%</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-neutral-600">No prediction yet for this subject.</p>
            )}
          </section>

          {/* Score chart */}
          {chartData.length > 1 && (
            <section className={card} aria-label="Assessment scores">
              <h2 className="text-sm font-semibold">Your assessment scores</h2>
              <p className="mb-3 mt-0.5 text-xs text-neutral-500">The percentage you scored in each test, in order. A line going up means you are improving.</p>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v) => [`${v}%`, 'Score']} labelFormatter={(l) => l} />
                  <Line type="monotone" dataKey="score" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </section>
          )}

          {/* Prediction history */}
          {histData.length > 1 && (
            <section className={card} aria-label="Prediction history">
              <h2 className="text-sm font-semibold">How the predicted range has moved</h2>
              <p className="mb-3 mt-0.5 text-xs text-neutral-500">After each test, the forecast for your final exam is updated. This shows how that forecast has changed.</p>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={histData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v, name) => [`${v}%`, name === 'P' ? 'Estimate' : name === 'low' ? 'Low' : 'High']} labelFormatter={(l) => l} />
                  <Line type="monotone" dataKey="high" stroke="#d1d5db" strokeWidth={1} dot={false} name="High" />
                  <Line type="monotone" dataKey="P" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} name="P" />
                  <Line type="monotone" dataKey="low" stroke="#d1d5db" strokeWidth={1} dot={false} name="Low" />
                </LineChart>
              </ResponsiveContainer>
              <p className="mt-2 text-xs text-neutral-500">The solid line is the best estimate. The light lines are the low and high ends of the range.</p>
            </section>
          )}

          {chartData.length <= 1 && histData.length <= 1 && (
            <div className={card}>
              <p className="text-sm text-neutral-600">The trend chart will appear after the next mark is published for this subject.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
