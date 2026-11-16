'use client';

import { useState } from 'react';
import AuthCard, { Field, FormError, Link, SubmitButton } from '@/components/AuthCard';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';

export default function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/auth/forgot-password', { email: String(new FormData(e.currentTarget).get('email')) });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <AuthCard
      title={t('auth.forgot.title')}
      subtitle={t('auth.forgot.subtitle')}
      footer={
        <Link href="/login" className="underline">
          {t('auth.forgot.back')}
        </Link>
      }
    >
      {done ? (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {t('auth.forgot.done')}
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label={t('auth.email')} id="email" type="email" autoComplete="username" required />
          <FormError message={error} />
          <SubmitButton busy={busy}>{t('auth.forgot.send')}</SubmitButton>
        </form>
      )}
    </AuthCard>
  );
}
