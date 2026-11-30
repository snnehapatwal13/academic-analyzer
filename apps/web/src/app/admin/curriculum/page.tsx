'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import ClassPicker, { useClassPicker } from '@/components/admin/ClassPicker';
import { api } from '@/lib/api';

interface Topic {
  id: number;
  name: string;
  exam_weight: number;
  is_active: boolean;
  has_marks: boolean;
}
interface Domain {
  id: number;
  name: string;
  topics: Topic[];
}
interface Subject {
  id: number;
  name: string;
  final_max_marks: number;
  domains: Domain[];
  topics: number;
  weight_total: number;
  weights_ok: boolean;
  problem: string | null;
}
// Ready-made subjects, offered as suggestions while typing a new subject.
const COMMON = ['English', 'Mathematics', 'Science', 'Social Science', 'Hindi', 'Computer Science', 'Physics', 'Chemistry', 'Biology', 'History', 'Geography', 'Economics', 'Physical Education', 'Art', 'Environmental Studies', 'General Knowledge'];

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';

function ErrorNote({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {(error as Error).message}
    </p>
  ) : null;
}

function useChange<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['curriculum'] }) });
}

const pct = (x: number) => Math.round(x * 10000) / 100;

function SubjectCard({ subject, showArchived, defaultOpen }: { subject: Subject; showArchived: boolean; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  // The draft holds the percentages being typed; it starts from what is saved.
  const saved = Object.fromEntries(subject.domains.flatMap((d) => d.topics.filter((t) => t.is_active).map((t) => [t.id, String(pct(t.exam_weight))])));
  const [draft, setDraft] = useState<Record<number, string>>({});
  const value = (id: number) => draft[id] ?? saved[id];
  const total = Object.keys(saved).reduce((sum, id) => sum + (Number(value(Number(id))) || 0), 0);
  const balanced = Object.keys(saved).length > 0 && Math.abs(total - 100) <= 0.05;
  const dirty = Object.keys(draft).some((id) => Number(draft[Number(id)]) !== Number(saved[Number(id)]));

  const save = useChange(async () => {
    await api('PUT', `/curriculum/subjects/${subject.id}/weights`, { weights: Object.fromEntries(Object.keys(saved).map((id) => [id, Number(value(Number(id))) / 100])) });
    setDraft({});
  });
  const editSubject = useChange((v: { name?: string; final_max_marks?: number }) => api('PATCH', `/curriculum/subjects/${subject.id}`, v));
  const removeSubject = useChange(() => api('DELETE', `/curriculum/subjects/${subject.id}`));
  const addDomain = useChange((subject_id: number) => api('POST', '/domains', { subject_id, name: window.prompt('Domain name') ?? '' }));
  const renameDomain = useChange((v: { id: number; name: string }) => api('PATCH', `/curriculum/domains/${v.id}`, { name: v.name }));
  const removeDomain = useChange((id: number) => api('DELETE', `/domains/${id}`));
  const addTopic = useChange((v: { domain_id: number; name: string }) => api('POST', '/topics', { ...v, exam_weight: 0 }));
  const renameTopic = useChange((v: { id: number; name: string }) => api('PATCH', `/curriculum/topics/${v.id}`, { name: v.name }));
  const archive = useChange((v: { id: number; active: boolean }) => api('PATCH', `/curriculum/topics/${v.id}`, { is_active: v.active }));
  const removeTopic = useChange((id: number) => api('DELETE', `/topics/${id}`));
  const err = save.error ?? editSubject.error ?? removeSubject.error ?? addDomain.error ?? renameDomain.error ?? removeDomain.error ?? addTopic.error ?? renameTopic.error ?? archive.error ?? removeTopic.error;

  const ask = (label: string, current = '') => window.prompt(label, current)?.trim() || null;

  return (
    <section className={card} aria-label={subject.name}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} topics of ${subject.name}`} onClick={() => setOpen(!open)} className="flex h-6 w-6 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100">
          <span aria-hidden="true" className={`inline-block text-xs transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
        </button>
        <h2 className="text-sm font-semibold">{subject.name}</h2>
        <span className="text-xs text-neutral-500">{subject.topics} topic{subject.topics === 1 ? '' : 's'} · Final paper {subject.final_max_marks} marks</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${balanced ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}
          aria-label={`${subject.name} weights total`}
        >
          Weights {Math.round(total * 100) / 100}%{balanced ? ' ✓' : ' — must be 100%'}
        </span>
        <span className="ml-auto flex gap-2">
          <button className={small} onClick={() => { const n = ask('Subject name', subject.name); if (n) editSubject.mutate({ name: n }); }} aria-label={`Rename ${subject.name}`}>Rename</button>
          <button className={small} onClick={() => { const n = ask('Final exam marks', String(subject.final_max_marks)); if (n) editSubject.mutate({ final_max_marks: Number(n) }); }} aria-label={`Set marks for ${subject.name}`}>Marks</button>
          <button className={small} onClick={() => window.confirm(`Delete ${subject.name} and its topics?`) && removeSubject.mutate(undefined)} aria-label={`Delete ${subject.name}`}>Delete</button>
        </span>
      </div>

      {open && (
        <>
      {subject.domains.length === 0 && <p className="mt-3 text-sm text-neutral-500">No domains yet. Add one to start adding topics.</p>}
      {subject.domains.map((d) => (
        <div key={d.id} className="mt-4">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">{d.name}</h3>
            <button className={small} onClick={() => { const n = ask('Domain name', d.name); if (n) renameDomain.mutate({ id: d.id, name: n }); }} aria-label={`Rename domain ${d.name}`}>Rename</button>
            <button className={small} onClick={() => { const n = ask(`New topic in ${d.name}`); if (n) addTopic.mutate({ domain_id: d.id, name: n }); }} aria-label={`Add topic to ${d.name}`}>+ Topic</button>
            {d.topics.length === 0 && (
              <button className={small} onClick={() => removeDomain.mutate(d.id)} aria-label={`Delete domain ${d.name}`}>Delete</button>
            )}
          </div>
          <ul className="mt-1 divide-y divide-neutral-100">
            {d.topics
              .filter((t) => t.is_active || showArchived)
              .map((t) => (
                <li key={t.id} className={`flex flex-wrap items-center gap-3 py-1.5 text-sm ${t.is_active ? '' : 'text-neutral-500'}`}>
                  <span className="min-w-40 flex-1">
                    {t.name}
                    {t.has_marks && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-600">has marks</span>}
                    {!t.is_active && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs">archived</span>}
                  </span>
                  {t.is_active ? (
                    <label className="flex items-center gap-1">
                      <input
                        aria-label={`Weight of ${t.name}`}
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={value(t.id)}
                        onChange={(e) => setDraft({ ...draft, [t.id]: e.target.value })}
                        className={`${input} w-20 text-right`}
                      />
                      %
                    </label>
                  ) : (
                    <span className="w-24 text-right">{pct(t.exam_weight)}%</span>
                  )}
                  <span className="flex gap-2">
                    <button className={small} onClick={() => { const n = ask('Topic name', t.name); if (n) renameTopic.mutate({ id: t.id, name: n }); }} aria-label={`Rename topic ${t.name}`}>Rename</button>
                    {t.is_active ? (
                      <button className={small} onClick={() => archive.mutate({ id: t.id, active: false })} aria-label={`Archive ${t.name}`}>Archive</button>
                    ) : (
                      <button className={small} onClick={() => archive.mutate({ id: t.id, active: true })} aria-label={`Restore ${t.name}`}>Restore</button>
                    )}
                    {!t.has_marks && (
                      <button className={small} onClick={() => window.confirm(`Delete ${t.name}?`) && removeTopic.mutate(t.id)} aria-label={`Delete topic ${t.name}`}>Delete</button>
                    )}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ))}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className={small} onClick={() => addDomain.mutate(subject.id)} aria-label={`Add domain to ${subject.name}`}>+ Domain</button>
        <button
          disabled={!balanced || !dirty || save.isPending}
          onClick={() => save.mutate(undefined)}
          className={primary}
        >
          {save.isPending ? 'Saving…' : 'Save weights'}
        </button>
        {!balanced && <span className="text-xs text-amber-700">{subject.problem && !dirty ? subject.problem : 'Topic weights must add up to exactly 100% before you can save.'}</span>}
        {balanced && dirty && <span className="text-xs text-neutral-500">Unsaved changes</span>}
      </div>
        </>
      )}
      <ErrorNote error={err} />
    </section>
  );
}

function ClassCurriculum({ classId }: { classId: number }) {
  const [showArchived, setShowArchived] = useState(false);
  const data = useQuery<Subject[]>({
    queryKey: ['curriculum', classId, showArchived],
    queryFn: () => api('GET', `/curriculum/classes/${classId}?include_archived=${showArchived}`),
  });
  const add = useChange((v: { name: string; final_max_marks: number }) => api('POST', `/curriculum/classes/${classId}/subjects`, v));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    add.mutate({ name: String(f.get('name')), final_max_marks: Number(f.get('marks')) }, { onSuccess: () => form.reset() });
  }

  if (data.isError) return <ErrorNote error={data.error} />;
  if (data.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  const subjects = data.data ?? [];
  const have = new Set(subjects.map((x) => x.name.toLowerCase()));
  const topics = subjects.reduce((n, x) => n + x.topics, 0);
  const off = subjects.filter((x) => !x.weights_ok).length;
  return (
    <div className="space-y-5">
      <section className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold">Add a subject</h2>
          <span className="text-xs text-neutral-500">
            {subjects.length} subject{subjects.length === 1 ? '' : 's'} · {topics} topic{topics === 1 ? '' : 's'}
            {subjects.length > 0 && (off ? <span className="ml-1 text-amber-700">· {off} need weights fixed</span> : <span className="ml-1 text-green-700">· all weights balanced</span>)}
          </span>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived topics
          </label>
        </div>
        <form onSubmit={onSubmit} className="mt-3 flex flex-wrap items-center gap-2">
          <input name="name" required list="common-subjects" placeholder="Pick or type a subject" aria-label="New subject name" className={`${input} w-64`} />
          <datalist id="common-subjects">
            {COMMON.filter((n) => !have.has(n.toLowerCase())).map((n) => <option key={n} value={n} />)}
          </datalist>
          <label className="flex items-center gap-1.5 text-sm text-neutral-600">
            Final exam marks
            <input name="marks" type="number" min={1} defaultValue={100} aria-label="Final exam marks" className={`${input} w-20`} />
          </label>
          <button className={primary}>Add subject</button>
        </form>
        <ErrorNote error={add.error} />
      </section>
      {subjects.length === 0 && <p className="text-sm text-neutral-500">This class has no subjects yet. Add the first one above.</p>}
      {subjects.map((s, i) => (
        <SubjectCard key={s.id} subject={s} showArchived={showArchived} defaultOpen={i === 0} />
      ))}
    </div>
  );
}

export default function CurriculumPage() {
  const pick = useClassPicker();
  const { classes, items, current, year } = pick;
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Subjects and topics</h1>
              <p className="text-xs text-neutral-500">What each class is taught. Topic weights must add up to 100% per subject; marks are tagged to topics to find weak spots.</p>
            </div>
          </div>
          {classes.isError ? <ErrorNote error={classes.error} /> : classes.data && items.length === 0 ? (
            <div className={card}>
              <p className="text-sm">No classes are set up for {year || 'this year'} yet. <Link href="/admin/academics" className="underline">Set them up first</Link>.</p>
            </div>
          ) : (
            <>
              <ClassPicker pick={pick} />
              {current && <ClassCurriculum key={current.id} classId={current.id} />}
            </>
          )}
        </div>
      )}
    </RoleShell>
  );
}
