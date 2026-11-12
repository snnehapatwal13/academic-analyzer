'use client';

import RequestForm from '@/components/RequestForm';
import { useMe } from '@/lib/auth';

export default function StudentRequestPage() {
  const me = useMe();
  const studentId = me.data?.student_id;
  if (me.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (!studentId) return <p className="text-sm text-neutral-500">Your student record is not linked yet. Ask the school administrator.</p>;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Ask for help</h1>
        <p className="text-sm text-neutral-500">Ask your teacher for help with a topic, or for a short topic test.</p>
      </div>
      <RequestForm studentId={studentId} who={me.data?.user.name ?? ''} family={false} />
    </div>
  );
}
