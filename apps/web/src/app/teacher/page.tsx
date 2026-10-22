'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell, { ComingSoon } from '@/components/RoleShell';
import { api } from '@/lib/api';

interface Assignment {
  id: number;
  class_id: number;
  grade: number;
  academic_year: string;
  section: string | null;
  subject: string | null;
  is_class_teacher: boolean;
}
interface StudentRow {
  student_id: number;
  name: string;
  admission_no: string | null;
  predicted: number | null;
  risk: string | null;
}

const risk = (r: string | null) => (r === 'High' ? 'bg-red-100 text-red-800' : r === 'Medium' ? 'bg-amber-100 text-amber-800' : r === 'Low' ? 'bg-green-100 text-green-800' : 'bg-neutral-100 text-neutral-600');

function ClassStudents({ classId }: { classId: number }) {
  const q = useQuery<StudentRow[]>({ queryKey: ['teacher', 'students', classId], queryFn: () => api('GET', `/classes/${classId}/students`) });
  if (q.isError) return <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <p className="mt-3 text-sm text-neutral-500">Loading…</p>;
  if (q.data.length === 0) return <p className="mt-3 text-sm text-neutral-500">No students in this class yet.</p>;
  return (
    <table className="mt-3 w-full text-left text-sm">
      <thead className="text-xs uppercase text-neutral-500"><tr><th className="py-2 pr-3">Student</th><th className="pr-3">Admission no.</th><th className="pr-3">Predicted</th><th>Risk</th></tr></thead>
      <tbody>
        {q.data.map((s) => (
          <tr key={s.student_id} className="border-t border-neutral-100">
            <td className="py-2 pr-3 font-medium">{s.name}</td>
            <td className="pr-3">{s.admission_no ?? '—'}</td>
            <td className="pr-3">{s.predicted === null ? '—' : `${s.predicted}%`}</td>
            <td><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${risk(s.risk)}`}>{s.risk ?? 'No data yet'}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MyClasses() {
  const [open, setOpen] = useState<number | null>(null);
  const q = useQuery<Assignment[]>({ queryKey: ['teacher', 'assignments'], queryFn: () => api('GET', '/people/my-assignments') });
  if (q.isError) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(q.error as Error).message}</p>;
  if (!q.data) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (q.data.length === 0) {
    return (
      <section className="rounded-2xl border border-neutral-200 bg-white p-6">
        <h2 className="text-sm font-semibold">Your classes</h2>
        <p className="mt-2 text-sm text-neutral-600">You have no classes assigned yet. Ask your school administrator to assign you on the Teachers page.</p>
      </section>
    );
  }
  const byClass = new Map<number, Assignment[]>();
  q.data.forEach((a) => byClass.set(a.class_id, [...(byClass.get(a.class_id) ?? []), a]));
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6">
      <h2 className="text-sm font-semibold">Your classes</h2>
      <p className="mt-1 text-sm text-neutral-600">You see only the classes (and sections) you are assigned to.</p>
      <ul className="mt-3 divide-y divide-neutral-100">
        {[...byClass.entries()].map(([classId, list]) => (
          <li key={classId} className="py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium">Class {list[0].grade} · {list[0].academic_year}</span>
              <span className="text-sm text-neutral-600">
                {list.map((a) => `${a.is_class_teacher ? 'Class teacher' : (a.subject ?? 'All subjects')} (${a.section ? `section ${a.section}` : 'all sections'})`).join(', ')}
              </span>
              <button className="ml-auto rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100" onClick={() => setOpen(open === classId ? null : classId)}
                aria-label={`Students of Class ${list[0].grade}`}>
                {open === classId ? 'Hide students' : 'Show students'}
              </button>
            </div>
            {open === classId && <ClassStudents classId={classId} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function TeacherHome() {
  return (
    <RoleShell allow={['teacher']} title="Teacher">
      {(me) => (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold">Welcome, {me.user.name}</h1>
          <section className="rounded-2xl border border-neutral-200 bg-white p-6">
            <h2 className="text-sm font-semibold">Assessments</h2>
            <p className="mt-1 text-sm text-neutral-600">
              <Link href="/teacher/assessments" className="font-medium text-neutral-900 underline">Create and manage assessments</Link> for your classes.
            </p>
          </section>
          <MyClasses />
          <ComingSoon items={['Class dashboard, risk queue and topic heatmap (M6)', 'Marks grid and publishing (M4, next steps)', 'Interventions and reassessments (M6)']} />
        </div>
      )}
    </RoleShell>
  );
}
