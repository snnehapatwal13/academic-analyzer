'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChildProvider, useChild } from '@/components/parent/ChildContext';
import RoleShell from '@/components/RoleShell';

const sel = 'rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm';
const NAV = [
  { href: '/parent', label: 'Report', hint: "Your child's current scores, risk level and priority topics" },
  { href: '/parent/plan', label: 'Study plan', hint: 'Topics the school recommends your child practises' },
  { href: '/parent/progress', label: 'Progress', hint: 'How scores have changed over time' },
  { href: '/parent/request', label: 'Request support', hint: 'Ask the school to assign extra practice or a reassessment for a topic' },
];

function ParentSidebar() {
  const { children, child, setChild } = useChild();
  const path = usePathname();
  const active = (href: string) => (href === '/parent' ? path === '/parent' : path.startsWith(href));
  return (
    <aside className="md:w-52 md:shrink-0" aria-label="Parent workspace">
      <div className="rounded-2xl border border-neutral-200 bg-white p-3">
        {children.length === 0 ? (
          <div className="space-y-2 py-2">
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
      {children.length > 0 && (
        <nav className="relative mt-2 flex gap-1 overflow-x-auto md:flex-col" aria-label="Parent pages">
          <div className="pointer-events-none absolute right-0 top-0 h-full w-6 bg-gradient-to-l from-neutral-50 md:hidden" aria-hidden />
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} title={n.hint} aria-current={active(n.href) ? 'page' : undefined}
              className={`group flex shrink-0 flex-col rounded-lg px-3 py-2 text-sm font-medium md:shrink ${active(n.href) ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}>
              <span className="whitespace-nowrap">{n.label}</span>
              {n.hint && <span className={`mt-0.5 hidden text-xs font-normal leading-tight md:block ${active(n.href) ? 'text-neutral-300' : 'text-neutral-400'}`}>{n.hint}</span>}
            </Link>
          ))}
        </nav>
      )}
    </aside>
  );
}

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['parent']} title="Parent view" wide>
      {(me) => (
        <ChildProvider items={me.children}>
          <div className="flex flex-col gap-6 md:flex-row">
            <ParentSidebar />
            <section className="min-w-0 flex-1">{children}</section>
          </div>
        </ChildProvider>
      )}
    </RoleShell>
  );
}
