'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import RoleShell from '@/components/RoleShell';
import ClassPicker, { useClassPicker } from '@/components/admin/ClassPicker';
import { api } from '@/lib/api';

interface Subject {
  id: number;
  name: string;
  final_max_marks: number;
  topics: number;
}

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';

function useChange<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['curriculum'] }) });
}

function ClassSubjects({ classId }: { classId: number }) {
  const have = useQuery<Subject[]>({ queryKey: ['curriculum', classId, false], queryFn: () => api('GET', `/curriculum/classes/${classId}?include_archived=false`) });
  const common = useQuery<string[]>({ queryKey: ['curriculum', 'common'], queryFn: () => api('GET', '/curriculum/common-subjects') });
  const add = useChange((name: string) => api('POST', `/curriculum/classes/${classId}/subjects/common`, { names: [name] }));
  const rename = useChange((v: { id: number; name: string }) => api('PATCH', `/curriculum/subjects/${v.id}`, { name: v.name }));
  const marks = useChange((v: { id: number; marks: number }) => api('PATCH', `/curriculum/subjects/${v.id}`, { final_max_marks: v.marks }));
  const remove = useChange((id: number) => api('DELETE', `/curriculum/subjects/${id}`));
  const list = have.data ?? [];
  const taken = new Set(list.map((x) => x.name.toLowerCase()));
  const options = (Array.isArray(common.data) ? common.data : []).filter((n) => !taken.has(n.toLowerCase()));
  const err = add.error ?? rename.error ?? marks.error ?? remove.error ?? have.error;
  const ask = (label: string, current: string) => window.prompt(label, current)?.trim() || null;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('subject') ?? '');
    if (name) add.mutate(name, { onSuccess: () => form.reset() });
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">Subjects of this class <span className="ml-1 text-xs font-normal text-neutral-500">{list.length}</span></h2>
        {options.length > 0 && (
          <form onSubmit={onSubmit} className="ml-auto flex gap-2">
            <select name="subject" aria-label="Add a subject" defaultValue="" className={input}>
              <option value="" disabled>Add a subject…</option>
              {options.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button className={primary} disabled={add.isPending}>Add</button>
          </form>
        )}
      </div>
      {have.isLoading ? <p className="mt-3 text-sm text-neutral-500">Loading…</p> : list.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No subjects yet. Add the first one from the list.</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-100 text-sm">
          {list.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium">{x.name}</span>
              <span className="text-xs text-neutral-500">Final paper {x.final_max_marks} marks</span>
              <span className="ml-auto flex gap-2">
                <button className={small} aria-label={`Rename ${x.name}`} onClick={() => { const n = ask('Subject name', x.name); if (n) rename.mutate({ id: x.id, name: n }); }}>Rename</button>
                <button className={small} aria-label={`Set marks for ${x.name}`} onClick={() => { const n = ask('Final exam marks', String(x.final_max_marks)); if (n) marks.mutate({ id: x.id, marks: Number(n) }); }}>Marks</button>
                <button className={small} aria-label={`Remove ${x.name}`} onClick={() => window.confirm(`Remove ${x.name} and its topics from this class?`) && remove.mutate(x.id)}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(err as Error).message}</p>}
    </section>
  );
}

export default function ClassSubjectsPage() {
  const pick = useClassPicker();
  const { classes, items, current, year } = pick;
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin/setup" className="text-sm text-neutral-500 hover:underline">← Master setup</Link>
            <div>
              <h1 className="text-xl font-semibold">Class subjects</h1>
              <p className="text-xs text-neutral-500">Choose which of the ready-made subjects each class studies. Topics are set in the next step.</p>
            </div>
          </div>
          {classes.isError ? <p role="alert" className="text-sm text-red-700">{(classes.error as Error).message}</p> : classes.data && items.length === 0 ? (
            <div className={card}><p className="text-sm">No classes are set up yet. <Link href="/admin/setup/classes" className="underline">Set them up first</Link>.</p></div>
          ) : (
            <>
              <ClassPicker pick={pick} />
              {current && <ClassSubjects key={current.id} classId={current.id} />}
            </>
          )}
        </div>
      )}
    </RoleShell>
  );
}
