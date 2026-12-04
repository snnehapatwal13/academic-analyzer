'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { RISK_BADGE } from '@/components/workspace/risk';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';

/* ------------------------------------------------------------------ types */
interface StudentRow {
  student_id: number;
  name: string;
  admission_no: string | null;
  risk: 'High' | 'Medium' | 'Low' | null;
}

interface TopicRow {
  topic_id: number;
  name: string;
  domain: string;
  pct: number | null;   // null = no marks yet
  band: string | null;
}

interface WhatIfResponse {
  stored: false;
  current: { P: number; low: number; high: number };
  estimate: { P: number; low: number; high: number; risk: 'High' | 'Medium' | 'Low' };
  targets: Record<string, number>;  // topic_id (string) -> capped pct
  note: string;
  rho: number;
  weighted_sum: number;
}

/* ------------------------------------------------------------------ style helpers */
const btn = (active: boolean) =>
  `rounded-full px-3 py-1 text-sm font-medium ${active ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`;
const SCENARIO_LABELS: Record<string, string> = {
  '': 'Custom topics',
  plus10: '+10 on weak topics',
  practice: 'After recommended practice',
};

/* ------------------------------------------------------------------ helpers */
function delta(a: number, b: number) {
  const d = b - a;
  return d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`;
}

/* ------------------------------------------------------------------ component */
export default function WhatIfPage() {
  const ws = useWorkspace();
  const [studentId, setStudentId] = useState<number | null>(null);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [scenario, setScenario] = useState<string>(''); // '' | 'plus10' | 'practice'
  const [customPcts, setCustomPcts] = useState<Record<number, string>>({}); // topic_id -> input string

  /* fetch students for the selected class */
  const studentsQ = useQuery<StudentRow[]>({
    queryKey: ['students', ws.classId],
    queryFn: () => api('GET', `/classes/${ws.classId}/students`),
    enabled: ws.classId !== null,
  });

  /* fetch topics for selected student + subject */
  const topicsQ = useQuery<{ domains: { name: string; topics: { id: number; name: string; pct?: number | null; band?: string | null }[] }[] }>({
    queryKey: ['student-report', studentId, subjectId],
    queryFn: async () => {
      const r = await api<{ subjects: { name: string; id?: number; domains: { name: string; topics: { id: number; name: string; pct?: number | null; band?: string | null }[] }[] }[] }>('GET', `/students/${studentId}/report`);
      const sub = r.subjects.find((s: { name: string }) => ws.subjects.find((ws) => ws.id === subjectId && ws.name === s.name));
      return sub ?? { domains: [] };
    },
    enabled: studentId !== null && subjectId !== null,
  });

  /* flatten topics */
  const topics = useMemo<TopicRow[]>(() => {
    if (!topicsQ.data) return [];
    return (topicsQ.data.domains ?? []).flatMap((d) =>
      d.topics.map((t) => ({ topic_id: t.id, name: t.name, domain: d.name, pct: t.pct ?? null, band: t.band ?? null }))
    );
  }, [topicsQ.data]);

  /* reset custom pcts when topics change */
  useEffect(() => {
    const init: Record<number, string> = {};
    topics.forEach((t) => { init[t.topic_id] = t.pct !== null ? String(Math.round(t.pct)) : ''; });
    setCustomPcts(init);
  }, [topics]);

  /* reset student when class changes */
  useEffect(() => { setStudentId(null); setSubjectId(null); }, [ws.classId]);
  /* reset subject/result when student changes */
  useEffect(() => { setSubjectId(null); }, [studentId]);

  /* build body */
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

  if (ws.loading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <p className="text-sm text-neutral-600">You have no classes assigned yet.</p>;

  const students = studentsQ.data ?? [];
  const result = mut.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">What-if simulator</h1>
        <p className="text-sm text-neutral-500">
          Explore how improving specific topics might shift a student&apos;s predicted score. Nothing is saved.
        </p>
      </div>

      {/* Step 1 – pick student */}
      <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4">
        <h2 className="text-sm font-semibold uppercase text-neutral-500">Step 1 — Student</h2>
        {studentsQ.isLoading ? (
          <p className="text-sm text-neutral-500">Loading students…</p>
        ) : students.length === 0 ? (
          <p className="text-sm text-neutral-600">No students in this class yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {students.map((s) => (
              <button
                key={s.student_id}
                aria-pressed={studentId === s.student_id}
                onClick={() => setStudentId(s.student_id)}
                className={`flex flex-col rounded-xl border px-3 py-2 text-left text-sm transition-colors ${studentId === s.student_id ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-neutral-50 hover:border-neutral-400'}`}
              >
                <span className="font-medium">{s.name}</span>
                <span className={`text-xs ${studentId === s.student_id ? 'text-neutral-300' : 'text-neutral-500'}`}>
                  {s.admission_no ?? '—'}{s.risk ? ` · ${s.risk} risk` : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Step 2 – pick subject */}
      {studentId !== null && (
        <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold uppercase text-neutral-500">Step 2 — Subject</h2>
          <div className="flex flex-wrap gap-2">
            {ws.subjects.map((s) => (
              <button
                key={s.id}
                aria-pressed={subjectId === s.id}
                onClick={() => setSubjectId(s.id)}
                className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${subjectId === s.id ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-neutral-50 hover:border-neutral-400'}`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Step 3 – scenario or custom */}
      {studentId !== null && subjectId !== null && (
        <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold uppercase text-neutral-500">Step 3 — Scenario</h2>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario">
            {Object.entries(SCENARIO_LABELS).map(([val, label]) => (
              <button key={val} onClick={() => setScenario(val)} className={btn(scenario === val)}>{label}</button>
            ))}
          </div>

          {/* Custom topics table */}
          {scenario === '' && (
            topicsQ.isLoading ? (
              <p className="text-sm text-neutral-500">Loading topics…</p>
            ) : topics.length === 0 ? (
              <p className="text-sm text-neutral-600">No marks in this subject yet. Try a scenario instead.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Set expected topic percentages</caption>
                  <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
                    <tr>
                      <th className="px-3 py-2">Topic</th>
                      <th className="px-3 py-2">Domain</th>
                      <th className="px-3 py-2">Current %</th>
                      <th className="px-3 py-2 w-28">Scenario %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topics.map((t) => {
                      const isChanged = (() => {
                        const v = parseFloat(customPcts[t.topic_id] ?? '');
                        return !isNaN(v) && t.pct !== null && Math.round(v) !== Math.round(t.pct);
                      })();
                      return (
                        <tr key={t.topic_id} className={`border-t border-neutral-100 ${isChanged ? 'bg-blue-50' : ''}`}>
                          <td className="px-3 py-2 font-medium">{t.name}</td>
                          <td className="px-3 py-2 text-neutral-500">{t.domain}</td>
                          <td className="px-3 py-2 tabular-nums">
                            {t.pct !== null ? `${Math.round(t.pct)}%` : <span className="text-neutral-500">not assessed</span>}
                          </td>
                          <td className="px-3 py-2">
                            {t.pct !== null ? (
                              <input
                                type="number"
                                min={0}
                                max={100}
                                aria-label={`Scenario % for ${t.name}`}
                                value={customPcts[t.topic_id] ?? ''}
                                onChange={(e) => setCustomPcts((p) => ({ ...p, [t.topic_id]: e.target.value }))}
                                className="w-20 rounded border border-neutral-300 px-2 py-0.5 text-sm tabular-nums"
                              />
                            ) : (
                              <span className="text-neutral-500">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {scenario !== '' && (
            <p className="text-xs text-neutral-500">
              {scenario === 'plus10'
                ? 'All topics currently flagged as weaknesses will be raised by 10 percentage points.'
                : 'All recommended practice topics are modelled as completed at the school\'s target level.'}
            </p>
          )}

          {/* Run button */}
          <button
            disabled={!body || mut.isPending || (scenario === '' && topics.length === 0)}
            onClick={() => body && mut.mutate(body)}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-40"
          >
            {mut.isPending ? 'Calculating…' : 'Run estimate'}
          </button>

          {mut.isError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {mut.error.message}
            </p>
          )}
        </section>
      )}

      {/* Result */}
      {result && (
        <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4">
          <h2 className="text-sm font-semibold uppercase text-neutral-500">Estimate</h2>

          <div className="flex flex-wrap gap-6">
            {/* Current */}
            <div className="min-w-36 rounded-xl border border-neutral-200 p-3 text-center">
              <p className="text-xs text-neutral-500">Current prediction</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{result.current.low}–{result.current.high}%</p>
              <p className="text-xs text-neutral-500">about {result.current.P}%</p>
            </div>

            {/* Arrow */}
            <div className="flex items-center text-2xl text-neutral-500">→</div>

            {/* Estimate */}
            <div className="min-w-36 rounded-xl border-2 border-neutral-900 bg-neutral-900 p-3 text-center text-white">
              <p className="text-xs text-neutral-300">With changes</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{result.estimate.low}–{result.estimate.high}%</p>
              <p className="text-xs text-neutral-300">about {result.estimate.P}%</p>
            </div>

            {/* Delta + risk */}
            <div className="flex flex-col justify-center gap-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm text-neutral-500">Change:</span>
                <span className="font-semibold tabular-nums">{delta(result.current.P, result.estimate.P)} pts</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-neutral-500">Risk:</span>
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${RISK_BADGE[result.estimate.risk]}`}>{result.estimate.risk}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-neutral-500">Range:</span>
                <span className="font-semibold tabular-nums">{delta(result.current.low, result.estimate.low)} / {delta(result.current.high, result.estimate.high)}</span>
              </div>
            </div>
          </div>

          {/* Topics changed */}
          {Object.keys(result.targets).length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase text-neutral-500">Topics modelled</p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {topics
                  .filter((t) => result.targets[String(t.topic_id)] !== undefined)
                  .map((t) => {
                    const from = t.pct !== null ? Math.round(t.pct) : null;
                    const to = Math.round(result.targets[String(t.topic_id)]);
                    return (
                      <li key={t.topic_id} className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs">
                        {t.name}: {from !== null ? `${from}% → ${to}%` : `→ ${to}%`}
                      </li>
                    );
                  })}
              </ul>
            </div>
          )}

          <p className="text-xs text-neutral-500">{result.note}</p>
        </section>
      )}
    </div>
  );
}
