'use client';

import { useChild } from '@/components/parent/ChildContext';
import StudentReport from '@/components/report/StudentReport';

export default function ParentReportPage() {
  const { child, children } = useChild();
  if (children.length === 0) return <p className="text-sm text-neutral-600">No children linked yet. Ask the school administrator to link your account.</p>;
  if (!child) return <p className="text-sm text-neutral-500">Loading…</p>;
  return <StudentReport studentId={child.id} canManage={false} />;
}
