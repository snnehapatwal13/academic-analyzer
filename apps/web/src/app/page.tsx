'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ROLE_HOME, useMe } from '@/lib/auth';

/** The front door: send each visitor to their own home, or to the sign-in page. */
export default function Home() {
  const router = useRouter();
  const me = useMe();
  useEffect(() => {
    if (!me.isLoading) router.replace(me.data ? ROLE_HOME[me.data.role] : '/login');
  }, [me.isLoading, me.data, router]);
  return <p className="p-8 text-sm text-neutral-500">Loading…</p>;
}
