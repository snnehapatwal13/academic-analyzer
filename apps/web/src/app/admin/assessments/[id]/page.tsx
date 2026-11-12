'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import MarksGrid from '@/components/MarksGrid';
import RoleShell from '@/components/RoleShell';

export default function MarksPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin/assessments" className="text-sm text-neutral-500 hover:underline">← Assessments</Link>
            <h1 className="text-xl font-semibold">Enter marks</h1>
          </div>
          <MarksGrid assessmentId={Number(id)} />
        </div>
      )}
    </RoleShell>
  );
}
