'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Modal from '@/components/workspace/Modal';
import { PracticeActions, ResultSummary, Stage } from '@/components/workspace/practice';
import { BAND_STYLE, RISK_BADGE } from '@/components/workspace/risk';
import { api } from '@/lib/api';
import RangeTrack from './RangeTrack';
import type { Domain, Report, SubjectReport, Topic } from './types';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100';
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${Math.round(n * 10) / 10}%`);
const Badge = ({ text, style }: { text: string; style?: string }) => <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${style ?? 'bg-neutral-100 text-neutral-700'}`}>{text}</span>;

// ------------------------------------------------------------ the assessments behind a number
function SubjectSources({ subject, onClose }: { subject: SubjectReport; onClose: () => void }) {
  return (
    <Modal title={`${subject.name}: the assessments behind this`} onClose={onClose}>
      <p className="text-sm text-neutral-600">Every number for this subject comes from these assessments. “Recent” marks the ones that count toward the recent average.</p>
      <table className="mt-3 w-full text-left text-sm">
        <thead className="text-xs uppercase text-neutral-500"><tr><th className="py-1 pr-3">Assessment</th><th className="pr-3">Date</th><th className="pr-3">Marks</th><th className="pr-3">Score</th><th className="pr-3">Weight</th><th /></tr></thead>
        <tbody>
          {subject.points.map((p) => (
            <tr key={p.assessment_id} className="border-t border-neutral-100">
              <td className="py-1.5 pr-3"><span className="font-medium">{p.title}</span><span className="block text-xs text-neutral-500">{p.type}</span></td>
              <td className="pr-3 tabular-nums">{p.date}</td>
              <td className="pr-3 tabular-nums">{p.m} / {p.M}</td>
              <td className="pr-3 tabular-nums font-medium">{pct(p.pct)}</td>
              <td className="pr-3 tabular-nums">{p.weight}</td>
              <td>{p.in_recent && <Badge text="recent" style="bg-blue-100 text-blue-800" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

function TopicSources({ topic, onClose }: { topic: Topic; onClose: () => void }) {
  return (
    <Modal title={`${topic.name}: the assessments behind this`} onClose={onClose}>
      {(topic.points ?? []).length === 0 ? <p className="text-sm text-neutral-500">No assessment has covered this topic yet.</p> : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500"><tr><th className="py-1 pr-3">Assessment</th><th className="pr-3">Date</th><th className="pr-3">Score on this topic</th><th className="pr-3">Weight</th><th /></tr></thead>
          <tbody>
            {(topic.points ?? []).map((p) => (
              <tr key={p.assessment_id} className="border-t border-neutral-100">
                <td className="py-1.5 pr-3"><span className="font-medium">{p.title}</span><span className="block text-xs text-neutral-500">{p.type}</span></td>
                <td className="pr-3 tabular-nums">{p.date}</td>
                <td className="pr-3 tabular-nums font-medium">{pct(p.pct)}</td>
                <td className="pr-3 tabular-nums">{p.weight}</td>
                <td>{p.reassessment && <Badge text="reassessment" style="bg-purple-100 text-purple-800" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ progress chart
function shortLabel(s: string) {
  return s
    .replace(/periodic\s+test/gi, 'PT')
    .replace(/unit\s+test/gi, 'UT')
    .replace(/half[\s-]yearly/gi, 'HY')
    .replace(/final\s+exam/gi, 'Final')
    .replace(/terminal\s+exam/gi, 'Terminal')
    .replace(/^after\s+/i, '');
}

function Progress({ subject }: { subject: SubjectReport }) {
  const data = useMemo(() => {
    const rows = new Map<string, { date: string; label: string; score?: number; predicted?: number }>();
    subject.points.forEach((p) => {
      if (!rows.has(p.date)) rows.set(p.date, { date: p.date, label: p.title });
      rows.get(p.date)!.score = p.pct;
    });
    subject.history.forEach((h) => {
      if (!rows.has(h.date)) rows.set(h.date, { date: h.date, label: h.event.replace(/^after\s+/i, '') });
      rows.get(h.date)!.predicted = h.P;
    });
    return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [subject]);
  if (data.length < 2) return <p className="text-sm text-neutral-500">The progress chart appears after two assessments.</p>;
  return (
    <div className="h-56" role="img" aria-label={`${subject.name} progress: scores and predictions over time`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
          <XAxis dataKey="label" tick={{ fontSize: 10 }} tickFormatter={shortLabel} interval={0} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Legend />
          <Line type="monotone" name="Score in each assessment" dataKey="score" stroke="#171717" strokeWidth={2} connectNulls dot />
          <Line type="monotone" name="Predicted exam score" dataKey="predicted" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 3" connectNulls dot />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ----------------------------------------------------------------- domains and topics
function Domains({ domains }: { domains: Domain[] }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [source, setSource] = useState<Topic | null>(null);
  return (
    <div className="space-y-3">
      {domains.map((d) => {
        const isOpen = open[d.id] ?? true;
        return (
          <div key={d.id} className="rounded-xl border border-neutral-200">
            <button className="flex w-full flex-wrap items-center gap-3 px-4 py-2 text-left" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [d.id]: !isOpen })}>
              <span className="font-semibold">{d.name}</span>
              {d.assessed ? <><span className="tabular-nums text-sm">{pct(d.pct)}</span>{d.band && <Badge text={d.band} style={BAND_STYLE[d.band]} />}{d.trend && <span className="text-xs text-neutral-500">{d.trend}</span>}</> : <span className="text-xs text-neutral-500">not assessed yet</span>}
              <span className="ml-auto text-xs text-neutral-500">{isOpen ? 'Hide' : 'Show'} topics</span>
            </button>
            {isOpen && (
              <table className="w-full text-left text-sm">
                <thead className="border-t border-neutral-100 text-xs uppercase text-neutral-500"><tr><th className="px-4 py-1.5">Topic</th><th>Result</th><th>Trend</th><th>Tests</th><th>Exam weight</th><th>Priority</th><th /></tr></thead>
                <tbody>
                  {d.topics.map((t) => (
                    <tr key={t.id} className="border-t border-neutral-100 align-top">
                      <td className="px-4 py-1.5"><span className="font-medium">{t.name}</span>{t.label && <span className="block text-xs text-neutral-500">{t.label}</span>}</td>
                      <td className="py-1.5">
                        {t.assessed ? (
                          <>
                            <span className="tabular-nums font-medium">{pct(t.pct)}</span> {t.band && <Badge text={t.band} style={BAND_STYLE[t.band]} />}
                            {t.reassessed_pct != null && <span className="block text-xs text-purple-700">{pct(t.pct_before_reassessment)} → {pct(t.reassessed_pct)} after reassessment</span>}
                          </>
                        ) : <span className="text-neutral-400">not assessed yet</span>}
                      </td>
                      <td className="py-1.5 text-neutral-600">{t.trend ?? '—'}</td>
                      <td className="py-1.5 tabular-nums">{t.assessed ? (t.n ?? 0) : '—'}</td>
                      <td className="py-1.5 tabular-nums">{Math.round(t.exam_weight * 100)}%</td>
                      <td className="py-1.5">{t.priority ? <Badge text={`#${t.priority}`} style="bg-red-100 text-red-800" /> : ''}</td>
                      <td className="py-1.5 pr-4 text-right">{t.assessed && <button className={small} aria-label={`Sources for ${t.name}`} onClick={() => setSource(t)}>Sources</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
      {source && <TopicSources topic={source} onClose={() => setSource(null)} />}
    </div>
  );
}

// -------------------------------------------------------------------- one subject
function SubjectPanel({ subject, target }: { subject: SubjectReport; target: number | null }) {
  const [sources, setSources] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const p = subject.prediction;
  return (
    <div className="space-y-5" role="tabpanel" aria-label={subject.name}>
      <div className={card}>
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <h2 className="text-lg font-semibold">{subject.name}</h2>
          <span className="text-sm text-neutral-600">Average so far <strong>{pct(subject.current)}</strong> over {subject.n} assessment{subject.n === 1 ? '' : 's'}</span>
          {subject.trend && <span className="text-sm text-neutral-600">{subject.trend}</span>}
          <span className="text-sm text-neutral-600">{Math.round(subject.coverage)}% of the exam syllabus tested</span>
        </div>
        {p === null ? (
          <p className="mt-3 text-sm text-neutral-500">There is not enough evidence to predict this subject yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-2xl font-semibold tabular-nums">{p.low}–{p.high}%</span>
              <Badge text={`${p.risk} risk`} style={RISK_BADGE[p.risk]} />
              <span className="text-sm text-neutral-600">best estimate {p.P}% · {p.confidence} confidence</span>
            </div>
            <RangeTrack low={p.low} high={p.high} predicted={p.P} risk={p.risk} target={target} />
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Why this range?</summary>
              <div className="mt-2 space-y-2 text-neutral-700">
                <p>Average over all assessments (weighted): <strong>{pct(subject.H)}</strong>. Average of the most recent ones: <strong>{pct(subject.R)}</strong>.</p>
                <p>Base estimate {p.base}%{p.trend_adjustment ? `, trend adjustment ${p.trend_adjustment > 0 ? '+' : ''}${p.trend_adjustment}` : ''}{p.shift ? `, reassessment shift ${p.shift > 0 ? '+' : ''}${p.shift}` : ''}.</p>
                <p>The range is as wide as it is because: {p.range_parts.map(([k, v]) => `${k} ${v}`).join(' + ')}.</p>
                <p>{p.confidence_reason}.</p>
                {p.factors.length > 0 && <ul className="list-disc pl-5">{p.factors.map((f) => <li key={f}>{f}</li>)}</ul>}
                {p.escalated && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Risk was raised from {p.base_risk} to {p.risk}: {p.escalation.join('; ')}.</p>}
              </div>
            </details>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={small} onClick={() => setSources(true)} disabled={subject.points.length === 0}>Show the assessments behind this</button>
          <button className={small} aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)} disabled={subject.history.length === 0}>Prediction history</button>
        </div>
        {showHistory && (
          <table className="mt-3 w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500"><tr><th className="py-1 pr-3">When</th><th className="pr-3">Date</th><th className="pr-3">Predicted</th><th className="pr-3">Risk</th><th /></tr></thead>
            <tbody>
              {subject.history.map((h, i) => (
                <tr key={i} className="border-t border-neutral-100">
                  <td className="py-1.5 pr-3">{h.event}</td>
                  <td className="pr-3 tabular-nums">{h.date}</td>
                  <td className="pr-3 tabular-nums">{h.low}–{h.high}% <span className="text-xs text-neutral-500">(about {h.P}%) · {h.confidence}</span></td>
                  <td className="pr-3"><Badge text={h.risk} style={RISK_BADGE[h.risk]} /></td>
                  <td>{h.kind === 'reassessment' && <Badge text="reassessment" style="bg-purple-100 text-purple-800" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className={card}>
        <h3 className="text-sm font-semibold">Progress</h3>
        <div className="mt-3"><Progress subject={subject} /></div>
      </div>
      <div className={card}>
        <h3 className="mb-3 text-sm font-semibold">Domains and topics</h3>
        {subject.domains.length === 0 ? <p className="text-sm text-neutral-500">This subject has no topics yet.</p> : <Domains domains={subject.domains} />}
      </div>
      {sources && <SubjectSources subject={subject} onClose={() => setSources(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------- the whole report
const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const todayISO = () => new Date().toISOString().slice(0, 10);

/** Start a practice cycle for one recommendation. A blank due date uses the school's cycle length. */
function AssignPractice({ recId, topic, disabled, onDone }: { recId: number; topic: string; disabled: boolean; onDone: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(todayISO());
  const [due, setDue] = useState('');
  const assign = useMutation({
    mutationFn: () => api('POST', '/interventions', { rec_id: recId, start_date: start, ...(due ? { due_date: due } : {}) }),
    onSuccess: () => {
      for (const k of ['report', 'interventions', 'dashboard']) qc.invalidateQueries({ queryKey: [k] });
      setOpen(false);
      onDone();
    },
  });
  if (!open) return <button className={small} disabled={disabled} onClick={() => setOpen(true)} aria-label={`Assign practice for ${topic}`}>Assign practice</button>;
  return (
    <form className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-neutral-50 p-2" onSubmit={(e) => { e.preventDefault(); assign.mutate(); }} aria-label={`Assign practice for ${topic}`}>
      <label className="text-xs font-medium">Start<input type="date" required value={start} onChange={(e) => setStart(e.target.value)} className={`${input} mt-0.5 block`} /></label>
      <label className="text-xs font-medium">Due (optional)<input type="date" min={start} value={due} onChange={(e) => setDue(e.target.value)} className={`${input} mt-0.5 block`} /></label>
      <button className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40" disabled={assign.isPending}>{assign.isPending ? 'Assigning…' : 'Assign'}</button>
      <button type="button" className={small} onClick={() => setOpen(false)}>Cancel</button>
      {assign.isError && <p role="alert" className="w-full text-xs text-red-700">{(assign.error as Error).message}</p>}
    </form>
  );
}

export default function StudentReport({ studentId, canManage = false }: { studentId: number; canManage?: boolean }) {
  const q = useQuery<Report>({ queryKey: ['report', studentId], queryFn: () => api('GET', `/students/${studentId}/report`) });
  const [tab, setTab] = useState<number | null>(null);
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <p className="text-sm text-neutral-500">Loading…</p>;
  const r = q.data;
  const subject = r.subjects.find((s) => s.id === tab) ?? r.subjects[0];
  const recFor = (topicId: number) => r.recommendations.topics.find((t) => t.topic_id === topicId);
  const target = r.student.target;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">{r.student.name}</h1>
        <p className="text-sm text-neutral-500">
          {r.student.admission_no ?? 'no admission number'}{r.student.section ? ` · Section ${r.student.section}` : ''}
          {r.as_of ? ` · predictions as of ${new Date(r.as_of).toLocaleDateString()}` : ''} · rules version {r.config_version}
          {target !== null ? ` · own target ${target}%` : ''}
        </p>
      </div>

      {r.overall === null ? (
        <div className={card}><p className="text-sm text-neutral-600">There are no results for this student yet. A report appears once an assessment has been published.</p></div>
      ) : (
        <div className={card} aria-label="Overall">
          <p className="text-xs font-semibold uppercase text-neutral-500">Overall prediction</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <span className="text-3xl font-semibold tabular-nums">{r.overall.low}–{r.overall.high}%</span>
            <Badge text={`${r.overall.risk} risk`} style={RISK_BADGE[r.overall.risk]} />
            <span className="text-sm text-neutral-600">best estimate {r.overall.P}% · {r.overall.confidence} confidence · {r.overall.trend}</span>
          </div>
          <div className="mt-3"><RangeTrack low={r.overall.low} high={r.overall.high} predicted={r.overall.P} risk={r.overall.risk} target={target} /></div>
          <p className="mt-2 text-xs text-neutral-500">This is an estimate of the final exam score from the marks so far, not a promise.</p>
        </div>
      )}

      {r.subjects.length > 0 && (
        <>
          <div role="tablist" aria-label="Subjects" className="flex flex-wrap gap-2">
            {r.subjects.map((s) => (
              <button key={s.id} role="tab" aria-selected={s.id === subject.id} onClick={() => setTab(s.id)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium ${s.id === subject.id ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`}>
                {s.name}{s.prediction && <span className="ml-2 text-xs opacity-80">{s.prediction.low}–{s.prediction.high}</span>}
              </button>
            ))}
          </div>
          <SubjectPanel key={subject.id} subject={subject} target={target} />
        </>
      )}

      <div className={card} aria-label="What to work on">
        <h2 className="text-sm font-semibold">What to work on next</h2>
        {r.priorities.length === 0 ? <p className="mt-2 text-sm text-neutral-500">No priority topics yet.</p> : (
          <ol className="mt-3 space-y-3">
            {r.priorities.map((p) => {
              const rec = recFor(p.topic_id);
              return (
                <li key={p.topic_id} className="text-sm">
                  <span className="font-medium">#{p.rank} {p.topic}</span> <span className="text-neutral-500">{p.subject} · {pct(p.pct)} · {Math.round(p.exam_weight * 100)}% of the exam · {p.trend}</span>
                  {rec && <span className="block text-neutral-700">{rec.action} <span className="text-neutral-500">({rec.load})</span></span>}
                  {canManage && rec?.rec_id != null && <AssignPractice recId={rec.rec_id} topic={p.topic} disabled={r.recommendations.blocked_by_limit} onDone={() => undefined} />}
                </li>
              );
            })}
          </ol>
        )}
        {r.recommendations.extras.map((e, i) => (
          <p key={i} className="mt-3 rounded-lg bg-neutral-50 px-3 py-2 text-sm"><span className="font-medium">{e.subject}:</span> {e.action} <span className="text-neutral-500">({e.why}{e.topics.length ? `; e.g. ${e.topics.slice(0, 2).join(', ')}` : ''})</span></p>
        ))}
        {r.recommendations.blocked_by_limit && <p className="mt-3 text-sm text-amber-800">This student already works on the maximum number of topics at once. Finish one before adding another.</p>}
      </div>

      {r.interventions.length > 0 && (
        <div className={card} aria-label="Practice">
          <h2 className="text-sm font-semibold">Practice</h2>
          <ul className="mt-2 divide-y divide-neutral-100 text-sm">
            {r.interventions.map((i) => (
              <li key={i.id} className="space-y-1.5 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{i.topic ?? 'Practice'}</span>
                  <span className="text-neutral-500">{i.subject}</span>
                  <Stage status={i.status} />
                  <span className="text-xs tabular-nums text-neutral-500">{i.start ?? '—'} → {i.due ?? '—'}</span>
                </div>
                {i.status === 'reassessed' && <ResultSummary result={i.result} subject={i.subject} />}
                {canManage && <PracticeActions practice={i} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
