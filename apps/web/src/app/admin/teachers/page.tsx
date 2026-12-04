'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import BulkTeachers from '@/components/admin/BulkTeachers';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface Teacher {
  user_id: number;
  name: string;
  email: string;
  status: string;
  assignments: number;
  last_login: string | null;
}
interface Pending {
  email: string;
  name: string;
  expires_at: string;
}
interface ClassRow {
  id: number;
  grade: number;
  academic_year: string;
}
interface Assignment {
  id: number;
  user_id: number;
  teacher: string;
  grade: number;
  academic_year: string;
  section: string | null;
  subject: string | null;
  is_class_teacher: boolean;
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
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['teachers'] }) });
}

// ------------------------------------------------------------ teachers
const avatar = (name: string) => (
  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--theme-primary)]/30 bg-[var(--tc-tint)] text-xs font-semibold text-[var(--theme-primary)]" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
);

function TeachersPanel({ teachers, pending }: { teachers: Teacher[]; pending: Pending[] }) {
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const q = term.trim().toLowerCase();
  const shown = teachers.filter((t) => !q || t.name.toLowerCase().includes(q) || t.email.toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const rows = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Teachers ({teachers.length})</h2>
        <input aria-label="Search teachers" placeholder="Search name or email" value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} className={`${input} ml-auto w-64`} />
      </div>
      {teachers.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No teachers yet. Use Add teacher at the top right; they get an email to set a password.</p>
      ) : shown.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No teacher matches.</p>
      ) : (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500">
            <tr><th className="py-2 pr-3">Name</th><th className="pr-3">Email</th><th className="pr-3">Assigned classes</th><th className="pr-3">Status</th><th>Last sign-in</th></tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.user_id} className="border-t border-neutral-100">
                <td className="py-2 pr-3 font-medium"><span className="flex items-center gap-2.5">{avatar(t.name)}{t.name}</span></td>
                <td className="pr-3">{t.email}</td>
                <td className="pr-3">{t.assignments === 0 ? <span className="text-amber-700">None yet</span> : t.assignments}</td>
                <td className="pr-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${t.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-neutral-100 text-neutral-600'}`}>{t.status}</span></td>
                <td>{t.last_login ? new Date(t.last_login).toLocaleDateString() : 'Never'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {shown.length > 0 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          <span className="text-neutral-600">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, shown.length)} of {shown.length}</span>
          <button className={small} aria-label="Previous teachers page" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Previous</button>
          <button className={small} aria-label="Next teachers page" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
        </div>
      )}
      {pending.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase text-neutral-500">Invitations waiting</p>
          <ul className="mt-1 text-sm text-neutral-700">
            {pending.map((p) => (
              <li key={p.email}>{p.name} · {p.email} · link expires {new Date(p.expires_at).toLocaleDateString()}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function AddTeacher({ onDone }: { onDone: () => void }) {
  const invite = useChange((v: { name: string; email: string }) => api('POST', '/auth/invite', { ...v, role: 'teacher', student_id: null }));
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    invite.mutate({ name: String(f.get('name')), email: String(f.get('email')) }, { onSuccess: () => form.reset() });
  }
  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">Add a teacher</h2>
      <p className="mt-0.5 text-xs text-neutral-500">They get an email with a link to set a password.</p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          Teacher&apos;s name
          <input name="name" required maxLength={200} className={`${input} mt-1 block w-52`} />
        </label>
        <label className="text-sm font-medium">
          Email
          <input name="email" type="email" required className={`${input} mt-1 block w-64`} />
        </label>
        <button className={primary} disabled={invite.isPending}>Invite teacher</button>
      </form>
      {invite.isSuccess && <p role="status" className="mt-3 text-sm text-green-700">Invitation sent. The link works once and expires in 7 days.</p>}
      <ErrorNote error={invite.error} />
      <button type="button" className="mt-3 text-xs underline" onClick={onDone}>Close</button>
    </section>
  );
}

// --------------------------------------------------------- assignments
function AddAssignment({ teachers, classes }: { teachers: Teacher[]; classes: ClassRow[] }) {
  const [classId, setClassId] = useState<number | null>(classes[0]?.id ?? null);
  const [classTeacher, setClassTeacher] = useState(false);
  const sections = useQuery<{ id: number; name: string }[]>({
    queryKey: ['teachers', 'sections', classId],
    queryFn: () => api('GET', `/academics/classes/${classId}/sections`),
    enabled: classId !== null,
  });
  const subjects = useQuery<{ id: number; name: string }[]>({
    queryKey: ['teachers', 'subjects', classId],
    queryFn: () => api('GET', `/curriculum/classes/${classId}`),
    enabled: classId !== null,
  });
  const add = useChange((v: { user_id: number; class_id: number; section_id: number | null; subject_id: number | null; is_class_teacher: boolean }) => api('POST', '/people/assignments', v));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    add.mutate({ user_id: Number(f.get('user_id')), class_id: Number(f.get('class_id')), section_id: num('section_id'), subject_id: classTeacher ? null : num('subject_id'), is_class_teacher: classTeacher });
  }

  if (teachers.length === 0) return <section className={card}><p className="text-sm text-neutral-600">Invite a teacher first, then you can assign them to classes.</p></section>;
  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">Assign a teacher</h2>
      <p className="mt-1 text-sm text-neutral-600">Choose the class, then the role. A subject teacher teaches one subject (or all of them); a class teacher looks after the whole class or section and has no subject. Leave section empty to cover every section.</p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          Teacher
          <select name="user_id" aria-label="Teacher" className={`${input} mt-1 block`}>
            {teachers.map((t) => <option key={t.user_id} value={t.user_id}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Class
          <select name="class_id" aria-label="Class" value={classId ?? ''} onChange={(e) => setClassId(Number(e.target.value))} className={`${input} mt-1 block`}>
            {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c, classes)}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Section
          <select name="section_id" aria-label="Section" className={`${input} mt-1 block`} defaultValue="">
            <option value="">All sections</option>
            {sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Subject
          <select name="subject_id" aria-label="Subject" disabled={classTeacher} className={`${input} mt-1 block disabled:opacity-40`} defaultValue="">
            <option value="">All subjects</option>
            {subjects.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Role
          <select aria-label="Role" value={classTeacher ? 'class' : 'subject'} onChange={(e) => setClassTeacher(e.target.value === 'class')} className={`${input} mt-1 block`}>
            <option value="subject">Subject teacher</option>
            <option value="class">Class teacher</option>
          </select>
        </label>
        <button className={primary} disabled={add.isPending}>Assign</button>
      </form>
      {add.isSuccess && <p role="status" className="mt-3 text-sm text-green-700">Assigned.</p>}
      <ErrorNote error={add.error} />
    </section>
  );
}

function AssignmentsTable({ teachers, classes }: { teachers: Teacher[]; classes: ClassRow[] }) {
  const [userId, setUserId] = useState('');
  const [classId, setClassId] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery<{ items: Assignment[]; total: number }>({
    queryKey: ['teachers', 'assignments', userId, classId, term, page],
    queryFn: () => api('GET', `/people/assignments?page=${page}&page_size=${PAGE_SIZE}${userId ? `&user_id=${userId}` : ''}${classId ? `&class_id=${classId}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}`),
    placeholderData: (p) => p,
  });
  const remove = useChange((id: number) => api('DELETE', `/people/assignments/${id}`));
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));
  const reset = () => setPage(1);
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Assigned teachers{list.data ? ` (${list.data.total})` : ''}</h2>
        <select aria-label="Filter by teacher" className={input} value={userId} onChange={(e) => { setUserId(e.target.value); reset(); }}>
          <option value="">All teachers</option>
          {teachers.map((t) => <option key={t.user_id} value={t.user_id}>{t.name}</option>)}
        </select>
        <select aria-label="Filter by class" className={input} value={classId} onChange={(e) => { setClassId(e.target.value); reset(); }}>
          <option value="">All classes</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c, classes)}</option>)}
        </select>
        <input aria-label="Search assigned teachers" placeholder="Search teacher or subject" value={term} onChange={(e) => { setTerm(e.target.value); reset(); }} className={`${input} ml-auto w-56`} />
      </div>
      {list.isError ? <ErrorNote error={list.error} /> : list.isLoading ? <p className="mt-4 text-sm text-neutral-500">Loading…</p> : list.data?.items.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{term || userId || classId ? 'No assigned teacher matches.' : 'No teachers assigned yet.'}</p>
      ) : (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500">
            <tr><th className="py-2 pr-3">Teacher</th><th className="pr-3">Class</th><th className="pr-3">Section</th><th className="pr-3">Role</th><th className="pr-3">Subject</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {list.data?.items.map((a) => (
              <tr key={a.id} className="border-t border-neutral-100">
                <td className="py-2 pr-3 font-medium"><span className="flex items-center gap-2.5">{avatar(a.teacher)}{a.teacher}</span></td>
                <td className="pr-3">{classLabel(a)}</td>
                <td className="pr-3">{a.section ?? 'All'}</td>
                <td className="pr-3"><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${a.is_class_teacher ? 'bg-blue-100 text-blue-800' : 'bg-neutral-100 text-neutral-700'}`}>{a.is_class_teacher ? 'Class teacher' : 'Subject teacher'}</span></td>
                <td className="pr-3">{a.is_class_teacher ? '—' : (a.subject ?? 'All')}</td>
                <td className="text-right">
                  <button className={small} aria-label={`Remove ${a.teacher} from Class ${a.grade} ${a.section ?? 'all sections'} ${a.subject ?? (a.is_class_teacher ? 'class teacher' : 'all subjects')}`}
                    onClick={() => window.confirm(`Remove this class from ${a.teacher}?`) && remove.mutate(a.id)}>Remove</button>
                </td>
              </tr>
            ))}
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
      <ErrorNote error={remove.error} />
    </section>
  );
}

