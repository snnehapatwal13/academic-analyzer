'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Me, ROLE_HOME, ROLE_LABEL, Role, useMe, useSession } from '@/lib/auth';
import AppFrame, { NavItem, SidebarCtx } from '@/components/AppFrame';
import Icon from '@/components/Icon';
import NotificationBell from '@/components/NotificationBell';
import ThemePicker from '@/components/ThemePicker';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';

const adminNav = (): NavItem[] => [
  { href: '/admin', label: t('nav.admin.home'), icon: 'home' },
  { href: '#setup', label: t('nav.admin.group.setup'), icon: 'building', sub: [
    { href: '/admin/setup', label: t('nav.admin.setupOverview') },
    { href: '/admin/academics', label: t('nav.admin.academics') },
    { href: '/admin/curriculum', label: t('nav.admin.curriculum') },
    { href: '/admin/assessments', label: t('nav.admin.assessments') },
    { href: '/admin/settings', label: t('nav.admin.settings') },
  ] },
  { href: '#people', label: t('nav.admin.group.people'), icon: 'users', sub: [
    { href: '/admin/students', label: t('nav.admin.students') },
    { href: '/admin/invitations', label: t('nav.admin.invitations') },
    { href: '/admin/requests', label: t('nav.admin.requests') },
  ] },
  { href: '/admin/teachers', label: t('nav.admin.teachers'), icon: 'users' },
  { href: '/admin/users', label: t('nav.admin.users'), icon: 'users' },
  { href: '/admin/analytics', label: t('nav.admin.analytics'), icon: 'chart' },
  { href: '/admin/jobs', label: t('nav.admin.jobs'), icon: 'refresh' },
];
const platformNav = (): NavItem[] => [{ href: '/platform', label: t('nav.platform.schools'), icon: 'building' }];
const defaultNav = (role: Role): NavItem[] | undefined => (role === 'school_admin' ? adminNav() : role === 'super_admin' ? platformNav() : undefined);

/** Type to find a page in the menu and jump to it. */
function NavSearch({ items }: { items: NavItem[] }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const flat = items.flatMap((i) => (i.sub ? i.sub.map((c) => ({ href: c.href, label: c.label, group: i.label })) : [{ href: i.href, label: i.label, group: '' }]));
  const hits = q.trim() ? flat.filter((f) => `${f.group} ${f.label}`.toLowerCase().includes(q.trim().toLowerCase())) : [];
  const go = (href: string) => { setQ(''); setOpen(false); router.push(href); };
  return (
    <div className="relative ml-3 hidden w-72 md:block" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <input
        type="search"
        aria-label={t('shell.searchLabel')}
        placeholder={t('shell.search')}
        value={q}
        autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) go(hits[0].href); if (e.key === 'Escape') setOpen(false); }}
        className="h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm placeholder:text-neutral-400"
      />
      {open && q.trim() && (
        <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 text-sm shadow-lg">
          {hits.length === 0 ? <li className="px-3 py-2 text-xs text-neutral-500">{t('shell.noResults')}</li> : hits.map((h) => (
            <li key={h.href}>
              <button type="button" onClick={() => go(h.href)} className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-neutral-50">
                <span>{h.label}</span>
                {h.group && <span className="text-[11px] text-neutral-400">{h.group}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The school's current academic year, shown at the top right of every staff page. */
function AcademicYearBadge() {
  const years = useQuery<{ label: string; is_current: boolean }[]>({ queryKey: ['academics', 'years'], queryFn: () => api('GET', '/academics/years'), retry: false });
  const cur = Array.isArray(years.data) ? years.data.find((y) => y.is_current) ?? years.data[0] : undefined;
  if (!cur) return null;
  return (
    <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs text-neutral-500 sm:inline-flex" title={t('shell.academicYear')}>
      {t('shell.academicYear')}
      <strong className="font-semibold text-[var(--theme-primary)]">{cur.label}</strong>
    </span>
  );
}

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
  // admin and owner screens use a slim icon rail; the menu button widens it and the choice is remembered
  const [rail, setRail] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem('rail') === 'rail') setRail(true); } catch { /* storage unavailable */ }
  }, []);
  const hasRail = frame && defaultNav(data?.role ?? 'student') !== undefined;
  function toggleMenu() {
    if (hasRail && typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
      setRail(!rail);
      try { localStorage.setItem('rail', rail ? 'wide' : 'rail'); } catch { /* storage unavailable */ }
    } else setNavOpen(!navOpen);
  }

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
    <SidebarCtx.Provider value={{ open: navOpen, setOpen: setNavOpen, rail: hasRail && rail, widen: () => { setRail(false); try { localStorage.setItem('rail', 'wide'); } catch { /* storage unavailable */ } } }}>
      <div className="app-shell" data-rail={hasRail && rail}>
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-neutral-900 focus:px-3 focus:py-1.5 focus:text-sm focus:font-semibold focus:text-white">
          {t('shell.skip')}
        </a>
        <header className="app-header pr-3" aria-label={t('shell.header')}>
          <div className="app-brand">
            <span className="app-brand-mark" aria-label={t('app.name')} role="img">A</span>
            <span className="hidden truncate text-sm font-semibold sm:inline">{t('app.name')}</span>
          </div>
          <button type="button" className={`ml-2 grid h-8 w-8 place-items-center rounded-full hover:bg-neutral-100 ${hasRail ? '' : 'md:hidden'}`} aria-label={t('shell.openMenu')} aria-expanded={hasRail ? !rail : navOpen} onClick={toggleMenu}>
            <Icon name="menu" className="h-5 w-5" />
          </button>
          {hasRail && <NavSearch items={defaultNav(data.role) ?? []} />}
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
            {(data.role === 'school_admin' || data.role === 'teacher') && data.school_id !== null && <AcademicYearBadge />}
            <div id="header-slot" className="flex items-center gap-2" />
            {data.school_id !== null && <NotificationBell />}
            <ThemePicker />
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--tc-tint)] text-sm font-semibold text-[var(--theme-primary)]" aria-hidden="true">{data.user.name.trim().charAt(0).toUpperCase()}</span>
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
