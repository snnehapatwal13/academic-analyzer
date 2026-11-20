'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import AssessmentsManager from '@/components/AssessmentsManager';

export default function TeacherAssessments() {
  // "/teacher/assessments?new=1" (the dashboard's Add test button) opens the form straight away
  const [start, setStart] = useState<boolean | null>(null);
  useEffect(() => setStart(new URLSearchParams(window.location.search).has('new')), []);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/teacher" className="text-sm text-neutral-500 hover:underline">
          ← Back
        </Link>
        <h1 className="text-xl font-semibold">Assessments</h1>
      </div>
      <p className="text-sm text-neutral-600">
        Create an assessment and tag its topics with marks. It stays a draft, and counts for nothing, until
        its marks are published.
      </p>
      {start !== null && <AssessmentsManager isAdmin={false} startCreating={start} />}
    </div>
  );
}
