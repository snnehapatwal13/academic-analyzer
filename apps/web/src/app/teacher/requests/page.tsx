'use client';

import RequestsInbox from '@/components/RequestsInbox';

export default function TeacherRequests() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Student requests</h1>
        <p className="text-sm text-neutral-600">Requests for help or a short topic test from your students and their parents. Approving assigns the practice through the usual rules (at most three active topics per student).</p>
      </div>
      <RequestsInbox />
    </div>
  );
}
