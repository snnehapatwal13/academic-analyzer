'use client';

import Link from 'next/link';
import AssessmentsManager from '@/components/AssessmentsManager';
import RoleShell from '@/components/RoleShell';

export default function AdminAssessments() {
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Assessments</h1>
              <p className="text-xs text-neutral-500">Every test in the school and its status. Open one to see how it was marked.</p>
            </div>
          </div>
          <p className="text-sm text-neutral-600">Create an assessment and tag its topics with marks. It stays a draft, and counts for nothing, until its marks are published.</p>
          <AssessmentsManager isAdmin />
        </div>
      )}
    </RoleShell>
  );
}
