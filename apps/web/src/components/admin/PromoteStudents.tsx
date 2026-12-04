'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ROMAN, type PickerClass } from '@/components/admin/ClassPicker';
import type { Year } from '@/components/admin/academics';

const select = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const label = (c: PickerClass) => `Class ${ROMAN[c.grade - 1] ?? c.grade}`;

/** Brings last year's students into this year's classes. Last year's records stay as they were. */
export default function PromoteStudents() {
  const qc = useQueryClient();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const classes = useQuery<{ items: PickerClass[] }>({ queryKey: ['academics', 'classes', 'all'], queryFn: () => api('GET', '/academics/classes?page_size=100') });
  const years = useQuery<Year[]>({ queryKey: ['academics', 'years'], queryFn: () => api('GET', '/academics/years') });
  const labels = (Array.isArray(years.data) ? years.data : []);
  const now = labels.find((y) => y.is_current)?.label;
  const before = labels.map((y) => y.label).filter((l) => !!now && l < now).sort().pop();     // the year just before the current one
  const all = classes.data?.items ?? [];
  const fromList = all.filter((c) => c.academic_year === before).sort((a, b) => a.grade - b.grade);
  const toList = all.filter((c) => c.academic_year === now).sort((a, b) => a.grade - b.grade);
  const go = useMutation<{ moved: number; skipped: number }>({
    mutationFn: () => api('POST', '/people/students/promote', { from_class_id: Number(from), to_class_id: Number(to) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['people'] }),
  });
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-6">
      <h2 className="text-sm font-semibold">Bring last year&apos;s students into this year</h2>
      <p className="mt-1 text-xs text-neutral-500">Pick the class they were in and the class they join now. Marks and history stay as they were.</p>
      {!before ? (
        <p className="mt-3 text-sm text-neutral-600">There is no earlier year to move students from. Add the new year and make it current first.</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label="Move from" value={from} onChange={(e) => setFrom(e.target.value)} className={select}>
            <option value="">Last year&apos;s class…</option>
            {fromList.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
          </select>
          <span className="text-neutral-400">→</span>
          <select aria-label="Move to" value={to} onChange={(e) => setTo(e.target.value)} className={select}>
            <option value="">This year&apos;s class…</option>
            {toList.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
          </select>
          <button type="button" disabled={!from || !to || go.isPending} onClick={() => go.mutate()} className="rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Move students</button>
        </div>
      )}
      {go.isSuccess && <p role="status" className="mt-3 text-sm text-green-700">{go.data.moved} moved{go.data.skipped ? `, ${go.data.skipped} already there` : ''}.</p>}
      {go.isError && <p role="alert" className="mt-3 text-sm text-red-700">{go.error instanceof Error ? go.error.message : 'Could not move the students.'}</p>}
    </div>
  );
}
