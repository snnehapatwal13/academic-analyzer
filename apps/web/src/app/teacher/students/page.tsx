'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface Row { enrolment_id: number; student_id: number; name: string; admission_no: string | null; section: string | null; roll_no: string | null; grade: number }
const card = 'rounded-2xl border border-neutral-200 bg-white p-5';
const input = 'rounded-lg border border-neutral-300 px-2 py-1.5 text-sm';

function AddForm({ classId, sections, onDone }: { classId: number; sections: string[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (f: FormData) => api('POST', '/people/students', {
      class_id: classId, name: String(f.get('name')).trim(), admission_no: String(f.get('admission_no')).trim(),
      roll_no: String(f.get('roll_no')).trim() || null, section: String(f.get('section') ?? '') || null,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['teacher-students'] }); for (const k of ['dashboard', 'workspace']) qc.invalidateQueries({ queryKey: [k] }); onDone(); },
    onError: (e) => setErr((e as Error).message),
  });
  return (
    <form className={`${card} space-y-3`} aria-label="Add student" onSubmit={(e) => { e.preventDefault(); setErr(null); add.mutate(new FormData(e.currentTarget)); }}>
      <div>
        <h2 className="text-sm font-semibold">Add a student</h2>
        <p className="mt-0.5 text-xs text-neutral-500">The student joins your class and shows up in marks sheets for the sections you teach. A student with no marks yet has no prediction until a test is published.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium">Full name<input name="name" required maxLength={200} className={`${input} mt-1 block w-56`} /></label>
        <label className="text-xs font-medium">Admission no<input name="admission_no" required maxLength={50} className={`${input} mt-1 block w-36`} /></label>
        <label className="text-xs font-medium">Roll no<input name="roll_no" maxLength={20} className={`${input} mt-1 block w-24`} /></label>
        <label className="text-xs font-medium">Section
          <select name="section" required={sections.length > 0} className={`${input} mt-1 block`}>
            {sections.length === 0 && <option value="">(none)</option>}
            {sections.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <button className="btn_primary" disabled={add.isPending}>{add.isPending ? 'Adding…' : 'Add student'}</button>
        <button type="button" className="btn_border" onClick={onDone}>Cancel</button>
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    </form>
  );
}

function EditRow({ r, onDone }: { r: Row; onDone: () => void }) {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (f: FormData) => api('PATCH', `/people/students/${r.student_id}`, { name: String(f.get('name')).trim(), admission_no: String(f.get('admission_no')).trim(), roll_no: String(f.get('roll_no')).trim() }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['teacher-students'] }); qc.invalidateQueries({ queryKey: ['report', r.student_id] }); onDone(); },
    onError: (e) => setErr((e as Error).message),
  });
  return (
    <tr className="border-t border-neutral-100 bg-amber-50/40">
      <td colSpan={5} className="px-3 py-2">
        <form className="flex flex-wrap items-end gap-3" aria-label={`Edit ${r.name}`} onSubmit={(e) => { e.preventDefault(); setErr(null); save.mutate(new FormData(e.currentTarget)); }}>
          <label className="text-xs font-medium">Full name<input name="name" required defaultValue={r.name} maxLength={200} className={`${input} mt-1 block w-56`} /></label>
          <label className="text-xs font-medium">Admission no<input name="admission_no" required defaultValue={r.admission_no ?? ''} maxLength={50} className={`${input} mt-1 block w-36`} /></label>
          <label className="text-xs font-medium">Roll no<input name="roll_no" defaultValue={r.roll_no ?? ''} maxLength={20} className={`${input} mt-1 block w-24`} /></label>
          <button className="btn_primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn_border" onClick={onDone}>Cancel</button>
          {err && <p role="alert" className="w-full text-sm text-red-700">{err}</p>}
        </form>
      </td>
    </tr>
  );
}

export default function TeacherStudents() {
  const ws = useWorkspace();
  const [term, setTerm] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const q = useQuery<{ items: Row[]; total: number }>({
    queryKey: ['teacher-students', ws.classId, ws.section, term],
    queryFn: () => api('GET', `/people/students?class_id=${ws.classId}&page_size=200${ws.section ? `&section=${encodeURIComponent(ws.section)}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}`),
    enabled: ws.classId !== null,
  });
  if (ws.loading) return <p role="status" className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <div className={card}><p className="text-sm text-neutral-600">You have no classes assigned yet. Ask your school administrator to assign you.</p></div>;
  const rows = (q.data?.items ?? []).slice().sort((a, b) => (a.section ?? '').localeCompare(b.section ?? '') || (Number(a.roll_no) || 1e9) - (Number(b.roll_no) || 1e9) || a.name.localeCompare(b.name));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Students · {ws.cls ? classLabel(ws.cls) : ''}{ws.section ? ` · Section ${ws.section}` : ''}</h1>
        <p className="mt-1 text-xs text-neutral-500">Add a student to your class or fix a name, admission number or roll number. Click a name to open the student&apos;s report. Removing a student is done by the school administrator.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input aria-label="Search students" placeholder="Search name or admission no." value={term} onChange={(e) => setTerm(e.target.value)} className={`${input} w-64`} />
        {!adding && <button className="btn_primary ml-auto" onClick={() => setAdding(true)}>✛ Add student</button>}
      </div>
      {adding && <AddForm classId={ws.classId} sections={ws.sections} onDone={() => setAdding(false)} />}
      {q.isError ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p> : !q.data ? <p role="status" className="text-sm text-neutral-500">Loading…</p> : rows.length === 0 ? (
        <div className={card}><p className="text-sm text-neutral-600">No students here yet. Use “Add student”.</p></div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 text-xs uppercase text-neutral-500"><tr><th className="px-3 py-2">Roll no</th><th>Name</th><th>Admission no</th><th>Section</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((r) => editing === r.student_id ? <EditRow key={r.student_id} r={r} onDone={() => setEditing(null)} /> : (
                <tr key={r.student_id} className="border-t border-neutral-100">
                  <td className="px-3 py-2 tabular-nums">{r.roll_no ?? '—'}</td>
                  <td><Link href={`/teacher/students/${r.student_id}`} className="font-medium hover:underline">{r.name}</Link></td>
                  <td className="text-neutral-600">{r.admission_no}</td>
                  <td>{r.section ?? '—'}</td>
                  <td className="pr-3 text-right"><button className="btn_border" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r.student_id)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-neutral-500">{q.data ? `${q.data.total} student${q.data.total === 1 ? '' : 's'}` : ''}</p>
    </div>
  );
}
