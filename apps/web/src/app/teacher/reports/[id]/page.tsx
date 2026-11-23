'use client';

import { useParams } from 'next/navigation';
import ReportsView from '@/components/ReportsView';

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  return <ReportsView id={id} />;
}
