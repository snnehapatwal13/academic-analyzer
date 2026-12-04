'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import PromoteStudents from '@/components/admin/PromoteStudents';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface ClassRow {
  id: number;
  grade: number;
  academic_year: string;
}
interface StudentRow {
  enrolment_id: number;
  student_id: number;
  name: string;
  admission_no: string | null;
  roll_no?: string | null;
  class_id: number;
  grade: number;
  academic_year: string;
  section: string | null;
  status: string;
}
interface StudentList {
  items: StudentRow[];
  total: number;
}
interface ImportRow {
  line: number;
  admission_no: string;
  name: string;
  grade: string;
  section: string;
  academic_year: string;
  status: 'new' | 'update' | 'error';
  errors: string[];
}
interface ImportReport {
  committed: boolean;
  counts: { new: number; update: number; error: number };
  total: number;
  rows: ImportRow[];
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

function useChange<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['people'] }) });
}

const readFile = (f: File): Promise<string> =>
  typeof f.text === 'function'
    ? f.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsText(f);
      });

function useSections(classId: number | null) {
  return useQuery<{ id: number; name: string }[]>({
    queryKey: ['people', 'sections', classId],
    queryFn: () => api('GET', `/academics/classes/${classId}/sections`),
    enabled: classId !== null,
  });
}

// ------------------------------------------------------------- add student
function AddStudent({ classes }: { classes: ClassRow[] }) {
  const [classId, setClassId] = useState<number | null>(classes[0]?.id ?? null);
  const sections = useSections(classId);
  const add = useChange((v: { class_id: number; admission_no: string; name: string; section: string | null }) => api('POST', '/people/students', v));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    add.mutate(
      { class_id: Number(f.get('class_id')), admission_no: String(f.get('admission_no')), name: String(f.get('name')), section: String(f.get('section') || '') || null },
      { onSuccess: () => form.reset() },
    );
  }
  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">Add a student</h2>
      <form onSubmit={onSubmit} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          Class
          <select name="class_id" aria-label="Class for new student" value={classId ?? ''} onChange={(e) => setClassId(Number(e.target.value))} className={`${input} mt-1 block`}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c, classes)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Section
          <select name="section" aria-label="Section for new student" className={`${input} mt-1 block`} defaultValue="">
            <option value="">None</option>
            {sections.data?.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Admission no.
          <input name="admission_no" required maxLength={50} className={`${input} mt-1 block w-32`} />
        </label>
        <label className="text-sm font-medium">
          Name
          <input name="name" required maxLength={200} className={`${input} mt-1 block w-56`} />
        </label>
        <button className={primary} disabled={add.isPending}>
          Add student
        </button>
      </form>
      {add.isSuccess && <p role="status" className="mt-3 text-sm text-green-700">Student added.</p>}
      <ErrorNote error={add.error} />
    </section>
  );
}

