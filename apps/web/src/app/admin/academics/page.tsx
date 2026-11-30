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

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';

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
      <p className="mt-1 text-sm text-neutral-600">One year is current. Classes I–XII carry over; only the students move.</p>
      {years.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No academic year yet. Add the first one below.</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-100 text-sm">
          {years.map((y) => (
            <li key={y.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium">{y.label}</span>
              <span className="text-xs text-neutral-500">
                {y.start_date} to {y.end_date}
              </span>
              {y.is_current ? (
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-700">Current</span>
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
          <input name="label" required placeholder="2027-28" pattern="\d{4}-\d{2}" className={`${input} mt-1 block w-40`} />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input name="make_current" type="checkbox" /> Make it current
        </label>
        <button disabled={add.isPending} className={primary}>
          Add year
        </button>
      </form>
      <Error error={err} />
    </section>
  );
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const GRADES = ROMAN.map((_, i) => i + 1);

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
      <p className="text-xs font-semibold uppercase text-neutral-500">Sections of Class {ROMAN[cls.grade - 1]}</p>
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
          <input name="name" required maxLength={20} placeholder="A" aria-label={`New section for Class ${ROMAN[cls.grade - 1]}`} className={`${input} w-20`} />
          <button className={small}>Add section</button>
        </form>
      </div>
      <Error error={add.error ?? remove.error} />
    </div>
  );
}

function Subjects({ cls }: { cls: ClassRow }) {
  const have = useQuery<{ id: number; name: string }[]>({ queryKey: ['academics', 'subjects', cls.id], queryFn: () => api('GET', `/curriculum/classes/${cls.id}`) });
  const common = useQuery<string[]>({ queryKey: ['curriculum', 'common'], queryFn: () => api('GET', '/curriculum/common-subjects') });
  const add = useChange((name: string) => api('POST', `/curriculum/classes/${cls.id}/subjects/common`, { names: [name] }));
  const taken = new Set((have.data ?? []).map((x) => x.name.toLowerCase()));
  const options = (Array.isArray(common.data) ? common.data : []).filter((n) => !taken.has(n.toLowerCase()));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('subject') ?? '');
    if (name) add.mutate(name, { onSuccess: () => form.reset() });
  }

  return (
    <div className="bg-neutral-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase text-neutral-500">Subjects of Class {ROMAN[cls.grade - 1]}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {have.data?.length === 0 && <span className="text-sm text-neutral-500">No subjects yet.</span>}
        {have.data?.map((x) => (
          <span key={x.id} className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-sm">{x.name}</span>
        ))}
        {options.length > 0 && (
          <form onSubmit={onSubmit} className="flex gap-2">
            <select name="subject" aria-label={`Add a subject to Class ${ROMAN[cls.grade - 1]}`} defaultValue="" className={input}>
              <option value="" disabled>Add a subject…</option>
              {options.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button className={small} disabled={add.isPending}>Add</button>
          </form>
        )}
      </div>
      <Error error={add.error} />
    </div>
  );
}

/** Classes I–XII are fixed. Only the academic year changes; students move between years. */
function ClassesPanel({ years }: { years: Year[] }) {
  const [picked, setPicked] = useState<string | null>(null); // null = follow the current year
  const year = picked ?? years.find((y) => y.is_current)?.label ?? years[0]?.label ?? '';
  const [open, setOpen] = useState<{ id: number; what: 'sections' | 'subjects' } | null>(null);
  const list = useQuery<ClassList>({
    queryKey: ['academics', 'classes', year],
    queryFn: () => api('GET', `/academics/classes?page_size=100&year=${encodeURIComponent(year)}`),
    enabled: year !== '',
    placeholderData: (prev) => prev,
  });
  const setup = useChange(async (grades: number[]) => {
    for (const grade of grades) await api('POST', '/academics/classes', { grade, academic_year: year, from_template: true });
  });
  const byGrade = new Map((list.data?.items ?? []).map((c) => [c.grade, c]));
  const missing = GRADES.filter((g) => !byGrade.has(g));

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Classes I–XII</h2>
        {years.length > 0 && (
          <select aria-label="Academic year" value={year} onChange={(e) => { setPicked(e.target.value); setOpen(null); }} className={`${input} ml-auto`}>
            {years.map((y) => (
              <option key={y.id} value={y.label}>
                {y.label}{y.is_current ? ' (current)' : ''}
              </option>
            ))}
          </select>
        )}
      </div>
      <Error error={setup.error} />

      {years.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">Add an academic year first.</p>
      ) : list.isError ? (
        <Error error={list.error} />
      ) : list.isLoading ? (
        <p className="mt-4 text-sm text-neutral-500">Loading…</p>
      ) : (
        <>
          {missing.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <span className="text-neutral-600">{missing.length === GRADES.length ? `No classes are set up for ${year} yet.` : `${missing.length} classes are not set up for ${year}.`}</span>
              <button className={primary} disabled={setup.isPending} onClick={() => setup.mutate(missing)}>
                {setup.isPending ? 'Setting up…' : `Set up Class ${missing.length === GRADES.length ? 'I–XII' : missing.map((g) => ROMAN[g - 1]).join(', ')}`}
              </button>
            </div>
          )}
          <table className="mt-4 w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500">
              <tr>
                <th className="py-2 pr-4">Class</th>
                <th className="pr-4">Sections</th>
                <th className="pr-4">Subjects</th>
                <th className="pr-4">Students</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {GRADES.flatMap((g) => {
                const c = byGrade.get(g);
                if (!c) {
                  return [
                    <tr key={g} className="border-t border-neutral-100 text-neutral-400">
                      <td className="py-2 pr-4 font-medium">Class {ROMAN[g - 1]}</td>
                      <td className="pr-4">—</td>
                      <td className="pr-4">—</td>
                      <td className="pr-4">—</td>
                      <td />
                    </tr>,
                  ];
                }
                const toggle = (what: 'sections' | 'subjects') => setOpen(open?.id === c.id && open.what === what ? null : { id: c.id, what });
                return [
                  <tr key={g} className="border-t border-neutral-100">
                    <td className="py-2 pr-4 font-medium">Class {ROMAN[g - 1]}</td>
                    <td className="pr-4">{c.sections.length ? c.sections.join(', ') : '—'}</td>
                    <td className="pr-4">{c.subjects}</td>
                    <td className="pr-4">{c.students}</td>
                    <td className="flex justify-end gap-2 py-2">
                      <button className={small} onClick={() => toggle('subjects')} aria-label={`Subjects of Class ${ROMAN[g - 1]} ${c.academic_year}`}>
                        Subjects
                      </button>
                      <button className={small} onClick={() => toggle('sections')} aria-label={`Sections of Class ${ROMAN[g - 1]} ${c.academic_year}`}>
                        Sections
                      </button>
                    </td>
                  </tr>,
                  open?.id === c.id ? (
                    <tr key={`${g}-open`}>
                      <td colSpan={5}>{open.what === 'sections' ? <Sections cls={c} /> : <Subjects cls={c} />}</td>
                    </tr>
                  ) : null,
                ];
              })}
            </tbody>
          </table>
        </>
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
              <h1 className="text-xl font-semibold">Academic years and classes</h1>
              <p className="text-xs text-neutral-500">Classes I–XII stay the same every year. Pick the year to set up its sections and subjects.</p>
            </div>
          </div>
          {years.isError ? <Error error={years.error} /> : <YearsPanel years={years.data ?? []} />}
          <ClassesPanel years={years.data ?? []} />
        </div>
      )}
    </RoleShell>
  );
}
