'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Me, ROLE_HOME, ROLE_LABEL, Role, useMe, useSession } from '@/lib/auth';
import NotificationBell from '@/components/NotificationBell';
import { t } from '@/lib/i18n';

/**
 * Wraps every signed-in area. Sends signed-out visitors to /login and people who wandered into another role's area back
 * to their own home. The server enforces access too; this only keeps the screens tidy.
 */
export default function RoleShell({ allow, title, wide = false, children }: { allow: Role[]; title: string; wide?: boolean; children: (me: Me) => React.ReactNode }) {
  const router = useRouter();
  const me = useMe();
  const session = useSession();
  const data = me.data;

  useEffect(() => {
    if (me.isLoading) return;
    if (!data) router.replace('/login');
    else if (!allow.includes(data.role)) router.replace(ROLE_HOME[data.role]);
  }, [me.isLoading, data, allow, router]);

  if (me.isLoading || !data || !allow.includes(data.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50" role="status" aria-label={t('shell.loadingLabel')}>
        <div className="flex flex-col items-center gap-3 text-neutral-500">
          <svg className="h-8 w-8 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
          <p className="text-sm">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  async function signOut() {
    await session.logout();
    router.replace('/login');
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-neutral-900 focus:px-3 focus:py-1.5 focus:text-sm focus:font-semibold focus:text-white">
        {t('shell.skip')}
      </a>
      <header className="border-b border-neutral-200 bg-white px-4 py-3" aria-label={t('shell.header')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-neutral-900 text-sm font-bold text-white" aria-label={t('app.name')} role="img">A</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{title}</p>
            <p className="truncate text-xs text-neutral-500">{data.school ?? t('shell.allSchools')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {data.memberships.length > 1 && (
              <select
                aria-label={t('shell.switchSchool')}
                value={data.school_id ?? ''}
                onChange={(e) => session.switchSchool(Number(e.target.value)).then((m) => router.replace(ROLE_HOME[m.role]))}
                className="rounded-lg border border-neutral-300 px-2 py-1 text-xs"
              >
                {data.memberships.map((m) => (
                  <option key={`${m.school_id}-${m.role}`} value={m.school_id}>
                    {m.school} · {ROLE_LABEL[m.role]}
                  </option>
                ))}
              </select>
            )}
            {data.acting_as_owner && (
              <button
                onClick={() => session.switchSchool(null).then((m) => router.replace(ROLE_HOME[m.role]))}
                className="rounded-lg border border-neutral-300 px-2 py-1 text-xs font-semibold hover:bg-neutral-100"
              >
                {t('shell.backToSchools')}
              </button>
            )}
            {data.school_id !== null && <NotificationBell />}
            <div className="text-right">
              <p className="max-w-[140px] truncate text-sm font-medium">{data.user.name}</p>
              <p className="text-xs text-neutral-500">{ROLE_LABEL[data.role]}</p>
            </div>
            <button onClick={signOut} className="shrink-0 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-100">
              {t('shell.signOut')}
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" className={`mx-auto px-4 py-5 sm:px-6 sm:py-6 ${wide ? 'max-w-7xl' : 'max-w-4xl'}`}>{children(data)}</main>
    </div>
  );
}

export function ComingSoon({ items }: { items: string[] }) {
  return (
    <section className="rounded-2xl border border-dashed border-neutral-300 bg-white p-6">
      <h2 className="text-sm font-semibold">{t('shell.comingNext')}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-neutral-600">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </section>
  );
}
