'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthCard, { Field, FormError, SubmitButton } from '@/components/AuthCard';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get('password') !== form.get('confirm')) return setError(t('auth.passwordsDiffer'));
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
    <AuthCard title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label={t('auth.reset.new')} id="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label={t('auth.repeatPassword')} id="confirm" type="password" autoComplete="new-password" minLength={10} required />
        <FormError message={error} />
        <SubmitButton busy={busy}>{t('auth.reset.submit')}</SubmitButton>
      </form>
    </AuthCard>
  );
}
