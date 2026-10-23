'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChildProvider, useChild } from '@/components/parent/ChildContext';
import RoleShell from '@/components/RoleShell';

const sel = 'rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm';
const NAV = [
  { href: '/parent', label: "Child's report" },
  { href: '/parent/plan', label: 'What to do next' },
  { href: '/parent/progress', label: 'Progress' },
  { href: '/parent/request', label: 'Send a request' },
];

function ParentSidebar() {
  const { children, child, setChild } = useChild();
  const path = usePathname();
  const active = (href: string) => (href === '/parent' ? path === '/parent' : path.startsWith(href));
  return (
    <aside className="md:w-48 md:shrink-0" aria-label="Parent workspace">
      <div className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3">
        {children.length === 0 ? (
          <p className="text-sm text-neutral-600">No children linked yet. Ask the school to link your account.</p>
        ) : (
          <label className="block text-xs font-semibold uppercase text-neutral-500">
            Child
            <select aria-label="Child" className={`${sel} mt-1 font-normal normal-case`} value={child?.id ?? ''} onChange={(e) => setChild(Number(e.target.value))}>
              {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {children.length > 0 && (
        <nav className="mt-3 flex gap-1 overflow-x-auto md:flex-col" aria-label="Parent pages">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active(n.href) ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </aside>
  );
}

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['parent']} title="Parent view">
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
