'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import ReportsView from '@/components/ReportsView';
import { api } from '@/lib/api';

/** The sidebar's Reports drop-down is the way in. A direct visit to this address opens the first report instead of a list of cards. */
export default function ReportsPage() {
  const router = useRouter();
  const catalogue = useQuery<{ id: string }[]>({ queryKey: ['reports', 'catalogue'], queryFn: () => api('GET', '/workspace/reports') });
  const first = Array.isArray(catalogue.data) ? catalogue.data[0]?.id : undefined;
  useEffect(() => { if (first) router.replace(`/teacher/reports/${first}`); }, [first, router]);
  return first || catalogue.isLoading ? <p className="text-sm text-neutral-500">Loading…</p> : <ReportsView />;
}
