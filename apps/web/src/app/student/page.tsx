'use client';

import { useMe } from '@/lib/auth';
import StudentReport from '@/components/report/StudentReport';

export default function StudentReportPage() {
  const me = useMe();
  const studentId = me.data?.student_id;
  if (!studentId) return <p className="text-sm text-neutral-500">Your student record is not linked yet. Ask the school administrator.</p>;
  return <StudentReport studentId={studentId} canManage={false} />;
}
