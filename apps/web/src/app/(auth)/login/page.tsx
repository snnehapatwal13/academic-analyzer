'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthCard, { Field, FormError, Link, SubmitButton } from '@/components/AuthCard';
import { ROLE_HOME, useSession } from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const session = useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const me = await session.login(String(form.get('email')), String(form.get('password')));
      router.replace(ROLE_HOME[me.role]);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Use the email your school invited."
      footer={
        <Link href="/forgot-password" className="underline">
          Forgot your password?
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" id="email" type="email" autoComplete="username" required />
        <Field label="Password" id="password" type="password" autoComplete="current-password" required />
        <FormError message={error} />
        <SubmitButton busy={busy}>Sign in</SubmitButton>
      </form>
    </AuthCard>
  );
}
