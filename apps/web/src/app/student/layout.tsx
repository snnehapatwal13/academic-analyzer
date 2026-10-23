'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import RoleShell from '@/components/RoleShell';

const NAV = [
  { href: '/student', label: 'My report' },
  { href: '/student/plan', label: 'What to do next' },
  { href: '/student/progress', label: 'My progress' },
  { href: '/student/what-if', label: 'What-if' },
  { href: '/student/help', label: 'Help' },
];

function StudentNav() {
  const path = usePathname();
  const active = (href: string) => (href === '/student' ? path === '/student' : path.startsWith(href));
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Student pages">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={active(n.href) ? 'page' : undefined}
          className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active(n.href) ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['student']} title="My academics">
      {() => (
        <div className="flex flex-col gap-6 md:flex-row">
          <aside className="md:w-44 md:shrink-0">
            <div className="rounded-2xl border border-neutral-200 bg-white p-2">
              <StudentNav />
            </div>
          </aside>
          <section className="min-w-0 flex-1">{children}</section>
        </div>
      )}
    </RoleShell>
  );
}
