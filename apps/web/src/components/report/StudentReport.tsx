'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Modal from '@/components/workspace/Modal';
import { PracticeActions, ResultSummary, Stage } from '@/components/workspace/practice';
import { BAND_STYLE, RISK_BADGE } from '@/components/workspace/risk';
import { api } from '@/lib/api';
import RangeTrack from './RangeTrack';
import StudentInsight from './StudentInsight';
import type { Domain, Report, SubjectReport, Topic } from './types';
import { classLabel } from '@/lib/classLabel';

const card = 'rounded-2xl border border-neutral-200 bg-white p-5';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100';
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${Math.round(n * 10) / 10}%`);
const RISK_DOT: Record<string, string> = { High: 'bg-red-500', Medium: 'bg-amber-400', Low: 'bg-emerald-500' };
const barColor = (p: number | null | undefined) => {
  if (p == null) return 'bg-neutral-300';
  if (p >= 80) return 'bg-emerald-400';
  if (p >= 60) return 'bg-amber-400';
  if (p >= 40) return 'bg-orange-400';
  return 'bg-red-400';
};

const Badge = ({ text, style }: { text: string; style?: string }) => (
  <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${style ?? 'bg-neutral-100 text-neutral-700'}`}>{text}</span>
);

// ─── assessment sources modal ────────────────────────────────────────────────
function SubjectSources({ subject, onClose }: { subject: SubjectReport; onClose: () => void }) {
  return (
    <Modal title={`${subject.name}: the assessments behind this`} onClose={onClose}>
      <p className="text-sm text-neutral-600">Every number for this subject comes from these assessments. &quot;Recent&quot; marks the ones that count toward the recent average.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500">
            <tr><th className="py-1 pr-3">Assessment</th><th className="pr-3">Date</th><th className="pr-3">Marks</th><th className="pr-3">Score</th><th className="pr-3">Weight</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {subject.points.map((p) => (
              <tr key={p.assessment_id} className="border-t border-neutral-100">
                <td className="py-1.5 pr-3"><span className="font-medium">{p.title}</span><span className="block text-xs text-neutral-500">{p.type}</span></td>
                <td className="pr-3 tabular-nums text-sm">{p.date}</td>
                <td className="pr-3 tabular-nums">{p.m} / {p.M}</td>
                <td className="pr-3 tabular-nums font-medium">{pct(p.pct)}</td>
                <td className="pr-3 tabular-nums">{p.weight}</td>
                <td>{p.in_recent && <Badge text="recent" style="bg-blue-100 text-blue-800" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function TopicSources({ topic, onClose }: { topic: Topic; onClose: () => void }) {
  return (
    <Modal title={`${topic.name}: the assessments behind this`} onClose={onClose}>
      {(topic.points ?? []).length === 0 ? (
        <p className="text-sm text-neutral-500">No assessment has covered this topic yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500">
              <tr><th className="py-1 pr-3">Assessment</th><th className="pr-3">Date</th><th className="pr-3">Score on this topic</th><th className="pr-3">Weight</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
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
        </div>
      )}
    </Modal>
  );
}

// ─── progress chart ──────────────────────────────────────────────────────────
export function shortLabel(s: string) {
  return s
    .replace(/class\s+test/gi, 'CT')
    .replace(/weekly\s+test/gi, 'WT')
    .replace(/pre-?board/gi, 'PB')
    .replace(/periodic\s+test/gi, 'PT')
    .replace(/unit\s+test/gi, 'UT')
    .replace(/half[\s-]yearly(\s+exam)?/gi, 'HY')
    .replace(/final(\s+exam)?/gi, 'Final')
    .replace(/terminal\s+exam/gi, 'Terminal')
    .replace(/^after\s+/i, '');
}

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Unit Test 1 - Mathematics" -> "Unit Test 1": the subject is already named on the page, so the axis only says which test it was, in words. */
export function chartLabel(title: string, subject: string) {
  const sub = esc(subject.trim());
  return title.replace(/^after\s+/i, '').replace(new RegExp(`\\s*[-–·:|]\\s*${sub}\\s*$`, 'i'), '').replace(new RegExp(`^${sub}\\s*[-–·:|]?\\s*`, 'i'), '')
    .replace(/\s+exam$/i, '').trim() || title;
}

/** Axis label that stays inside the chart: the first one starts at the left edge, the last one ends at the right edge. */
function AxisTick({ x, y, payload, index, visibleTicksCount, labels }: { x?: number; y?: number; payload?: { value: string }; index?: number; visibleTicksCount?: number; labels?: Record<string, string> }) {
  const anchor = index === 0 ? 'start' : index === (visibleTicksCount ?? 0) - 1 ? 'end' : 'middle';
  return <text x={x} y={(y ?? 0) + 12} textAnchor={anchor} fontSize={10} fill="#6b6b6b">{labels?.[payload?.value ?? ''] ?? payload?.value}</text>;
}

function Progress({ subject }: { subject: SubjectReport }) {
  const { data, labels } = useMemo(() => {
    // One row per assessment (not per date), so two tests on the same day never overwrite each other.
    const rows = new Map<string, { key: string; date: string; score?: number; predicted?: number }>();
    const labels: Record<string, string> = {};
    const row = (key: string, date: string, title: string) => {
      if (!rows.has(key)) { rows.set(key, { key, date }); labels[key] = chartLabel(title, subject.name); }
      return rows.get(key)!;
    };
    subject.points.forEach((p) => { row(`a${p.assessment_id}`, p.date, p.title).score = p.pct; });
    subject.history.forEach((h, i) => { row(h.kind === 'assessment' && h.assessment_id != null ? `a${h.assessment_id}` : `r${h.date}${i}`, h.date, h.event).predicted = h.P; });
    return { data: [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key)), labels };
  }, [subject]);

  if (data.length < 2) return (
    <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50">
      <p className="text-sm text-neutral-500">Chart appears after two assessments.</p>
    </div>
  );

  return (
    <div className="h-52" role="img" aria-label={`${subject.name} progress`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" />
          <XAxis dataKey="key" tick={<AxisTick labels={labels} />} interval={0} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(k) => labels[String(k)] ?? String(k)} />
          <Legend iconType="line" wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" name="Score" dataKey="score" stroke="#171717" strokeWidth={2} connectNulls dot={{ r: 3 }} />
          <Line type="monotone" name="Predicted" dataKey="predicted" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 3" connectNulls dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── topic picker: choose a topic (grouped by domain), see its detail ───────
function Domains({ domains }: { domains: Domain[] }) {
  const all = domains.flatMap((d) => d.topics.map((t) => ({ t, d })));
  const first = all.find((x) => x.t.priority)?.t.id ?? all.find((x) => x.t.assessed)?.t.id ?? all[0]?.t.id;
  const [picked, setPicked] = useState<number | undefined>(first);
  const [source, setSource] = useState<Topic | null>(null);
  const cur = all.find((x) => x.t.id === picked) ?? all[0];
  if (!cur) return null;
  const { t, d } = cur;
  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium">
        Choose a topic
        <select value={t.id} onChange={(e) => setPicked(Number(e.target.value))} className="mt-1 block w-full max-w-md rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
          {domains.map((dom) => (
            <optgroup key={dom.id} label={dom.name}>
              {dom.topics.map((x) => <option key={x.id} value={x.id}>{x.name}{x.assessed && x.pct != null ? ` – ${Math.round(x.pct)}%` : ' – not assessed yet'}</option>)}
            </optgroup>
          ))}
        </select>
      </label>

      <div className="rounded-xl border border-neutral-200 p-4" aria-label="Topic detail">
        <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Domain</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold">{d.name}</span>
          {d.assessed ? (
            <>
              <span className="tabular-nums text-sm">{pct(d.pct)}</span>
              {d.band && <Badge text={d.band} style={BAND_STYLE[d.band]} />}
              {d.trend && <span className="text-xs text-neutral-500">{d.trend}</span>}
            </>
          ) : <span className="text-xs text-neutral-500">not assessed yet</span>}
        </div>

        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-neutral-500">Topic</p>
        <p className="text-lg font-semibold">{t.name}</p>
        {t.label && <p className="text-xs text-neutral-500">{t.label}</p>}
        {t.assessed ? (
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-neutral-500">Score</dt><dd className="font-semibold tabular-nums">{pct(t.pct)} {t.band && <Badge text={t.band} style={BAND_STYLE[t.band]} />}</dd></div>
            <div><dt className="text-xs text-neutral-500">Trend</dt><dd>{t.trend ?? '—'}</dd></div>
            <div><dt className="text-xs text-neutral-500">Tests</dt><dd className="tabular-nums">{t.n ?? 0}</dd></div>
            <div><dt className="text-xs text-neutral-500">Exam weight</dt><dd className="tabular-nums">{Math.round(t.exam_weight * 100)}%</dd></div>
          </dl>
        ) : <p className="mt-2 text-sm text-neutral-500">Not assessed yet. Exam weight {Math.round(t.exam_weight * 100)}%.</p>}
        {t.priority ? <p className="mt-3"><Badge text={`Work-on-first priority #${t.priority}`} style="bg-red-100 text-red-800" /></p> : null}
        {t.reassessed_pct != null && (
          <p className="mt-2 text-xs text-purple-700">{pct(t.pct_before_reassessment)} → {pct(t.reassessed_pct)} after reassessment</p>
        )}
        {t.assessed && <button className={`${small} mt-3`} aria-label={`Sources for ${t.name}`} onClick={() => setSource(t)}>Sources</button>}
      </div>
      {source && <TopicSources topic={source} onClose={() => setSource(null)} />}
    </div>
  );
}

// ─── subject panel ───────────────────────────────────────────────────────────
function SubjectPanel({ subject, target, tabId }: { subject: SubjectReport; target: number | null; tabId?: string }) {
  const [sources, setSources] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const p = subject.prediction;

  return (
    <div className="space-y-5" role="tabpanel" id={tabId} aria-label={subject.name}>

      {/* Prediction + Chart side by side on large screens */}
      <div className="grid gap-5 lg:grid-cols-2">

        {/* Left — prediction card */}
        <div className={card}>
          <h2 className="text-lg font-semibold">{subject.name}</h2>
          <p className="mt-0.5 text-xs text-neutral-500">How this subject is likely to go in the final exam.</p>
          <p className="mt-0.5 text-sm text-neutral-500">
            {subject.n} assessment{subject.n === 1 ? '' : 's'} · {Math.round(subject.coverage)}% of exam syllabus covered
            {subject.trend ? ` · ${subject.trend}` : ''}
          </p>

          {p === null ? (
            <p className="mt-4 text-sm text-neutral-500">Not enough evidence to predict this subject yet.</p>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="text-2xl font-bold tabular-nums">{p.low}–{p.high}%</span>
                <Badge text={`${p.risk} risk`} style={RISK_BADGE[p.risk]} />
                <span className="text-sm text-neutral-500">~{p.P}% · {p.confidence} confidence</span>
              </div>
              <div className="mt-3">
                <RangeTrack low={p.low} high={p.high} predicted={p.P} risk={p.risk} target={target} />
              </div>

              {/* H and R stat tiles */}
              <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-neutral-100 bg-neutral-50 divide-x divide-neutral-100">
                <div className="px-4 py-3">
                  <p className="text-xs font-medium text-neutral-500">Historical avg (H)</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">{pct(subject.H)}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">Average of all tests so far</p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs font-medium text-neutral-500">Recent avg (R)</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">{pct(subject.R)}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">Average of the latest tests</p>
                </div>
              </div>

              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-medium text-neutral-700 hover:text-[#222222]">Why this range?</summary>
                <div className="mt-2 space-y-1.5 rounded-lg bg-neutral-50 p-3 text-neutral-600">
                  <p>
                    Base estimate {p.base}%
                    {p.trend_adjustment ? `, trend adj. ${p.trend_adjustment > 0 ? '+' : ''}${p.trend_adjustment}` : ''}
                    {p.shift ? `, reassessment shift ${p.shift > 0 ? '+' : ''}${p.shift}` : ''}.
                  </p>
                  <p>Range width: {p.range_parts.map(([k, v]) => `${k} ${v}`).join(' + ')}. {p.confidence_reason}.</p>
                  {p.factors.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4">
                      {p.factors.map((f) => <li key={f}>{f}</li>)}
                    </ul>
                  )}
                  {p.escalated && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                      Risk raised from {p.base_risk} to {p.risk}: {p.escalation.join('; ')}.
                    </p>
                  )}
                </div>
              </details>
            </>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button className={small} onClick={() => setSources(true)} disabled={subject.points.length === 0}>
              Assessment sources
            </button>
            <button className={small} aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)} disabled={subject.history.length === 0}>
              {showHistory ? 'Hide' : 'Show'} prediction history
            </button>
          </div>

          {showHistory && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-neutral-500">
                  <tr><th className="py-1 pr-3">After</th><th className="pr-3">Predicted</th><th className="pr-3">Risk</th><th><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {subject.history.map((h, i) => (
                    <tr key={i} className="border-t border-neutral-100">
                      <td className="py-1.5 pr-3 text-xs text-neutral-600">{h.event}</td>
                      <td className="pr-3 tabular-nums text-xs">{h.low}–{h.high}% <span className="text-neutral-500">(~{h.P}%)</span></td>
                      <td className="pr-3"><Badge text={h.risk} style={RISK_BADGE[h.risk]} /></td>
                      <td>{h.kind === 'reassessment' && <Badge text="reassessment" style="bg-purple-100 text-purple-800" />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right — progress chart */}
        <div className={card}>
          <h3 className="mb-1 text-sm font-semibold">Score history</h3>
          <p className="mb-3 text-xs text-neutral-500">Black line: the marks scored in each test. Blue dashed line: the final exam score that was predicted after that test. If the blue line is falling, the forecast is getting worse.</p>
          <Progress subject={subject} />
        </div>
      </div>

      {/* Domains and topics — full width */}
      <div className={card}>
        <h3 className="text-sm font-semibold">Topics</h3>
        <p className="mb-3 mt-0.5 text-xs text-neutral-500">Pick a topic to see how well it is understood, which domain (a group of related topics) it belongs to, and how much it counts in the final exam.</p>
        {subject.domains.length === 0
          ? <p className="text-sm text-neutral-500">This subject has no topics yet.</p>
          : <Domains domains={subject.domains} />}
      </div>

      {sources && <SubjectSources subject={subject} onClose={() => setSources(false)} />}
    </div>
  );
}

// ─── assign practice ─────────────────────────────────────────────────────────
const inputCls = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const todayISO = () => new Date().toISOString().slice(0, 10);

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
  if (!open) return (
    <button className={small} disabled={disabled} onClick={() => setOpen(true)} aria-label={`Assign practice for ${topic}`}>
      Assign practice
    </button>
  );
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-neutral-50 p-2"
      onSubmit={(e) => { e.preventDefault(); assign.mutate(); }}
      aria-label={`Assign practice for ${topic}`}
    >
      <label className="text-xs font-medium">
        Start
        <input type="date" required value={start} onChange={(e) => setStart(e.target.value)} className={`${inputCls} mt-0.5 block`} />
      </label>
      <label className="text-xs font-medium">
        Due (optional)
        <input type="date" min={start} value={due} onChange={(e) => setDue(e.target.value)} className={`${inputCls} mt-0.5 block`} />
      </label>
      <button className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40" disabled={assign.isPending}>
        {assign.isPending ? 'Assigning…' : 'Assign'}
      </button>
      <button type="button" className={small} onClick={() => setOpen(false)}>Cancel</button>
      {assign.isError && <p role="alert" className="w-full text-xs text-red-700">{(assign.error as Error).message}</p>}
    </form>
  );
}

// ─── main report ─────────────────────────────────────────────────────────────
export default function StudentReport({ studentId, canManage = false }: { studentId: number; canManage?: boolean }) {
  const q = useQuery<Report>({ queryKey: ['report', studentId], queryFn: () => api('GET', `/students/${studentId}/report`) });
  const [tab, setTab] = useState<number | null>(null);

  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <p role="status" className="text-sm text-neutral-500">Loading…</p>;

  const r = q.data;
  const subject = r.subjects.find((s) => s.id === tab) ?? r.subjects[0];
  const recFor = (topicId: number) => r.recommendations.topics.find((t) => t.topic_id === topicId);
  const target = r.student.target;

  return (
    <div className="space-y-5">

      {/* Student header: name, class and roll number first */}
      <div>
        <h1 className="text-2xl font-semibold">{r.student.name}</h1>
        <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-sm font-medium text-neutral-800" aria-label="Class and roll number">
          {r.student.grade != null && <span className="rounded-md bg-neutral-100 px-2 py-0.5">{classLabel({ grade: r.student.grade })}{r.student.section ? ` – ${r.student.section}` : ''}</span>}
          {r.student.grade == null && r.student.section && <span className="rounded-md bg-neutral-100 px-2 py-0.5">Section {r.student.section}</span>}
          {r.student.roll_no && <span className="rounded-md bg-neutral-100 px-2 py-0.5">Roll no {r.student.roll_no}</span>}
          {r.student.admission_no && <span className="rounded-md bg-neutral-100 px-2 py-0.5">Admission no {r.student.admission_no}</span>}
        </p>
        <p className="mt-1 text-xs text-neutral-500">
          {r.as_of ? `as of ${new Date(r.as_of).toLocaleDateString()}` : ''}
          {` · rules v${r.config_version}`}
          {target !== null ? ` · target ${target}%` : ''}
        </p>
      </div>

      <StudentInsight report={r} />

      {/* Overall prediction */}
      {r.overall === null ? (
        <div className={card}>
          <p className="text-sm text-neutral-600">No results yet. A report appears once an assessment has been published.</p>
        </div>
      ) : (
        <div className={`${card} grid gap-6 lg:grid-cols-[1fr_220px]`} aria-label="Overall prediction">
          {/* Left: range + track */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Overall prediction</p>
            <p className="mt-0.5 text-xs text-neutral-500">The score the final exam is likely to give, using every test so far. The bar shows the likely range; the dot is the best guess.</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="text-4xl font-bold tabular-nums">{r.overall.low}–{r.overall.high}%</span>
              <Badge text={`${r.overall.risk} risk`} style={RISK_BADGE[r.overall.risk]} />
            </div>
            <p className="mt-1 text-sm text-neutral-500">
              best estimate {r.overall.P}% · {r.overall.confidence} confidence · {r.overall.trend}
            </p>
            <div className="mt-3">
              <RangeTrack low={r.overall.low} high={r.overall.high} predicted={r.overall.P} risk={r.overall.risk} target={target} />
            </div>
            <p className="mt-2 text-xs text-neutral-500">An estimate from marks so far — not a guarantee.</p>
          </div>

          {/* Right: per-subject quick view */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">By subject</p>
            <p className="mb-2.5 mt-0.5 text-xs text-neutral-500">Likely final score per subject. Dot: green = low risk, amber = medium, red = high.</p>
            <ul className="space-y-2">
              {r.subjects.map((s) => (
                <li key={s.id} className="flex items-center gap-2.5 text-sm">
                  <div className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${s.prediction ? RISK_DOT[s.prediction.risk] ?? 'bg-neutral-300' : 'bg-neutral-200'}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                  {s.prediction
                    ? <span className="flex-shrink-0 tabular-nums text-xs text-neutral-500" aria-label={`${s.prediction.low}–${s.prediction.high}%, ${s.prediction.risk} risk`}>{s.prediction.low}–{s.prediction.high}%</span>
                    : <span className="flex-shrink-0 text-xs text-neutral-500">no data</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Subject tabs */}
      {r.subjects.length > 0 && (
        <>
          <div role="tablist" aria-label="Subjects" className="flex flex-wrap gap-2">
            {r.subjects.map((s) => {
              const active = s.id === subject.id;
              const riskDot = s.prediction ? RISK_DOT[s.prediction.risk] : null;
              return (
                <button
                  key={s.id}
                  role="tab"
                  id={`tab-${s.id}`}
                  aria-selected={active}
                  aria-controls={`tabpanel-${s.id}`}
                  onClick={() => setTab(s.id)}
                  className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                    active ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-50'
                  }`}
                >
                  {riskDot && (
                    <span className={`h-2 w-2 flex-shrink-0 rounded-full ${active ? 'opacity-70' : ''} ${riskDot}`} aria-hidden="true" />
                  )}
                  <span>{s.name}</span>
                  {s.prediction && (
                    <span className={`text-xs ${active ? 'opacity-60' : 'text-neutral-500'}`} aria-label={`${s.prediction.low}–${s.prediction.high}%`}>
                      {s.prediction.low}–{s.prediction.high}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <SubjectPanel key={subject.id} subject={subject} target={target} tabId={`tabpanel-${subject.id}`} />
        </>
      )}

      {/* Priority topics */}
      <div className={card} aria-label="What to work on next">
        <h2 className="text-sm font-semibold">What to work on next</h2>
        <p className="mt-0.5 text-xs text-neutral-500">The weakest topics that count the most in the exam, in order. Start with number 1.</p>
        {r.priorities.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">No priority topics yet.</p>
        ) : (
          <ol className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {r.priorities.map((p) => {
              const rec = recFor(p.topic_id);
              return (
                <li key={p.topic_id} className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white">
                      {p.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm leading-snug">{p.topic}</p>
                      <p className="text-xs text-neutral-500 mt-0.5">{p.subject}</p>
                    </div>
                  </div>

                  {/* Mini progress bar */}
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-neutral-500">
                      <span>Current: <strong className="tabular-nums">{pct(p.pct)}</strong></span>
                      <span>Exam wt: {Math.round(p.exam_weight * 100)}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200" role="img" aria-label={`Score ${pct(p.pct)}`}>
                      <div
                        className={`h-1.5 rounded-full transition-all ${barColor(p.pct)}`}
                        style={{ width: `${Math.max(0, Math.min(100, p.pct ?? 0))}%` }}
                      />
                    </div>
                  </div>

                  {p.trend && <p className="mt-2 text-xs text-neutral-500">{p.trend}</p>}
                  {rec && <p className="mt-1.5 text-xs text-neutral-700">{rec.action} <span className="text-neutral-500">({rec.load})</span></p>}

                  {canManage && rec?.rec_id != null && (
                    <div className="mt-3">
                      <AssignPractice recId={rec.rec_id} topic={p.topic} disabled={r.recommendations.blocked_by_limit} onDone={() => undefined} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {r.recommendations.extras.map((e, i) => (
          <p key={i} className="mt-3 rounded-lg bg-neutral-50 px-3 py-2 text-sm">
            <span className="font-semibold">{e.subject}:</span>{' '}
            {e.action}{' '}
            <span className="text-neutral-500">({e.why}{e.topics.length ? `; e.g. ${e.topics.slice(0, 2).join(', ')}` : ''})</span>
          </p>
        ))}

        {r.recommendations.blocked_by_limit && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            This student already works on the maximum number of topics at once. Finish one before adding another.
          </p>
        )}
      </div>

      {/* Practice interventions */}
      {r.interventions.length > 0 && (
        <div className={card} aria-label="Practice tasks">
          <h2 className="text-sm font-semibold">Practice tasks</h2>
          <p className="mt-0.5 text-xs text-neutral-500">Extra practice given for weak topics, and how far along each one is.</p>
          <ul className="mt-2 divide-y divide-neutral-100 text-sm">
            {r.interventions.map((i) => (
              <li key={i.id} className="space-y-1.5 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{i.topic ?? 'Practice'}</span>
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
