'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

interface Item {
  name: string;
  custom: boolean;
  id: number | null;
}

export default function SubjectsPage() {
  const qc = useQueryClient();
  const list = useQuery<Item[]>({ queryKey: ['curriculum', 'subject-list'], queryFn: () => api('GET', '/curriculum/subject-list') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['curriculum'] });
  const add = useMutation({ mutationFn: (name: string) => api('POST', '/curriculum/subject-list', { name }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: number) => api('DELETE', `/curriculum/subject-list/${id}`), onSuccess: refresh });
  const items = Array.isArray(list.data) ? list.data : [];
  const err = add.error ?? remove.error;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('name') ?? '').trim();
    if (name) add.mutate(name, { onSuccess: () => form.reset() });
  }

  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin/setup" className="text-sm text-neutral-500 hover:underline">← Master setup</Link>
            <div>
              <h1 className="text-xl font-semibold">Subjects</h1>
              <p className="text-xs text-neutral-500">The subject list shared by every class. Add your own; step 4 chooses which of these each class studies.</p>
            </div>
          </div>
          <section className="rounded-2xl border border-neutral-200 bg-white p-6">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold">Subject list <span className="ml-1 text-xs font-normal text-neutral-500">{items.length}</span></h2>
              <form onSubmit={onSubmit} className="ml-auto flex gap-2">
                <input name="name" required maxLength={100} placeholder="e.g. Robotics" aria-label="New subject name" className="w-56 rounded-lg border border-neutral-300 px-2 py-1 text-sm" />
                <button disabled={add.isPending} className="rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Add subject</button>
              </form>
            </div>
            {list.isLoading ? <p className="mt-3 text-sm text-neutral-500">Loading…</p> : (
              <ul className="mt-4 flex flex-wrap gap-2">
                {items.map((x) => (
                  <li key={x.name} className="flex items-center gap-1 rounded-full border border-neutral-300 bg-white px-3 py-1 text-sm">
                    {x.name}
                    {x.custom && x.id !== null && (
                      <button aria-label={`Remove ${x.name}`} className="ml-1 text-neutral-500 hover:text-red-600" onClick={() => window.confirm(`Remove ${x.name} from the list?`) && remove.mutate(x.id as number)}>×</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(err as Error).message}</p>}
            <p className="mt-4 text-xs text-neutral-500">Removing a subject from this list does not take it out of a class that already studies it.</p>
          </section>
        </div>
      )}
    </RoleShell>
  );
}