// ------------------------------------------------------------- import wizard
function ImportWizard() {
  const qc = useQueryClient();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const preview = useMutation({ mutationFn: (text: string) => api<ImportReport>('POST', '/people/students/import/preview', { csv: text }) });
  const commit = useMutation({
    mutationFn: (text: string) => api<ImportReport>('POST', '/people/students/import/commit', { csv: text }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['people'] }),
  });
  const report = commit.data ?? preview.data;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    commit.reset();
    const text = await readFile(file);
    setCsv(text);
    setFileName(file.name);
    preview.mutate(text);
  }
  function restart() {
    setCsv(null);
    setFileName('');
    preview.reset();
    commit.reset();
  }

  const rows = (report?.rows ?? []).filter((r) => !onlyErrors || r.status === 'error');
  const badge = (s: string) => (s === 'error' ? 'bg-red-100 text-red-800' : s === 'update' ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800');
  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">Import students from a CSV file</h2>
      <p className="mt-1 text-sm text-neutral-600">
        Columns: admission_no, name, class, section (optional), academic_year (optional, defaults to the current year).{' '}
        <a href="/api/people/students/import/template" download className="underline">Download a template</a>. Students whose admission number already exists are updated, not duplicated.
      </p>
      {!report && (
        <label className="mt-3 inline-block text-sm font-medium">
          Choose a CSV file
          <input type="file" accept=".csv,text/csv" onChange={onFile} className="mt-1 block text-sm text-neutral-600 file:mr-3 file:rounded file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1 file:text-xs file:font-medium file:text-[#222222] hover:file:bg-neutral-50" />
        </label>
      )}
      {preview.isPending && <p className="mt-3 text-sm text-neutral-500">Checking the file…</p>}
      <ErrorNote error={preview.error ?? commit.error} />
      {report && (
        <div className="mt-4">
          <p className="text-sm" role="status">
            <strong>{fileName}</strong>: {report.counts.new} new, {report.counts.update} to update,{' '}
            <span className={report.counts.error ? 'font-semibold text-red-700' : ''}>{report.counts.error} with errors</span>
            {report.committed ? ' — saved. Rows with errors were skipped.' : '.'}
          </p>
          {report.counts.error > 0 && (
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Show only rows with errors
            </label>
          )}
          <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-neutral-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr><th className="px-3 py-2">Line</th><th>Admission no.</th><th>Name</th><th>Class</th><th>Section</th><th>Result</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-t border-neutral-100 align-top">
                    <td className="px-3 py-1.5">{r.line}</td>
                    <td>{r.admission_no}</td>
                    <td>{r.name}</td>
                    <td>{r.grade}</td>
                    <td>{r.section}</td>
                    <td>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${badge(r.status)}`}>{r.status}</span>
                      {r.errors.map((e) => <span key={e} className="ml-2 text-red-700">{e}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center gap-3">
            {!report.committed && (
              <button className={primary} disabled={commit.isPending || report.counts.new + report.counts.update === 0} onClick={() => csv && commit.mutate(csv)}>
                {commit.isPending ? 'Importing…' : `Import ${report.counts.new + report.counts.update} student${report.counts.new + report.counts.update === 1 ? '' : 's'}`}
              </button>
            )}
            <button className={small} onClick={restart}>{report.committed ? 'Import another file' : 'Choose another file'}</button>
          </div>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------- access panel
interface Access {
  student: { student_id: number; name: string; admission_no: string | null };
  student_login: { status: 'none' | 'invited' | 'active' | 'disabled'; name: string | null; email: string | null };
  student_invitation_id: number | null;
  guardians: { guardian_id: number; name: string; email: string; relationship: string | null }[];
  pending_parents: { invitation_id: number; name: string; email: string; relationship: string | null; expires_at: string }[];
}
const RELATIONS = ['mother', 'father', 'guardian', 'other'];

function AccessPanel({ studentId }: { studentId: number }) {
  const qc = useQueryClient();
  const q = useQuery<Access>({ queryKey: ['people', 'access', studentId], queryFn: () => api('GET', `/people/students/${studentId}/access`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['people', 'access', studentId] });
  const inviteStudent = useMutation({ mutationFn: (v: { email: string; name: string }) => api('POST', `/people/students/${studentId}/login`, v), onSuccess: refresh });
  const addParent = useMutation({
    mutationFn: (v: { email: string; name: string; relationship: string }) => api<{ linked: boolean }>('POST', `/people/students/${studentId}/guardians`, v),
    onSuccess: refresh,
  });
  const unlink = useMutation({ mutationFn: (id: number) => api('DELETE', `/people/guardians/${id}`), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: (id: number) => api('DELETE', `/people/invitations/${id}`), onSuccess: refresh });
  const err = inviteStudent.error ?? addParent.error ?? unlink.error ?? cancel.error;

  if (q.isError) return <ErrorNote error={q.error} />;
  if (!q.data) return <p className="text-sm text-neutral-500">Loading…</p>;
  const { student_login: login, guardians, pending_parents: waiting } = q.data;

  function onStudent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    inviteStudent.mutate({ email: String(f.get('email')), name: '' }, { onSuccess: () => form.reset() });
  }
  function onParent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    addParent.mutate({ email: String(f.get('email')), name: String(f.get('name')), relationship: String(f.get('relationship')) }, { onSuccess: () => form.reset() });
  }
  return (
    <div className="grid gap-5 bg-neutral-50 px-4 py-4 text-sm sm:grid-cols-2">
      <div>
        <p className="text-xs font-semibold uppercase text-neutral-500">Student login</p>
        {login.status === 'none' ? (
          <form onSubmit={onStudent} className="mt-2 flex gap-2">
            <input name="email" type="email" required placeholder="student@email" aria-label={`Student login email for ${q.data.student.name}`} className={`${input} w-56`} />
            <button className={small}>Invite</button>
          </form>
        ) : (
          <p className="mt-2">
            {login.status === 'active' ? <span className="font-semibold text-green-700">Has a login</span> : login.status === 'invited' ? <span className="font-semibold text-amber-700">Invitation waiting</span> : 'Login disabled'}
            {login.email && <span className="text-neutral-600"> · {login.email}</span>}
            {login.status === 'invited' && q.data.student_invitation_id && (
              <button className={`${small} ml-2`} aria-label="Cancel student invitation" onClick={() => cancel.mutate(q.data.student_invitation_id as number)}>Cancel</button>
            )}
          </p>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold uppercase text-neutral-500">Parents</p>
        {guardians.length === 0 && waiting.length === 0 && <p className="mt-2 text-neutral-500">No parent linked yet.</p>}
        <ul className="mt-2 space-y-1">
          {guardians.map((g) => (
            <li key={g.guardian_id}>
              {g.name} <span className="text-neutral-500">· {g.relationship ?? 'guardian'} · {g.email}</span>
              <button className={`${small} ml-2`} aria-label={`Unlink ${g.name}`} onClick={() => window.confirm(`Unlink ${g.name} from ${q.data.student.name}? Their account stays.`) && unlink.mutate(g.guardian_id)}>Unlink</button>
            </li>
          ))}
          {waiting.map((p) => (
            <li key={p.invitation_id} className="text-amber-800">
              {p.name} <span className="text-neutral-500">· {p.relationship ?? 'guardian'} · {p.email}</span> · invitation waiting
              <button className={`${small} ml-2`} aria-label={`Cancel invitation for ${p.name}`} onClick={() => cancel.mutate(p.invitation_id)}>Cancel</button>
            </li>
          ))}
        </ul>
        <form onSubmit={onParent} className="mt-3 flex flex-wrap gap-2">
          <input name="name" placeholder="Parent's name" aria-label={`Parent name for ${q.data.student.name}`} className={`${input} w-40`} />
          <input name="email" type="email" required placeholder="parent@email" aria-label={`Parent email for ${q.data.student.name}`} className={`${input} w-48`} />
          <select name="relationship" aria-label="Relationship" className={input} defaultValue="mother">
            {RELATIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <button className={small}>Add parent</button>
        </form>
        {addParent.isSuccess && <p role="status" className="mt-2 text-green-700">{addParent.data?.linked ? 'Linked. This parent already has an account, so no email was needed.' : 'Invitation sent.'}</p>}
      </div>
      <div className="sm:col-span-2"><ErrorNote error={err} /></div>
    </div>
  );
}

// ------------------------------------------------------------------- list
function StudentsTable({ classes }: { classes: ClassRow[] }) {
  const [classId, setClassId] = useState<number | null>(null);
  const [section, setSection] = useState('');
  const [status, setStatus] = useState('active');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<number | null>(null);
  const [accessFor, setAccessFor] = useState<number | null>(null);
  const sections = useSections(classId);
  const list = useQuery<StudentList>({
    queryKey: ['people', 'students', classId, section, status, term, page],
    queryFn: () =>
      api('GET', `/people/students?page=${page}&page_size=${PAGE_SIZE}&status=${status}${classId ? `&class_id=${classId}` : ''}${section ? `&section=${encodeURIComponent(section)}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}`),
    placeholderData: (p) => p,
  });
  const saveStudent = useChange((v: { id: number; name: string; admission_no: string }) => api('PATCH', `/people/students/${v.id}`, { name: v.name, admission_no: v.admission_no }));
  const saveEnrolment = useChange((v: { id: number; section: string | null }) => api('PATCH', `/people/enrolments/${v.id}`, v.section ? { section: v.section } : { clear_section: true }));
  const setStatusFor = useChange((v: { id: number; status: string }) => api('PATCH', `/people/enrolments/${v.id}`, { status: v.status }));
  const remove = useChange((id: number) => api('DELETE', `/people/students/${id}`));
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));
  const reset = () => setPage(1);
  const err = saveStudent.error ?? saveEnrolment.error ?? setStatusFor.error ?? remove.error;

  async function save(e: React.FormEvent<HTMLFormElement>, row: StudentRow) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name'));
    const adm = String(f.get('admission_no'));
    const sec = String(f.get('section') || '') || null;
    try {
      if (name !== row.name || adm !== (row.admission_no ?? '')) await saveStudent.mutateAsync({ id: row.student_id, name, admission_no: adm });
      if (sec !== row.section) await saveEnrolment.mutateAsync({ id: row.enrolment_id, section: sec });
      setEditing(null);
    } catch {
      /* the error note shows the message */
    }
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Students{list.data ? ` (${list.data.total})` : ''}</h2>
        <select aria-label="Filter by class" className={input} value={classId ?? ''} onChange={(e) => { setClassId(e.target.value ? Number(e.target.value) : null); setSection(''); reset(); }}>
          <option value="">All classes</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c, classes)}</option>)}
        </select>
        {classId && (
          <select aria-label="Filter by section" className={input} value={section} onChange={(e) => { setSection(e.target.value); reset(); }}>
            <option value="">All sections</option>
            {sections.data?.map((s) => <option key={s.id} value={s.name}>Section {s.name}</option>)}
          </select>
        )}
        <select aria-label="Filter by status" className={input} value={status} onChange={(e) => { setStatus(e.target.value); reset(); }}>
          <option value="active">Active</option>
          <option value="withdrawn">Withdrawn</option>
          <option value="all">All</option>
        </select>
        <input aria-label="Search students" placeholder="Search name or admission no." value={term} onChange={(e) => { setTerm(e.target.value); reset(); }} className={`${input} ml-auto w-64`} />
      </div>
      {list.isError ? <ErrorNote error={list.error} /> : list.isLoading ? (
        <p className="mt-4 text-sm text-neutral-500">Loading…</p>
      ) : list.data?.items.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{term || classId || status !== 'active' ? 'No student matches.' : 'No students yet. Add one above or import a CSV file.'}</p>
      ) : (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500">
            <tr><th className="py-2 pr-3">Admission no.</th><th className="pr-3">Student</th><th className="pr-3">Class</th><th className="pr-3">Section</th><th className="pr-3">Roll no.</th><th className="pr-3">Status</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {list.data?.items.flatMap((r) =>
              editing === r.enrolment_id ? [(
                <tr key={r.enrolment_id} className="border-t border-neutral-100 bg-neutral-50">
                  <td colSpan={7} className="py-2">
                    <form onSubmit={(e) => save(e, r)} className="flex flex-wrap items-center gap-2">
                      <input name="admission_no" aria-label="Admission number" defaultValue={r.admission_no ?? ''} required className={`${input} w-28`} />
                      <input name="name" aria-label="Name" defaultValue={r.name} required className={`${input} w-56`} />
                      <input name="section" aria-label="Section" defaultValue={r.section ?? ''} placeholder="Section" className={`${input} w-24`} />
                      <button className={small}>Save</button>
                      <button type="button" className={small} onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  </td>
                </tr>
              )] : [(
                <tr key={r.enrolment_id} className={`border-t border-neutral-100 ${r.status === 'withdrawn' ? 'text-neutral-500' : ''}`}>
                  <td className="py-2 pr-3">{r.admission_no ?? '—'}</td>
                  <td className="pr-3">
                    <span className="flex items-center gap-2.5 font-medium">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--theme-primary)]/30 bg-[var(--tc-tint)] text-xs font-semibold text-[var(--theme-primary)]" aria-hidden="true">{r.name.trim().charAt(0).toUpperCase()}</span>
                      {r.name}
                    </span>
                  </td>
                  <td className="pr-3">{classLabel(r)}</td>
                  <td className="pr-3">{r.section ?? '—'}</td>
                  <td className="pr-3">{r.roll_no ?? '—'}</td>
                  <td className="pr-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${r.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-neutral-100 text-neutral-600'}`}>{r.status}</span></td>
                  <td className="flex justify-end gap-2 py-2">
                    <button className={small} aria-label={`Access for ${r.name}`} onClick={() => setAccessFor(accessFor === r.student_id ? null : r.student_id)}>Access</button>
                    <button className={small} aria-label={`Edit ${r.name}`} onClick={() => setEditing(r.enrolment_id)}>Edit</button>
                    {r.status === 'active' ? (
                      <button className={small} aria-label={`Withdraw ${r.name}`} onClick={() => window.confirm(`Withdraw ${r.name}? Their history is kept.`) && setStatusFor.mutate({ id: r.enrolment_id, status: 'withdrawn' })}>Withdraw</button>
                    ) : (
                      <button className={small} aria-label={`Restore ${r.name}`} onClick={() => setStatusFor.mutate({ id: r.enrolment_id, status: 'active' })}>Restore</button>
                    )}
                    <button className={small} aria-label={`Delete ${r.name}`} onClick={() => window.confirm(`Delete ${r.name}? This cannot be undone.`) && remove.mutate(r.student_id)}>Delete</button>
                  </td>
                </tr>
              ), accessFor === r.student_id ? (
                <tr key={`${r.enrolment_id}-access`}>
                  <td colSpan={6}><AccessPanel studentId={r.student_id} /></td>
                </tr>
              ) : null],
            )}
          </tbody>
        </table>
      )}
      {list.data && list.data.total > 0 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          <span className="text-neutral-600">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, list.data.total)} of {list.data.total}</span>
          <button className={small} aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Previous</button>
          <button className={small} aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
        </div>
      )}
      <ErrorNote error={err} />
    </section>
  );
}

