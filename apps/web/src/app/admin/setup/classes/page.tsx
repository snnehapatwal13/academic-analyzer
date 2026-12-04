'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import RoleShell from '@/components/RoleShell';
import { ClassesPanel, Error, type Year } from '@/components/admin/academics';
import { api } from '@/lib/api';

export default function ClassesPage() {
  const years = useQuery<Year[]>({ queryKey: ['academics', 'years'], queryFn: () => api('GET', '/academics/years') });
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin/setup" className="text-sm text-neutral-500 hover:underline">← Master setup</Link>
            <div>
              <h1 className="text-xl font-semibold">Classes & sections</h1>
              <p className="text-xs text-neutral-500">Classes I–XII are fixed for the current year. Set them up here, then add their sections (A, B, C).</p>
            </div>
          </div>
          {years.isError ? <Error error={years.error} /> : <ClassesPanel years={years.data ?? []} />}
        </div>
      )}
    </RoleShell>
  );
}
