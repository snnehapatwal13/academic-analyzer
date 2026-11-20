'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';

export interface CorrectionSheet {
  assessment: { id: number; title: string };
  topics: { topic_id: number; name: string; max_marks: number }[];
  students: { student_id: number; name: string; admission_no: string | null; section: string | null; absent: boolean; marks: Record<string, number | null> }[];
}

const key = (sid: number, tid: number) => `${sid}:${tid}`;
const same = (a: string, b: number | null) => (a.trim() === '' ? b === null : Number(a) === b);

/** Fix marks of a PUBLISHED assessment. Only what changed is sent, a reason is required, and the change is logged. */
export default function MarksCorrection({ sheet, onClose }: { sheet: CorrectionSheet; onClose: () => void }) {
  const qc = useQueryClient();
  const original = useMemo(() => {
    const o: Record<string, number | null> = {};
    sheet.students.forEach((s) => sheet.topics.forEach((t) => { o[key(s.student_id, t.topic_id)] = s.marks[String(t.topic_id)] ?? null; }));
    return o;
  }, [sheet]);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(original).map(([k, v]) => [k, v === null ? '' : String(v)])));
  const [absent, setAbsent] = useState<Record<number, boolean>>(() => Object.fromEntries(sheet.students.map((s) => [s.student_id, s.absent])));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const maxOf = Object.fromEntries(sheet.topics.map((t) => [t.topic_id, t.max_marks]));

  const problem = (sid: number, tid: number): string | null => {
    const raw = values[key(sid, tid)];
    if (raw === undefined || raw.trim() === '') return absent[sid] ? null : 'A published mark cannot be left empty.';
    const n = Number(raw);
    if (Number.isNaN(n) || n < 0) return 'Marks must be a number, 0 or more.';
    if (n > maxOf[tid]) return `At most ${maxOf[tid]} for this topic.`;
    return null;
  };

  const absentChanges = sheet.students.filter((s) => absent[s.student_id] !== s.absent);
  const cellChanges = sheet.students.flatMap((s) => (absent[s.student_id] ? [] : sheet.topics
    .filter((t) => !same(values[key(s.student_id, t.topic_id)] ?? '', original[key(s.student_id, t.topic_id)]))
    .map((t) => ({ student_id: s.student_id, topic_id: t.topic_id, marks: Number(values[key(s.student_id, t.topic_id)]) }))));
  const anyProblem = sheet.students.some((s) => !absent[s.student_id] && sheet.topics.some((t) => problem(s.student_id, t.topic_id)));
  const changes = absentChanges.length + cellChanges.length;
  const canSave = changes > 0 && !anyProblem && reason.trim().length >= 3 && !busy;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/marks/assessments/${sheet.assessment.id}/corrections`, {
        reason: reason.trim(),
        cells: cellChanges,
        absent: absentChanges.map((s) => ({ student_id: s.student_id, absent: absent[s.student_id] })),
      });
      await qc.invalidateQueries({ queryKey: ['sheet', sheet.assessment.id] });
      for (const k of ['assessments', 'report', 'dashboard']) qc.invalidateQueries({ queryKey: [k] });
      setDone(changes);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (done !== null) {
    return (
      <div role="status" className="rounded-lg bg-green-50 px-3 py-3 text-sm text-green-800">
        {done} mark{done === 1 ? '' : 's'} corrected and written to the change log. Predictions for the students affected are being updated.{' '}
        <button className="ml-2 underline" onClick={onClose}>Back to the marks</button>
      </div>
    );
  }
  return (
    <section aria-label="Correct marks" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/40 p-4">
      <div>
        <h2 className="text-sm font-semibold">Correct marks</h2>
        <p className="mt-0.5 text-xs text-neutral-600">Change a mark that was entered wrongly. Give a reason: it is saved with the old and new values, and the predictions of the students you change are recalculated.</p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Student</th>
              <th className="px-2">Absent</th>
              {sheet.topics.map((t) => <th key={t.topic_id} className="px-2 text-right normal-case"><span className="block font-semibold text-neutral-700">{t.name}</span><span className="font-normal">out of {t.max_marks}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {sheet.students.map((s) => (
              <tr key={s.student_id} className="border-t border-neutral-100">
                <td className="px-3 py-1.5"><span className="font-medium">{s.name}</span><span className="ml-2 text-xs text-neutral-500">{s.section ? `${s.section} · ` : ''}{s.admission_no}</span></td>
                <td className="px-2"><input type="checkbox" aria-label={`Absent: ${s.name}`} checked={!!absent[s.student_id]} onChange={(e) => setAbsent((a) => ({ ...a, [s.student_id]: e.target.checked }))} /></td>
                {sheet.topics.map((t) => {
                  const p = problem(s.student_id, t.topic_id);
                  const changed = !absent[s.student_id] && !same(values[key(s.student_id, t.topic_id)] ?? '', original[key(s.student_id, t.topic_id)]);
                  return (
                    <td key={t.topic_id} className="px-2 py-1 text-right">
                      <input
                        inputMode="decimal"
                        aria-label={`${s.name}, ${t.name}`}
                        aria-invalid={!!p && !absent[s.student_id]}
                        disabled={!!absent[s.student_id]}
                        value={absent[s.student_id] ? '' : (values[key(s.student_id, t.topic_id)] ?? '')}
                        placeholder={absent[s.student_id] ? 'abs' : ''}
                        onChange={(e) => setValues((v) => ({ ...v, [key(s.student_id, t.topic_id)]: e.target.value }))}
                        className={`w-20 rounded-md border px-2 py-1 text-right text-sm disabled:bg-neutral-100 ${p && !absent[s.student_id] ? 'border-red-500 bg-red-50' : changed ? 'border-amber-500 bg-amber-50' : 'border-neutral-300'}`}
                      />
                      {p && !absent[s.student_id] && <span role="alert" className="block text-xs text-red-700">{p}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="block text-xs font-semibold">
        Reason for the correction (required)
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder="e.g. Added up the paper wrongly for question 3" className="mt-1 block w-full max-w-xl rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal" />
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn_primary" disabled={!canSave} onClick={() => void save()}>{busy ? 'Saving…' : `Save ${changes || ''} correction${changes === 1 ? '' : 's'}`.replace('  ', ' ')}</button>
        <button className="btn_border" onClick={onClose} disabled={busy}>Cancel</button>
        <span className="text-xs text-neutral-500">{changes === 0 ? 'Change a mark to enable saving.' : `${changes} change${changes === 1 ? '' : 's'} to save.`}</span>
      </div>
    </section>
  );
}
