'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface ClassRow {
  class_id: number;
  grade: number;
  academic_year: string;
}
interface Topic {
  id: number;
  name: string;
  is_active: boolean;
}
interface Subject {
  id: number;
  name: string;
  domains: { id: number; name: string; topics: Topic[] }[];
}
interface AType {
  id: number;
  name: string;
  is_final: boolean;
}
interface Mine {
  class_id: number;
  section: string | null;
  subject_id: number | null;
}
interface Assessment {
  id: number;
  title: string;
  date: string;
  class_id: number;
  grade: number;
  academic_year: string;
  subject_id: number;
  subject: string;
  type_id: number;
  type: string;
  max_marks: number;
  sections: string[] | null;
  status: 'draft' | 'published';
  source: 'school' | 'erp';
  topics: { topic_id: number; name: string; marks: number }[];
  students: number;
  editable: boolean;
  for_student?: string | null;
}

const PAGE_SIZE = 10;
const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';

function ErrorNote({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {(error as Error).message}
    </p>
  ) : null;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

// ------------------------------------------------------------------ form
function AssessmentForm({ classes, mine, isAdmin, editing, onDone }: { classes: ClassRow[]; mine: Mine[]; isAdmin: boolean; editing: Assessment | null; onDone: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [classId, setClassId] = useState<number>(editing?.class_id ?? classes[0]?.class_id);
  const [subjectId, setSubjectId] = useState<number | null>(editing?.subject_id ?? null);
  const [marks, setMarks] = useState<Record<number, string>>(Object.fromEntries((editing?.topics ?? []).map((t) => [t.topic_id, String(t.marks)])));
  const [max, setMax] = useState(String(editing?.max_marks ?? 20));
  const [sections, setSections] = useState<string[]>(editing?.sections ?? []);

  const tree = useQuery<Subject[]>({ queryKey: ['assess', 'tree', classId], queryFn: () => api('GET', `/curriculum/classes/${classId}`), enabled: !!classId });
  const secs = useQuery<{ id: number; name: string }[]>({ queryKey: ['assess', 'sections', classId], queryFn: () => api('GET', `/academics/classes/${classId}/sections`), enabled: !!classId });
  const types = useQuery<AType[]>({ queryKey: ['assess', 'types'], queryFn: () => api('GET', '/assessment-types') });

  // A teacher is offered only what they teach; the server enforces it too.
  const myHere = mine.filter((m) => m.class_id === classId);
  const subjects = (tree.data ?? []).filter((s) => isAdmin || myHere.some((m) => m.subject_id === null || m.subject_id === s.id));
  const subject = subjects.find((s) => s.id === (subjectId ?? subjects[0]?.id));
  const allowedSections = (secs.data ?? []).filter((s) => {
    if (isAdmin) return true;
    const rows = myHere.filter((m) => m.subject_id === null || m.subject_id === subject?.id);
    return rows.some((m) => m.section === null || m.section === s.name);
  });
  const wholeClassAllowed = isAdmin || myHere.some((m) => (m.subject_id === null || m.subject_id === subject?.id) && m.section === null);

  const topics = (subject?.domains ?? []).flatMap((d) => d.topics.filter((t) => t.is_active).map((t) => ({ ...t, domain: d.name })));
  const tagged = round(Object.values(marks).reduce((sum, v) => sum + (Number(v) || 0), 0));
  const maxN = Number(max) || 0;
  const balanced = maxN > 0 && Math.abs(tagged - maxN) < 1e-6;

  const save = useMutation({
    mutationFn: (f: FormData) => {
      const payload = {
        title: String(f.get('title')),
        date: String(f.get('date')),
        type_id: Number(f.get('type_id')),
        max_marks: maxN,
        sections: sections,
        topics: Object.entries(marks).filter(([, v]) => Number(v) > 0).map(([id, v]) => ({ topic_id: Number(id), marks: Number(v) })),
      };
      return editing
        ? api('PATCH', `/marks/assessments/${editing.id}`, payload)
        : api('POST', '/marks/assessments', { ...payload, class_id: classId, subject_id: subject?.id });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['assessments'] });
      onDone();
      // a new test goes straight to its marks sheet, so "add a test" and "enter its marks" is one flow
      const id = (res as { id?: number } | undefined)?.id;
      if (!editing && id) router.push(`${isAdmin ? '/admin' : '/teacher'}/assessments/${id}`);
    },
  });

  const toggleSection = (name: string) => setSections(sections.includes(name) ? sections.filter((x) => x !== name) : [...sections, name]);
  const usable = (types.data ?? []).filter((t) => !t.is_final && t.name !== 'Reassessment');

  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">{editing ? `Edit “${editing.title}”` : 'New assessment'}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
        className="mt-3 space-y-4"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">
            Class
            <select aria-label="Class" disabled={!!editing} value={classId} onChange={(e) => { setClassId(Number(e.target.value)); setSubjectId(null); setMarks({}); setSections([]); }} className={`${input} mt-1 block disabled:opacity-60`}>
              {classes.map((c) => <option key={c.class_id} value={c.class_id}>{classLabel(c, classes)}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Subject
            <select aria-label="Subject" disabled={!!editing} value={subject?.id ?? ''} onChange={(e) => { setSubjectId(Number(e.target.value)); setMarks({}); }} className={`${input} mt-1 block disabled:opacity-60`}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Type
            <select name="type_id" aria-label="Type" defaultValue={editing?.type_id} className={`${input} mt-1 block`}>
              {usable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">
            Title
            <input name="title" required maxLength={200} defaultValue={editing?.title} className={`${input} mt-1 block w-56`} />
          </label>
          <label className="text-sm font-medium">
            Date
            <input name="date" type="date" required defaultValue={editing?.date ?? new Date().toISOString().slice(0, 10)} className={`${input} mt-1 block`} />
          </label>
          <label className="text-sm font-medium">
            Maximum marks
            <input aria-label="Maximum marks" type="number" min={1} step="any" value={max} onChange={(e) => setMax(e.target.value)} className={`${input} mt-1 block w-24`} />
          </label>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Sections</legend>
          <div className="mt-1 flex flex-wrap gap-3 text-sm">
            {wholeClassAllowed && <span className="text-neutral-500">{sections.length === 0 ? 'All sections (leave none ticked)' : 'Only the ticked sections'}</span>}
            {allowedSections.map((s) => (
              <label key={s.id} className="flex items-center gap-1">
                <input type="checkbox" checked={sections.includes(s.name)} onChange={() => toggleSection(s.name)} /> {s.name}
              </label>
            ))}
            {!wholeClassAllowed && sections.length === 0 && allowedSections.length > 0 && <span className="text-amber-700">Tick the section(s) this assessment is for.</span>}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Topics and their marks</legend>
          {topics.length === 0 ? <p className="mt-1 text-sm text-neutral-500">This subject has no active topics yet.</p> : (
            <ul className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {topics.map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate" title={t.domain}>{t.name}</span>
                  <input aria-label={`Marks for ${t.name}`} type="number" min={0} step="any" value={marks[t.id] ?? ''} onChange={(e) => setMarks({ ...marks, [t.id]: e.target.value })} className={`${input} w-20 text-right`} />
                </li>
              ))}
            </ul>
          )}
          <p aria-label="Tagged total" className={`mt-2 text-sm font-semibold ${balanced ? 'text-green-700' : 'text-amber-700'}`}>
            Tagged {tagged} of {maxN} marks{balanced ? ' ✓' : ' — the topic marks must add up to the maximum'}
          </p>
        </fieldset>

        <div className="flex items-center gap-3">
          <button className={primary} disabled={!balanced || save.isPending || !subject}>{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create draft'}</button>
          {editing && <button type="button" className={small} onClick={onDone}>Cancel</button>}
        </div>
        <ErrorNote error={save.error} />
      </form>
    </section>
  );
}

// ------------------------------------------------------------------ list
export default function AssessmentsManager({ isAdmin, startCreating = false }: { isAdmin: boolean; startCreating?: boolean }) {
  const qc = useQueryClient();
  const [classId, setClassId] = useState('');
  const [status, setStatus] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Assessment | null>(null);
  const [creating, setCreating] = useState(startCreating);

  const classes = useQuery<ClassRow[]>({ queryKey: ['assessments', 'classes'], queryFn: () => api('GET', '/classes') });
  const mineQ = useQuery<Mine[]>({ queryKey: ['assessments', 'mine'], queryFn: () => api('GET', '/people/my-assignments'), enabled: !isAdmin });
  const list = useQuery<{ items: Assessment[]; total: number }>({
    queryKey: ['assessments', 'list', classId, status, term, page],
    queryFn: () => api('GET', `/marks/assessments?page=${page}&page_size=${PAGE_SIZE}${classId ? `&class_id=${classId}` : ''}${status ? `&status=${status}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}`),
    placeholderData: (p) => p,
  });
  const remove = useMutation({ mutationFn: (id: number) => api('DELETE', `/marks/assessments/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['assessments'] }) });
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));
  const reset = () => setPage(1);
  const mine = useMemo(() => mineQ.data ?? [], [mineQ.data]);

  if (classes.isLoading || (!isAdmin && mineQ.isLoading)) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (classes.isError) return <ErrorNote error={classes.error} />;
  if ((classes.data ?? []).length === 0) {
    return <section className={card}><p className="text-sm text-neutral-600">{isAdmin ? 'No classes yet. Add a class first.' : 'You have no classes assigned yet. Ask your school administrator to assign you.'}</p></section>;
  }
  // After creating a draft the list switches to Drafts: it sorts by date, so a new one could otherwise be on a later page.
  const showForm = creating || editing;
  return (
    <div className="space-y-5">
      {showForm ? (
        <AssessmentForm key={editing?.id ?? 'new'} classes={classes.data ?? []} mine={mine} isAdmin={isAdmin} editing={editing} onDone={() => { if (creating) { setStatus('draft'); setClassId(''); setTerm(''); setPage(1); } setEditing(null); setCreating(false); }} />
      ) : (
        <button className={primary} onClick={() => setCreating(true)}>New assessment</button>
      )}
      <section className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold">Assessments{list.data ? ` (${list.data.total})` : ''}</h2>
          <select aria-label="Filter by class" className={input} value={classId} onChange={(e) => { setClassId(e.target.value); reset(); }}>
            <option value="">All classes</option>
            {(classes.data ?? []).map((c) => <option key={c.class_id} value={c.class_id}>{classLabel(c, classes.data ?? [])}</option>)}
          </select>
          <select aria-label="Filter by status" className={input} value={status} onChange={(e) => { setStatus(e.target.value); reset(); }}>
            <option value="">Any status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </select>
          <input aria-label="Search assessments" placeholder="Search by title" value={term} onChange={(e) => { setTerm(e.target.value); reset(); }} className={`${input} ml-auto w-56`} />
        </div>
        {list.isError ? <ErrorNote error={list.error} /> : list.isLoading ? <p className="mt-4 text-sm text-neutral-500">Loading…</p> : list.data?.items.length === 0 ? (
          <p className="mt-4 text-sm text-neutral-500">{term || classId || status ? 'No assessment matches.' : 'No assessments yet. Create the first one above.'}</p>
        ) : (
          <table className="mt-4 w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500">
              <tr><th className="py-2 pr-3">Title</th><th className="pr-3">Class</th><th className="pr-3">Subject</th><th className="pr-3">Type</th><th className="pr-3">Date</th><th className="pr-3">Marks</th><th className="pr-3">Students</th><th className="pr-3">Status</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {list.data?.items.map((a) => (
                <tr key={a.id} className="border-t border-neutral-100 align-top">
                  <td className="py-2 pr-3 font-medium">
                    {a.title}
                    {a.for_student && <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-xs font-semibold text-blue-800">for {a.for_student}</span>}
                  </td>
                  <td className="pr-3">Class {a.grade}{a.sections ? ` · ${a.sections.join(', ')}` : ''}</td>
                  <td className="pr-3">{a.subject}</td>
                  <td className="pr-3">{a.type}</td>
                  <td className="pr-3">{a.date}</td>
                  <td className="pr-3" title={a.topics.map((t) => `${t.name}: ${t.marks}`).join('\n')}>{a.max_marks}</td>
                  <td className="pr-3">{a.students}</td>
                  <td className="pr-3">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${a.status === 'draft' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>{a.status}</span>
                    {a.source === 'erp' && <span className="ml-1 text-xs text-neutral-500">from ERP</span>}
                  </td>
                  <td className="flex justify-end gap-2 py-2">
                    <Link className={small} href={`${isAdmin ? '/admin' : '/teacher'}/assessments/${a.id}`} aria-label={`${a.editable ? 'Enter marks for' : 'View marks of'} ${a.title}`}>
                      {a.editable ? 'Enter marks' : 'View marks'}
                    </Link>
                    {a.editable && <button className={small} aria-label={`Edit ${a.title}`} onClick={() => { setEditing(a); setCreating(false); }}>Edit</button>}
                    {a.editable && <button className={small} aria-label={`Delete ${a.title}`} onClick={() => window.confirm(`Delete the draft “${a.title}”?`) && remove.mutate(a.id)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {pages > 1 && (
          <div className="mt-4 flex items-center gap-3 text-sm">
            <button className={small} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button className={small} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
        <ErrorNote error={remove.error} />
      </section>
    </div>
  );
}
