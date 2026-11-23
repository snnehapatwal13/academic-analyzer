'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Me, ROLE_HOME, ROLE_LABEL, Role, useMe, useSession } from '@/lib/auth';
import AppFrame, { NavItem, SidebarCtx } from '@/components/AppFrame';
import Icon from '@/components/Icon';
import NotificationBell from '@/components/NotificationBell';
import ThemePicker from '@/components/ThemePicker';
import { t } from '@/lib/i18n';

const adminNav = (): NavItem[] => [
  { href: '/admin', label: t('nav.admin.home'), icon: 'home' },
  { href: '/admin/academics', label: t('nav.admin.academics'), icon: 'building' },
  { href: '/admin/curriculum', label: t('nav.admin.curriculum'), icon: 'book' },
  { href: '/admin/assessments', label: t('nav.admin.assessments'), icon: 'edit' },
  { href: '/admin/students', label: t('nav.admin.students'), icon: 'users' },
  { href: '/admin/teachers', label: t('nav.admin.teachers'), icon: 'users' },
  { href: '/admin/users', label: t('nav.admin.users'), icon: 'users' },
  { href: '/admin/invitations', label: t('nav.admin.invitations'), icon: 'inbox' },
  { href: '/admin/analytics', label: t('nav.admin.analytics'), icon: 'chart' },
  { href: '/admin/requests', label: t('nav.admin.requests'), icon: 'inbox' },
  { href: '/admin/jobs', label: t('nav.admin.jobs'), icon: 'refresh' },
  { href: '/admin/settings', label: t('nav.admin.settings'), icon: 'settings' },
];
const platformNav = (): NavItem[] => [{ href: '/platform', label: t('nav.platform.schools'), icon: 'building' }];
const defaultNav = (role: Role): NavItem[] | undefined => (role === 'school_admin' ? adminNav() : role === 'super_admin' ? platformNav() : undefined);

/**
 * Wraps every signed-in area. Sends signed-out visitors to /login and people who wandered into another role's area back
 * to their own home. The server enforces access too; this only keeps the screens tidy.
 *
 * It draws the frame (header, theme picker, sidebar, page area). A role that needs its own sidebar content (class picker, child picker)
 * passes `frame={false}` and draws an <AppFrame> itself; everyone else gets the default menu for their role.
 */
export default function RoleShell({ allow, title, wide = false, frame = true, children }: { allow: Role[]; title: string; wide?: boolean; frame?: boolean; children: (me: Me) => React.ReactNode }) {
  const router = useRouter();
  const me = useMe();
  const session = useSession();
  const data = me.data;
  const [navOpen, setNavOpen] = useState(false);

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

  const body = children(data);
  return (
    <SidebarCtx.Provider value={{ open: navOpen, setOpen: setNavOpen }}>
      <div className="app-shell">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-neutral-900 focus:px-3 focus:py-1.5 focus:text-sm focus:font-semibold focus:text-white">
          {t('shell.skip')}
        </a>
        <header className="app-header pr-3" aria-label={t('shell.header')}>
          <div className="app-brand">
            <span className="app-brand-mark" aria-label={t('app.name')} role="img">A</span>
            <span className="hidden truncate text-sm font-semibold sm:inline">{t('app.name')}</span>
          </div>
          <button type="button" className="ml-2 grid h-8 w-8 place-items-center rounded-full hover:bg-neutral-100 md:hidden" aria-label={t('shell.openMenu')} aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)}>
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <div className="ml-3 min-w-0 flex-1">
            <p className="truncate text-[17px] font-semibold leading-tight">{title}</p>
            <p className="truncate text-xs text-neutral-500">{data.school ?? t('shell.allSchools')}</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {data.memberships.length > 1 && (
              <select
                aria-label={t('shell.switchSchool')}
                value={data.school_id ?? ''}
                onChange={(e) => session.switchSchool(Number(e.target.value)).then((m) => router.replace(ROLE_HOME[m.role]))}
                className="hidden max-w-[200px] rounded-lg border border-neutral-300 px-2 py-1 text-xs sm:block"
              >
                {data.memberships.map((m) => (
                  <option key={`${m.school_id}-${m.role}`} value={m.school_id}>
                    {m.school} · {ROLE_LABEL[m.role]}
                  </option>
                ))}
              </select>
            )}
            {data.acting_as_owner && (
              <button onClick={() => session.switchSchool(null).then((m) => router.replace(ROLE_HOME[m.role]))} className="btn_border">
                {t('shell.backToSchools')}
              </button>
            )}
            <div id="header-slot" className="flex items-center gap-2" />
            {data.school_id !== null && <NotificationBell />}
            <ThemePicker />
            <div className="hidden text-right sm:block">
              <p className="max-w-[140px] truncate text-[13px] font-medium leading-tight">{data.user.name}</p>
              <p className="text-xs text-neutral-500">{ROLE_LABEL[data.role]}</p>
            </div>
            <button onClick={signOut} className="btn_border shrink-0">
              {t('shell.signOut')}
            </button>
          </div>
        </header>
        {frame ? (
          <AppFrame nav={defaultNav(data.role)} navLabel={t('shell.pages')} ariaLabel={t('shell.menu')}>
            <div id="main-content" className={`mx-auto ${wide ? 'max-w-7xl' : 'max-w-4xl'}`}>{body}</div>
          </AppFrame>
        ) : (
          <main id="main-content" className="flex flex-1 flex-col min-h-0">{body}</main>
        )}
      </div>
    </SidebarCtx.Provider>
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
