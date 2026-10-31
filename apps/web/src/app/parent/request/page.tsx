'use client';

import { useChild } from '@/components/parent/ChildContext';
import RequestForm from '@/components/RequestForm';

export default function ParentRequestPage() {
  const { child, children } = useChild();
  if (children.length === 0) return <p className="text-sm text-neutral-600">No children linked yet.</p>;
  if (!child) return <p className="text-sm text-neutral-500">Loading…</p>;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Send a request</h1>
        <p className="text-sm text-neutral-500">Ask the teacher for help with a topic, or a short topic test, for {child.name}.</p>
      </div>
      <RequestForm studentId={child.id} who={child.name} family />
    </div>
  );
}
