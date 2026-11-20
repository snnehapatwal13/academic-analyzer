'use client';

import { ChildProvider, useChild } from '@/components/parent/ChildContext';
import { t } from '@/lib/i18n';
import AppFrame from '@/components/AppFrame';
import RoleShell from '@/components/RoleShell';

const sel = 'rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm';
const NAV = [
  { href: '/parent', label: t('nav.parent.report'), hint: t('nav.parent.report.hint'), icon: 'home' },
  { href: '/parent/plan', label: t('nav.parent.plan'), hint: t('nav.parent.plan.hint'), icon: 'book' },
  { href: '/parent/progress', label: t('nav.parent.progress'), hint: t('nav.parent.progress.hint'), icon: 'trend' },
  { href: '/parent/request', label: t('nav.parent.request'), hint: t('nav.parent.request.hint'), icon: 'inbox' },
];

function ParentFrame({ children: page }: { children: React.ReactNode }) {
  const { children, child, setChild } = useChild();
  const top = (
    <div className="sidebar-card" aria-label="Parent workspace">
      {children.length === 0 ? (
        <div className="space-y-2 py-1">
          <p className="text-sm font-medium text-neutral-700">No students linked</p>
          <p className="text-xs text-neutral-500">Your account is not yet linked to a student. Contact your school administrator and ask them to link your account.</p>
        </div>
      ) : (
        <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Viewing
          <select aria-label="Select child" className={`${sel} mt-1 w-full font-normal normal-case`} value={child?.id ?? ''} onChange={(e) => setChild(Number(e.target.value))}>
            {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
    </div>
  );
  return <AppFrame top={top} nav={children.length > 0 ? NAV : undefined} navLabel="Parent pages" ariaLabel="Parent workspace"><div className="mx-auto max-w-7xl">{page}</div></AppFrame>;
}

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['parent']} title="Parent view" wide frame={false}>
      {(me) => (
        <ChildProvider items={me.children}>
          <ParentFrame>{children}</ParentFrame>
        </ChildProvider>
      )}
    </RoleShell>
  );
}
