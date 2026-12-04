'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import MarksCorrection from './MarksCorrection';
import MarksImport from './MarksImport';
import { classLabel } from '@/lib/classLabel';

interface Sheet {
  assessment: { id: number; title: string; subject: string; type: string; grade: number; date: string; max_marks: number; sections: string[] | null; status: string; for_student?: string | null };
  // (a reassessment sheet belongs to one student)
  topics: { topic_id: number; name: string; max_marks: number }[];
  students: { student_id: number; name: string; admission_no: string | null; section: string | null; absent: boolean; marks: Record<string, number | null> }[];
  summary: { students: number; absent: number; cells: number; entered: number; complete: boolean };
  locked: boolean;
  correctable?: boolean;
}
interface Pred {
  predicted: number;
  low: number;
  high: number;
  risk: string;
}
interface Loop {
  topic: string;
  topic_before: number | null;
  topic_after: number | null;
  before: Pred | null;
  after: Pred | null;
}
type Status = { kind: 'saved' } | { kind: 'saving' } | { kind: 'error'; message: string } | { kind: 'idle' };

const DEBOUNCE_MS = 700;
const key = (sid: number, tid: number) => `${sid}:${tid}`;
const num = (v: string | undefined) => (v === undefined || v.trim() === '' ? null : Number(v));
const round2 = (n: number) => Math.round(n * 100) / 100;

const a_subject = (d: Sheet | undefined) => d?.assessment.subject ?? 'Subject';

