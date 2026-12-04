'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import RoleShell from '@/components/RoleShell';
import { Error, YearsPanel, type Year } from '@/components/admin/academics';
import { api } from '@/lib/api';

export default function YearsPage() {
  const years = useQuery<Year[]>({ queryKey: ['academics', 'years'], queryFn: () => api('GET', '/academics/years') });
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin/setup" className="text-sm text-neutral-500 hover:underline">← Master setup</Link>
            <div>
              <h1 className="text-xl font-semibold">Academic years</h1>
              <p className="text-xs text-neutral-500">Only the years. Classes, subjects and students are set up in the next steps.</p>
            </div>
          </div>
          {years.isError ? <Error error={years.error} /> : <YearsPanel years={years.data ?? []} />}
        </div>
      )}
    </RoleShell>
  );
}
