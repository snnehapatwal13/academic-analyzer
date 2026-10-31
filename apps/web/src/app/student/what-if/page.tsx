'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useMe } from '@/lib/auth';
import { api } from '@/lib/api';
import { RISK_BADGE } from '@/components/workspace/risk';
import type { Report } from '@/components/report/types';

/* ------------------------------------------------------------------ types */
interface WhatIfResponse {
  stored: false;
  current: { P: number; low: number; high: number };
  estimate: { P: number; low: number; high: number; risk: 'High' | 'Medium' | 'Low' };
  targets: Record<string, number>;
  note: string;
}

interface TopicRow { topic_id: number; name: string; domain: string; pct: number | null }

/* ------------------------------------------------------------------ helpers */
const btn = (active: boolean) =>
  `rounded-full px-3 py-1 text-sm font-medium ${active ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`;
const delta = (a: number, b: number) => { const d = b - a; return d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`; };
const SCENARIO_LABELS: Record<string, string> = {
  '': 'Custom topics',
  plus10: '+10 on my weak topics',
  practice: 'After my recommended practice',
};

/* ------------------------------------------------------------------ component */
export default function StudentWhatIfPage() {
  const me = useMe();
  const studentId = me.data?.student_id;

  const reportQ = useQuery<Report>({
    queryKey: ['student-report', studentId],
    queryFn: () => api('GET', `/students/${studentId}/report`),
    enabled: !!studentId,
  });

  const subjects = useMemo(() => reportQ.data?.subjects.map((s) => ({ id: s.id, name: s.name })) ?? [], [reportQ.data]);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [scenario, setScenario] = useState<string>('');
  const [customPcts, setCustomPcts] = useState<Record<number, string>>({});

  useEffect(() => { if (!subjectId && subjects.length) setSubjectId(subjects[0].id); }, [subjects, subjectId]);

  const topics = useMemo<TopicRow[]>(() => {
    const sub = reportQ.data?.subjects.find((s) => s.id === subjectId);
    if (!sub) return [];
    return sub.domains.flatMap((d) => d.topics.map((t) => ({ topic_id: t.id, name: t.name, domain: d.name, pct: t.pct ?? null })));
  }, [reportQ.data, subjectId]);

  useEffect(() => {
    const init: Record<number, string> = {};
    topics.forEach((t) => { init[t.topic_id] = t.pct !== null ? String(Math.round(t.pct)) : ''; });
    setCustomPcts(init);
  }, [topics]);

  const body = useMemo(() => {
    if (!subjectId) return null;
    if (scenario) return { subject_id: subjectId, scenario };
    const targets: Record<number, number> = {};
    topics.forEach((t) => {
      const v = parseFloat(customPcts[t.topic_id] ?? '');
      if (!isNaN(v) && t.pct !== null && Math.round(v) !== Math.round(t.pct)) targets[t.topic_id] = v;
    });
    return { subject_id: subjectId, targets };
  }, [subjectId, scenario, customPcts, topics]);

  const mut = useMutation<WhatIfResponse, Error, typeof body>({
    mutationFn: (b) => api('POST', `/students/${studentId}/what-if`, b!),
  });

  if (!studentId) return <p className="text-sm text-neutral-500">Your student record is not linked yet.</p>;
  if (reportQ.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  const result = mut.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">What-if simulator</h1>
        <p className="text-sm text-neutral-500">See how improving specific topics could change your predicted score. Nothing is saved.</p>
      </div>

      {/* Subject picker */}
      {subjects.length > 0 && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
          <h2 className="text-sm font-semibold uppercase text-neutral-500">Subject</h2>
          <div className="flex flex-wrap gap-2">
            {subjects.map((s) => (
              <button
                key={s.id}
                aria-pressed={subjectId === s.id}
                onClick={() => { setSubjectId(s.id); mut.reset(); }}
                className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${subjectId === s.id ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-neutral-50 hover:border-neutral-400'}`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Scenario */}
      {subjectId !== null && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-4">
          <h2 className="text-sm font-semibold uppercase text-neutral-500">Scenario</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario">
            {Object.entries(SCENARIO_LABELS).map(([val, label]) => (
              <button key={val} onClick={() => setScenario(val)} className={btn(scenario === val)}>{label}</button>
            ))}
          </div>

          {scenario === '' && topics.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Set expected topic percentages</caption>
                <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr><th className="px-3 py-2">Topic</th><th className="px-3 py-2">Current %</th><th className="px-3 py-2 w-28">Scenario %</th></tr>
                </thead>
                <tbody>
                  {topics.map((t) => {
                    const v = parseFloat(customPcts[t.topic_id] ?? '');
                    const changed = !isNaN(v) && t.pct !== null && Math.round(v) !== Math.round(t.pct);
                    return (
                      <tr key={t.topic_id} className={`border-t border-neutral-100 ${changed ? 'bg-blue-50' : ''}`}>
                        <td className="px-3 py-2 font-medium">{t.name}<span className="ml-1 text-xs text-neutral-500">{t.domain}</span></td>
                        <td className="px-3 py-2 tabular-nums">{t.pct !== null ? `${Math.round(t.pct)}%` : <span className="text-neutral-500">not assessed</span>}</td>
                        <td className="px-3 py-2">
                          {t.pct !== null ? (
                            <input type="number" min={0} max={100} aria-label={`Scenario % for ${t.name}`} value={customPcts[t.topic_id] ?? ''} onChange={(e) => setCustomPcts((p) => ({ ...p, [t.topic_id]: e.target.value }))} className="w-20 rounded border border-neutral-300 px-2 py-0.5 text-sm" />
                          ) : <span className="text-neutral-500">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <button disabled={!body || mut.isPending || (scenario === '' && topics.length === 0)} onClick={() => body && mut.mutate(body)} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-40">
            {mut.isPending ? 'Calculating…' : 'Run estimate'}
          </button>
          {mut.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{mut.error.message}</p>}
        </section>
      )}

      {/* Result */}
      {result && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-4">
          <h2 className="text-sm font-semibold uppercase text-neutral-500">Estimate</h2>
          <div className="flex flex-wrap gap-6">
            <div className="min-w-36 rounded-xl border border-neutral-200 p-3 text-center">
              <p className="text-xs text-neutral-500">Current</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{result.current.low}–{result.current.high}%</p>
            </div>
            <div className="flex items-center text-2xl text-neutral-500">→</div>
            <div className="min-w-36 rounded-xl border-2 border-neutral-900 bg-neutral-900 p-3 text-center text-white">
              <p className="text-xs text-neutral-300">With changes</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{result.estimate.low}–{result.estimate.high}%</p>
            </div>
            <div className="flex flex-col justify-center gap-1.5">
              <div className="flex items-center gap-2 text-sm"><span className="text-neutral-500">Change:</span><span className="font-semibold tabular-nums">{delta(result.current.P, result.estimate.P)} pts</span></div>
              <div className="flex items-center gap-2 text-sm"><span className="text-neutral-500">Risk:</span><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BADGE[result.estimate.risk]}`}>{result.estimate.risk}</span></div>
            </div>
          </div>
          {Object.keys(result.targets).length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {topics.filter((t) => result.targets[String(t.topic_id)] !== undefined).map((t) => {
                const from = t.pct !== null ? Math.round(t.pct) : null;
                const to = Math.round(result.targets[String(t.topic_id)]);
                return <li key={t.topic_id} className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs">{t.name}: {from !== null ? `${from}% → ${to}%` : `→ ${to}%`}</li>;
              })}
            </ul>
          )}
          <p className="text-xs text-neutral-500">{result.note}</p>
        </section>
      )}
    </div>
  );
}
