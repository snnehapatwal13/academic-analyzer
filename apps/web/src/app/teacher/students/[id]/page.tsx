'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import StudentReport from '@/components/report/StudentReport';

export default function TeacherStudentPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="space-y-4">
      <Link href="/teacher/risk-queue" className="text-sm text-neutral-500 hover:underline">
        ← Risk queue
      </Link>
      <StudentReport studentId={Number(id)} canManage />
    </div>
  );
}
