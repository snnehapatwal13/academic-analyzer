'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthCard, { Field, FormError, Link, SubmitButton } from '@/components/AuthCard';
import { api } from '@/lib/api';
import { Me, ROLE_HOME, ROLE_LABEL, useSession } from '@/lib/auth';

interface Invitation {
  email: string;
  name: string;
  role: keyof typeof ROLE_LABEL;
  school: string;
  has_account: boolean;
}

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const session = useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const info = useQuery({ queryKey: ['invitation', token], queryFn: () => api<Invitation>('GET', `/auth/invitation/${token}`), retry: false });

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!info.data?.has_account && form.get('password') !== form.get('confirm')) return setError('The two passwords do not match.');
    setBusy(true);
    setError(null);
    try {
      const me = await api<Me>('POST', '/auth/accept-invitation', { token, password: info.data?.has_account ? null : String(form.get('password')) });
      session.setMe(me);
      router.replace(ROLE_HOME[me.role]);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (info.isLoading) return <AuthCard title="Checking your invitation…">{null}</AuthCard>;
  if (info.isError)
    return (
      <AuthCard
        title="This link does not work"
        subtitle={(info.error as Error).message}
        footer={
          <Link href="/login" className="underline">
            Go to sign in
          </Link>
        }
      >
        {null}
      </AuthCard>
    );
  const inv = info.data!;
  return (
    <AuthCard title={`Join ${inv.school}`} subtitle={`${inv.name}, you were invited as ${ROLE_LABEL[inv.role].toLowerCase()} (${inv.email}).`}>
      <form onSubmit={onSubmit} className="space-y-4">
        {inv.has_account ? (
          <p className="text-sm text-neutral-600">You already have an account with this email. Accepting adds this school to it; your password stays the same.</p>
        ) : (
          <>
            <Field label="Choose a password" id="password" type="password" autoComplete="new-password" minLength={10} required />
            <Field label="Repeat the password" id="confirm" type="password" autoComplete="new-password" minLength={10} required />
          </>
        )}
        <FormError message={error} />
        <SubmitButton busy={busy}>{inv.has_account ? 'Accept invitation' : 'Create account and sign in'}</SubmitButton>
      </form>
    </AuthCard>
  );
}
