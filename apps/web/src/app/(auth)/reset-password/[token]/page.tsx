'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthCard, { Field, FormError, SubmitButton } from '@/components/AuthCard';
import { api } from '@/lib/api';

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get('password') !== form.get('confirm')) return setError('The two passwords do not match.');
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/auth/reset-password', { token, password: String(form.get('password')) });
      router.replace('/login?reset=1');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" subtitle="Use at least 10 characters. You will be signed out on every device.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="New password" id="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label="Repeat the password" id="confirm" type="password" autoComplete="new-password" minLength={10} required />
        <FormError message={error} />
        <SubmitButton busy={busy}>Change password</SubmitButton>
      </form>
    </AuthCard>
  );
}
