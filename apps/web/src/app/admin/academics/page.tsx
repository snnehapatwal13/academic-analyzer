'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

interface Year {
  id: number;
  label: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  classes: number;
}
interface ClassRow {
  id: number;
  grade: number;
  academic_year: string;
  sections: string[];
  subjects: number;
  students: number;
}
interface ClassList {
  items: ClassRow[];
  total: number;
}
interface SectionRow {
  id: number;
  name: string;
  students: number;
}

const PAGE_SIZE = 10;
const input = 'mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';

function Error({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {(error as globalThis.Error).message}
    </p>
  ) : null;
}

/** Runs a change, then refreshes every list that depends on it. */
function useChange<T, V>(fn: (v: V) => Promise<T>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['academics'] }) });
}

function YearsPanel({ years }: { years: Year[] }) {
  const add = useChange((v: { label: string; make_current: boolean }) => api('POST', '/academics/years', v));
  const current = useChange((id: number) => api('PATCH', `/academics/years/${id}`, { is_current: true }));
  const remove = useChange((id: number) => api('DELETE', `/academics/years/${id}`));
  const err = add.error ?? current.error ?? remove.error;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    add.mutate({ label: String(f.get('label')), make_current: f.get('make_current') === 'on' }, { onSuccess: () => form.reset() });
  }

  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">Academic years</h2>
      <p className="mt-1 text-sm text-neutral-600">Exactly one year is current. A year with classes cannot be deleted.</p>
      {years.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No academic year yet. Add the first one below.</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-100 text-sm">
          {years.map((y) => (
            <li key={y.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium">{y.label}</span>
              <span className="text-xs text-neutral-500">
                {y.start_date} to {y.end_date} · {y.classes} class{y.classes === 1 ? '' : 'es'}
              </span>
              {y.is_current ? (
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">Current</span>
              ) : (
                <span className="ml-auto flex gap-2">
                  <button className={small} onClick={() => current.mutate(y.id)} aria-label={`Make ${y.label} current`}>
                    Make current
                  </button>
                  <button
                    className={small}
                    onClick={() => window.confirm(`Delete the year ${y.label}?`) && remove.mutate(y.id)}
                    aria-label={`Delete ${y.label}`}
                  >
                    Delete
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          New year
          <input name="label" required placeholder="2027-28" pattern="\d{4}-\d{2}" className={input} />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input name="make_current" type="checkbox" /> Make it current
        </label>
        <button disabled={add.isPending} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          Add year
        </button>
      </form>
      <Error error={err} />
    </section>
  );
}

function Sections({ cls }: { cls: ClassRow }) {
  const list = useQuery<SectionRow[]>({ queryKey: ['academics', 'sections', cls.id], queryFn: () => api('GET', `/academics/classes/${cls.id}/sections`) });
  const add = useChange((name: string) => api('POST', `/academics/classes/${cls.id}/sections`, { name }));
  const remove = useChange((id: number) => api('DELETE', `/academics/sections/${id}`));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    add.mutate(String(new FormData(form).get('name')), { onSuccess: () => form.reset() });
  }

  return (
    <div className="bg-neutral-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase text-neutral-500">Sections of Class {cls.grade}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {list.data?.length === 0 && <span className="text-sm text-neutral-500">No sections yet.</span>}
        {list.data?.map((s) => (
          <span key={s.id} className="flex items-center gap-1 rounded-full border border-neutral-300 bg-white px-3 py-1 text-sm">
            Section {s.name} · {s.students}
            <button
              aria-label={`Delete section ${s.name}`}
              className="ml-1 text-neutral-500 hover:text-red-600"
              onClick={() => window.confirm(`Delete section ${s.name}?`) && remove.mutate(s.id)}
            >
              ×
            </button>
          </span>
        ))}
        <form onSubmit={onSubmit} className="flex gap-2">
          <input name="name" required maxLength={20} placeholder="A" aria-label={`New section for Class ${cls.grade}`} className="w-20 rounded-lg border border-neutral-300 px-2 py-1 text-sm" />
          <button className={small}>Add section</button>
        </form>
      </div>
      <Error error={add.error ?? remove.error} />
    </div>
  );
}

function ClassesPanel({ years }: { years: Year[] }) {
  const [year, setYear] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const list = useQuery<ClassList>({
    queryKey: ['academics', 'classes', year, q, page],
    queryFn: () => api('GET', `/academics/classes?page=${page}&page_size=${PAGE_SIZE}${year ? `&year=${encodeURIComponent(year)}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: (prev) => prev,
  });
  const add = useChange((v: { grade: number; academic_year: string; from_template: boolean }) => api('POST', '/academics/classes', v));
  const remove = useChange((id: number) => api('DELETE', `/academics/classes/${id}`));
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    add.mutate({ grade: Number(f.get('grade')), academic_year: String(f.get('academic_year')), from_template: f.get('from_template') === 'on' });
  }

  return (
    <section className={card}>
      <h2 className="text-sm font-semibold">Classes and sections</h2>
      {years.length > 0 && (
        <form onSubmit={onSubmit} className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">
            Class
            <input name="grade" type="number" min={1} max={12} required className={`${input} w-24`} />
          </label>
          <label className="text-sm font-medium">
            Year
            <select name="academic_year" defaultValue={years.find((y) => y.is_current)?.label} className={input}>
              {years.map((y) => (
                <option key={y.id} value={y.label}>
                  {y.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input name="from_template" type="checkbox" defaultChecked /> Copy the board&apos;s subjects and topics
          </label>
          <button disabled={add.isPending} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            Add class
          </button>
        </form>
      )}
      <Error error={add.error ?? remove.error} />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by year"
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-neutral-300 px-2 py-1.5 text-sm"
        >
          <option value="">All years</option>
          {years.map((y) => (
            <option key={y.id} value={y.label}>
              {y.label}
            </option>
          ))}
        </select>
        <input
          aria-label="Search classes"
          placeholder="Search class, e.g. 9"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="ml-auto w-56 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
        />
      </div>

      {list.isError ? (
        <Error error={list.error} />
      ) : list.isLoading ? (
        <p className="mt-4 text-sm text-neutral-500">Loading…</p>
      ) : list.data?.items.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{q || year ? 'No class matches.' : 'No classes yet. Add the first one above.'}</p>
      ) : (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500">
            <tr>
              <th className="py-2 pr-4">Class</th>
              <th className="pr-4">Year</th>
              <th className="pr-4">Sections</th>
              <th className="pr-4">Subjects</th>
              <th className="pr-4">Students</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {list.data?.items.flatMap((c) => [
              <tr key={c.id} className="border-t border-neutral-100">
                <td className="py-2 pr-4 font-medium">Class {c.grade}</td>
                <td className="pr-4">{c.academic_year}</td>
                <td className="pr-4">{c.sections.length ? c.sections.join(', ') : '—'}</td>
                <td className="pr-4">{c.subjects}</td>
                <td className="pr-4">{c.students}</td>
                <td className="flex justify-end gap-2 py-2">
                  <button className={small} onClick={() => setOpen(open === c.id ? null : c.id)} aria-label={`Sections of Class ${c.grade} ${c.academic_year}`}>
                    Sections
                  </button>
                  <button
                    className={small}
                    onClick={() => window.confirm(`Delete Class ${c.grade} (${c.academic_year}) and its subjects and topics?`) && remove.mutate(c.id)}
                    aria-label={`Delete Class ${c.grade} ${c.academic_year}`}
                  >
                    Delete
                  </button>
                </td>
              </tr>,
              open === c.id ? (
                <tr key={`${c.id}-s`}>
                  <td colSpan={6}>
                    <Sections cls={c} />
                  </td>
                </tr>
              ) : null,
            ])}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={small}>
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className={small}>
            Next
          </button>
        </div>
      )}
    </section>
  );
}

export default function AcademicsPage() {
  const years = useQuery<Year[]>({ queryKey: ['academics', 'years'], queryFn: () => api('GET', '/academics/years') });
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">
              ← Back
            </Link>
            <div>
              <h1 className="text-xl font-semibold">Academic years, classes and sections</h1>
              <p className="text-xs text-neutral-500">Set up the year, its classes and sections first. Everything else (students, teachers, tests) hangs off these.</p>
            </div>
          </div>
          {years.isError ? <Error error={years.error} /> : <YearsPanel years={years.data ?? []} />}
          <ClassesPanel years={years.data ?? []} />
        </div>
      )}
    </RoleShell>
  );
}
