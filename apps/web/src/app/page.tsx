'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export default function Home() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<{ status: string }>('GET', '/health') });
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">Academic Intelligence</h1>
      <p className="mt-2 text-sm text-neutral-600">
        The product app is being built milestone by milestone (see PLAN.md). Login arrives in M1.
      </p>
      <p className="mt-6 text-sm" data-testid="api-status">
        API:{' '}
        {health.isLoading ? 'checking…' : health.isError ? `unreachable (${(health.error as Error).message})` : health.data?.status}
      </p>
    </main>
  );
}
