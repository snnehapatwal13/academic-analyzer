'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';

export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export interface PickerClass {
  id: number;
  grade: number;
  academic_year: string;
}
interface Year {
  id: number;
  label: string;
  is_current: boolean;
}

/** Classes I–XII are fixed; only the academic year changes. One choice of year and class for a whole page. */
export function useClassPicker() {
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const [pickedGrade, setPickedGrade] = useState<number | null>(null);
  const years = useQuery<Year[]>({ queryKey: ['academics', 'years'], queryFn: () => api('GET', '/academics/years') });
  const yearList = Array.isArray(years.data) ? years.data : [];
  const year = pickedYear ?? yearList.find((y) => y.is_current)?.label ?? yearList[0]?.label ?? '';
  const classes = useQuery<{ items: PickerClass[] }>({
    queryKey: ['academics', 'classes', 'year', year],
    queryFn: () => api('GET', `/academics/classes?page_size=100${year ? `&year=${encodeURIComponent(year)}` : ''}`),
    enabled: !years.isLoading,
    placeholderData: (prev) => prev,
  });
  const items = [...(classes.data?.items ?? [])].sort((a, b) => a.grade - b.grade);
  const current = items.find((c) => c.grade === pickedGrade) ?? items[0] ?? null;
  return { years: yearList, year, setYear: setPickedYear, classes, items, current, setGrade: setPickedGrade };
}

export type ClassPick = ReturnType<typeof useClassPicker>;

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';

/** Year dropdown (only when there is more than one year) and the I–XII pills. */
export default function ClassPicker({ pick, onChange }: { pick: ClassPick; onChange?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Class" className="flex flex-wrap gap-1.5">
        {pick.items.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={pick.current?.id === c.id}
            aria-label={`Class ${ROMAN[c.grade - 1]}`}
            onClick={() => {
              pick.setGrade(c.grade);
              onChange?.();
            }}
            className={`rounded-full px-3.5 py-1 text-sm font-medium ${pick.current?.id === c.id ? 'bg-[var(--theme-primary)] text-white' : 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'}`}
          >
            {ROMAN[c.grade - 1]}
          </button>
        ))}
      </div>
      {pick.years.length > 1 && (
        <select aria-label="Academic year" value={pick.year} onChange={(e) => { pick.setYear(e.target.value); onChange?.(); }} className={`${input} ml-auto`}>
          {pick.years.map((y) => (
            <option key={y.id} value={y.label}>{y.label}{y.is_current ? ' (current)' : ''}</option>
          ))}
        </select>
      )}
    </div>
  );
}
