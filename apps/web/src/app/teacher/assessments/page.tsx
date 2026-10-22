'use client';

import Link from 'next/link';
import AssessmentsManager from '@/components/AssessmentsManager';
import RoleShell from '@/components/RoleShell';

export default function TeacherAssessments() {
  return (
    <RoleShell allow={['teacher']} title="Teacher">
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/teacher" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <h1 className="text-xl font-semibold">Assessments</h1>
          </div>
          <p className="text-sm text-neutral-600">Create an assessment and tag its topics with marks. It stays a draft, and counts for nothing, until its marks are published.</p>
          <AssessmentsManager isAdmin={false} />
        </div>
      )}
    </RoleShell>
  );
}