export default function StudentsPage() {
  const [adding, setAdding] = useState<null | 'one' | 'file' | 'move'>(null);
  const classes = useQuery<{ items: ClassRow[] }>({ queryKey: ['academics', 'classes', 'current'], queryFn: () => api('GET', '/academics/classes?page_size=100&year=current') });
  const list = classes.data?.items ?? [];
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Students</h1>
              <p className="text-xs text-neutral-500">Add, import, edit or withdraw students, and give a student or parent their login.</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => setAdding(adding === 'move' ? null : 'move')} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-[#222222] hover:bg-neutral-50">Next year</button>
              <button type="button" onClick={() => setAdding(adding === 'file' ? null : 'file')} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-[#222222] hover:bg-neutral-50">Import file</button>
              <button type="button" onClick={() => setAdding(adding === 'one' ? null : 'one')} className="rounded-lg bg-[var(--theme-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">+ Add student</button>
            </div>
          </div>
          <nav aria-label="Student sections" className="flex gap-1 border-b border-neutral-200">
            <span className="-mb-px border-b-2 border-[var(--theme-primary)] px-3 py-2 text-sm font-semibold text-[var(--theme-primary)]">Students</span>
            <Link href="/admin/invitations" className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-neutral-600 hover:text-[var(--theme-primary)]">Invitations</Link>
            <Link href="/admin/requests" className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-neutral-600 hover:text-[var(--theme-primary)]">Requests</Link>
          </nav>
          {classes.isError ? <ErrorNote error={classes.error} /> : classes.isLoading ? <p className="text-sm text-neutral-500">Loading…</p> : list.length === 0 ? (
            <div className={card}><p className="text-sm">No classes yet. <Link href="/admin/setup/classes" className="underline">Add a class first</Link>, then come back to add students.</p></div>
          ) : (
            <>
              {adding === 'one' && <AddStudent classes={list} />}
              {adding === 'file' && <ImportWizard />}
              {adding === 'move' && <PromoteStudents />}
              <StudentsTable classes={list} />
            </>
          )}
        </div>
      )}
    </RoleShell>
  );
}