export default function MarksGrid({ assessmentId }: { assessmentId: number }) {
  const qc = useQueryClient();
  const q = useQuery<Sheet>({ queryKey: ['sheet', assessmentId], queryFn: () => api('GET', `/marks/assessments/${assessmentId}/sheet`), refetchOnWindowFocus: false, staleTime: Infinity });
  const [values, setValues] = useState<Record<string, string>>({});
  const [absent, setAbsent] = useState<Record<number, boolean>>({});
  const [summary, setSummary] = useState<Sheet['summary'] | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const pending = useRef<Map<string, { sid: number; tid: number; value: string }>>(new Map());
  const pendingAbsent = useRef<Map<number, boolean>>(new Map());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loaded = useRef(false);
  const [showImport, setShowImport] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<number | null>(null);
  const [loop, setLoop] = useState<Loop | null>(null);
  const job = useQuery<{ status: string; seconds: number | null; error: string | null }>({
    queryKey: ['job', jobId],
    queryFn: () => api('GET', `/jobs/${jobId}`),
    enabled: jobId !== null,
    refetchInterval: (query) => (['done', 'failed'].includes(query.state.data?.status ?? '') ? false : 1500),
  });

  // Start from what the server has, once.
  useEffect(() => {
    if (!q.data || loaded.current) return;
    loaded.current = true;
    const v: Record<string, string> = {};
    const a: Record<number, boolean> = {};
    q.data.students.forEach((s) => {
      a[s.student_id] = s.absent;
      Object.entries(s.marks).forEach(([tid, m]) => {
        if (m !== null) v[key(s.student_id, Number(tid))] = String(m);
      });
    });
    setValues(v);
    setAbsent(a);
    setSummary(q.data.summary);
  }, [q.data]);

  const maxOf = useMemo(() => Object.fromEntries((q.data?.topics ?? []).map((t) => [t.topic_id, t.max_marks])), [q.data]);

  const invalid = useCallback(
    (sid: number, tid: number): string | null => {
      const raw = values[key(sid, tid)];
      const n = num(raw);
      if (n === null) return null;
      if (Number.isNaN(n) || n < 0) return 'Marks must be a number, 0 or more.';
      if (n > maxOf[tid]) return `At most ${maxOf[tid]} for this topic.`;
      return null;
    },
    [values, maxOf],
  );

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const cells = [...pending.current.values()];
    const abs = [...pendingAbsent.current.entries()];
    if (cells.length === 0 && abs.length === 0) return;
    const body = {
      cells: cells.map((c) => ({ student_id: c.sid, topic_id: c.tid, marks: num(c.value) })),
      absent: abs.map(([student_id, a]) => ({ student_id, absent: a })),
    };
    setStatus({ kind: 'saving' });
    try {
      const res = await api<{ summary: Sheet['summary'] }>('PUT', `/marks/assessments/${assessmentId}/sheet`, body);
      cells.forEach((c) => {
        const now = pending.current.get(key(c.sid, c.tid));
        if (now && now.value === c.value) pending.current.delete(key(c.sid, c.tid)); // typed again meanwhile: keep it queued
      });
      abs.forEach(([sid, a]) => {
        if (pendingAbsent.current.get(sid) === a) pendingAbsent.current.delete(sid);
      });
      setSummary(res.summary);
      setStatus(pending.current.size || pendingAbsent.current.size ? { kind: 'saving' } : { kind: 'saved' });
      qc.invalidateQueries({ queryKey: ['assessments'] });
    } catch (e) {
      setStatus({ kind: 'error', message: (e as Error).message });
    }
  }, [assessmentId, qc]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), DEBOUNCE_MS);
  }, [flush]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function onChange(sid: number, tid: number, value: string) {
    setValues((v) => ({ ...v, [key(sid, tid)]: value }));
    const n = num(value);
    if (n !== null && (Number.isNaN(n) || n < 0 || n > maxOf[tid])) {
      pending.current.delete(key(sid, tid)); // never send an impossible mark; the cell shows why
      return;
    }
    pending.current.set(key(sid, tid), { sid, tid, value });
    setStatus({ kind: 'saving' });
    schedule();
  }

  function toggleAbsent(sid: number, on: boolean) {
    setAbsent((a) => ({ ...a, [sid]: on }));
    if (on) {
      setValues((v) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith(`${sid}:`))));
      [...pending.current.keys()].filter((k) => k.startsWith(`${sid}:`)).forEach((k) => pending.current.delete(k));
    }
    pendingAbsent.current.set(sid, on);
    void flush();
  }

  /** After a CSV import the server has new marks: forget local values and load them again. */
  function reloadFromServer() {
    loaded.current = false;
    pending.current.clear();
    pendingAbsent.current.clear();
    setValues({});
    setStatus({ kind: 'idle' });
    qc.invalidateQueries({ queryKey: ['sheet', assessmentId] });
    qc.invalidateQueries({ queryKey: ['assessments'] });
  }

  async function publish() {
    if (!q.data) return;
    if (!window.confirm(`Publish “${q.data.assessment.title}”? The marks will be locked and the students' predictions will update. This cannot be undone.`)) return;
    setPublishError(null);
    setPublishing(true);
    try {
      await flush();
      if (pending.current.size || pendingAbsent.current.size) throw new Error('Some marks have not been saved yet. Fix the problem shown above, then publish.');
      const res = await api<{ job_id: number | null; loop?: Loop | null }>('POST', `/marks/assessments/${assessmentId}/publish`);
      setJobId(res.job_id);
      setLoop(res.loop ?? null);
      await qc.invalidateQueries({ queryKey: ['sheet', assessmentId] });
      qc.invalidateQueries({ queryKey: ['assessments'] });
    } catch (e) {
      setPublishError((e as Error).message);
    }
    setPublishing(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    const step = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    let next = r + step;
    for (;;) {
      const el = document.querySelector<HTMLInputElement>(`[data-r="${next}"][data-c="${c}"]`);
      if (!el) return;
      if (!el.disabled) {
        el.focus();
        el.select();
        return;
      }
      next += step; // skip absent students
    }
  }

  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (!q.data || !summary) return <p className="text-sm text-neutral-500">Loading…</p>;
  const { assessment: a, topics, students, locked } = q.data;
  const cellClass = 'w-20 rounded-md border px-2 py-1 text-right text-sm disabled:bg-neutral-100 disabled:text-neutral-500';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <p className="text-sm text-neutral-600">
          {a.for_student && <strong className="mr-2 text-[#222222]">For {a.for_student}</strong>}
          {a.subject} · {a.type} · {classLabel(a)}{a.sections ? ` (${a.sections.join(', ')})` : ''} · {a.date} · out of {a.max_marks}
        </p>
        <p role="status" aria-label="Save status" className={`ml-auto text-sm font-medium ${status.kind === 'error' ? 'text-red-700' : status.kind === 'saved' ? 'text-green-700' : 'text-neutral-500'}`}>
          {status.kind === 'saving' && 'Saving…'}
          {status.kind === 'saved' && 'All changes saved'}
          {status.kind === 'error' && `Not saved: ${status.message}`}
          {status.kind === 'error' && <button className="ml-2 rounded-lg border border-neutral-300 px-2 py-0.5 text-xs font-semibold" onClick={() => void flush()}>Retry</button>}
        </p>
      </div>
      {locked && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span>This assessment is published, so its marks are locked.{q.data.correctable ? ' If a mark was entered wrongly you can correct it.' : ''}</span>
          {q.data.correctable && !correcting && <button className="btn_primary ml-auto" onClick={() => setCorrecting(true)}>Correct marks</button>}
        </div>
      )}
      {correcting && q.data.correctable && <MarksCorrection sheet={q.data} onClose={() => setCorrecting(false)} />}
      <p aria-label="Progress" className="text-sm">
        {summary.entered} of {summary.cells} marks entered{summary.absent ? ` · ${summary.absent} absent` : ''}
        {summary.complete && <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs font-semibold text-green-800">complete</span>}
      </p>
      {!locked && students.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
            disabled={!summary.complete || publishing || status.kind === 'error'}
            onClick={() => void publish()}
          >
            {publishing ? 'Publishing…' : 'Publish marks'}
          </button>
          <button className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-semibold hover:bg-neutral-100" aria-expanded={showImport} onClick={() => setShowImport(!showImport)}>
            Import from CSV
          </button>
          {!summary.complete && <span className="text-sm text-neutral-500">Enter every mark, or tick Absent, to publish.</span>}
        </div>
      )}
      {!locked && showImport && <MarksImport assessmentId={assessmentId} beforeUpload={flush} onApplied={reloadFromServer} />}
      {publishError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{publishError}</p>}
      {loop && (
        <p role="status" aria-label="Publish result" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Reassessment recorded and the practice cycle closed.{' '}
          <strong>{loop.topic}</strong>: {loop.topic_before ?? '—'}% → {loop.topic_after ?? '—'}%.
          {loop.before && loop.after && (
            <> {a_subject(q.data)} prediction {loop.before.low}–{loop.before.high} → <strong>{loop.after.low}–{loop.after.high}</strong> ({loop.after.risk} risk).</>
          )}
        </p>
      )}
      {jobId !== null && (
        <p role="status" aria-label="Publish result" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Marks published and locked.{' '}
          {job.data?.status === 'done' ? `Predictions updated${job.data.seconds != null ? ` in ${job.data.seconds} s` : ''}.` : job.data?.status === 'failed' ? `The prediction update failed (${job.data.error}). An administrator can run it again.` : 'Updating predictions…'}
        </p>
      )}
      {correcting ? null : students.length === 0 ? (
        <p className="text-sm text-neutral-500">There are no students on this sheet for you. Check the assessment&apos;s sections and your assignments.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-2">Absent</th>
                {topics.map((t) => (
                  <th key={t.topic_id} className="px-2 text-right normal-case">
                    <span className="block font-semibold text-neutral-700">{t.name}</span>
                    <span className="font-normal">out of {t.max_marks}</span>
                  </th>
                ))}
                <th className="px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s, r) => {
                const isAbsent = !!absent[s.student_id];
                const total = topics.reduce((sum, t) => sum + (num(values[key(s.student_id, t.topic_id)]) || 0), 0);
                return (
                  <tr key={s.student_id} className={`border-t border-neutral-100 ${isAbsent ? 'bg-neutral-50' : ''}`}>
                    <td className="px-3 py-1.5">
                      <span className="font-medium">{s.name}</span>
                      <span className="ml-2 text-xs text-neutral-500">{s.section ? `${s.section} · ` : ''}{s.admission_no}</span>
                    </td>
                    <td className="px-2">
                      <input type="checkbox" aria-label={`Absent: ${s.name}`} checked={isAbsent} disabled={locked} onChange={(e) => toggleAbsent(s.student_id, e.target.checked)} />
                    </td>
                    {topics.map((t, c) => {
                      const problem = invalid(s.student_id, t.topic_id);
                      return (
                        <td key={t.topic_id} className="px-2 py-1 text-right">
                          <input
                            data-r={r}
                            data-c={c}
                            inputMode="decimal"
                            aria-label={`${s.name}, ${t.name}`}
                            aria-invalid={!!problem}
                            title={problem ?? undefined}
                            disabled={locked || isAbsent}
                            value={isAbsent ? '' : (values[key(s.student_id, t.topic_id)] ?? '')}
                            placeholder={isAbsent ? 'abs' : ''}
                            onChange={(e) => onChange(s.student_id, t.topic_id, e.target.value)}
                            onBlur={() => void flush()}
                            onKeyDown={(e) => onKeyDown(e, r, c)}
                            className={`${cellClass} ${problem ? 'border-red-500 bg-red-50' : 'border-neutral-300'}`}
                          />
                          {problem && <span role="alert" className="block text-xs text-red-700">{problem}</span>}
                        </td>
                      );
                    })}
                    <td className="px-3 text-right tabular-nums">{isAbsent ? '—' : `${round2(total)} / ${a.max_marks}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-neutral-500">Type marks and they save by themselves. Enter or the up and down arrows move between students. Leave a cell empty if the mark is not in yet.</p>
    </div>
  );
}
