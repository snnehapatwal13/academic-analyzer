'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthCard, { Field, FormError, Link, SubmitButton } from '@/components/AuthCard';
import { ROLE_HOME, useSession } from '@/lib/auth';
import { t } from '@/lib/i18n';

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
      title={t('auth.signIn')}
      subtitle={t('auth.signIn.subtitle')}
      footer={
        <Link href="/forgot-password" className="underline">
          {t('auth.signIn.forgot')}
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label={t('auth.email')} id="email" type="email" autoComplete="username" required />
        <Field label={t('auth.password')} id="password" type="password" autoComplete="current-password" required />
        <FormError message={error} />
        <SubmitButton busy={busy}>{t('auth.signIn')}</SubmitButton>
      </form>
    </AuthCard>
  );
}