export default function TeachersPage() {
  const [adding, setAdding] = useState<null | 'one' | 'many'>(null);
  const teachers = useQuery<{ teachers: Teacher[]; pending: Pending[] }>({ queryKey: ['teachers', 'list'], queryFn: () => api('GET', '/people/teachers') });
  const classes = useQuery<{ items: ClassRow[] }>({ queryKey: ['academics', 'classes', 'current'], queryFn: () => api('GET', '/academics/classes?page_size=100&year=current') });
  const classList = classes.data?.items ?? [];
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Teachers & assigned classes</h1>
              <p className="text-xs text-neutral-500">Add teachers, then choose each one&apos;s class, section, subject and whether they are the class teacher.</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => setAdding(adding === 'many' ? null : 'many')} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-[#222222] hover:bg-neutral-50">Bulk upload</button>
              <button type="button" onClick={() => setAdding(adding === 'one' ? null : 'one')} className="rounded-lg bg-[var(--theme-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">+ Add teacher</button>
            </div>
          </div>
          {teachers.isError ? <ErrorNote error={teachers.error} /> : teachers.isLoading || classes.isLoading ? <p className="text-sm text-neutral-500">Loading…</p> : (
            <>
              {adding === 'one' && <AddTeacher onDone={() => setAdding(null)} />}
              {adding === 'many' && <BulkTeachers />}
              <TeachersPanel teachers={teachers.data?.teachers ?? []} pending={teachers.data?.pending ?? []} />
              {classList.length === 0 ? (
                <div className={card}><p className="text-sm">No classes yet. <Link href="/admin/setup/classes" className="underline">Add a class first</Link>.</p></div>
              ) : (
                <>
                  <AddAssignment teachers={teachers.data?.teachers ?? []} classes={classList} />
                  <AssignmentsTable teachers={teachers.data?.teachers ?? []} classes={classList} />
                </>
              )}
            </>
          )}
        </div>
      )}
    </RoleShell>
  );
}
