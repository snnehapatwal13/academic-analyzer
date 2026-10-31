'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import RoleShell from '@/components/RoleShell';

const NAV = [
  { href: '/student', label: 'My report', hint: 'Your scores, risk level, and priority topics' },
  { href: '/student/plan', label: 'What to study', hint: 'Recommended topics to practise' },
  { href: '/student/progress', label: 'My progress', hint: 'How your scores have changed over time' },
  { href: '/student/request', label: 'Ask for help', hint: 'Ask your teacher for help with a topic or a short topic test' },
  { href: '/student/what-if', label: 'Grade simulator', hint: 'See how improving a topic could change your predicted grade' },
  { href: '/student/help', label: '? Help', hint: 'Explanations of terms and how the system works' },
];

function StudentNav() {
  const path = usePathname();
  const active = (href: string) => (href === '/student' ? path === '/student' : path.startsWith(href));
  return (
    <nav className="relative flex gap-1 overflow-x-auto md:flex-col" aria-label="Student pages">
      <div className="pointer-events-none absolute right-0 top-0 h-full w-6 bg-gradient-to-l from-white md:hidden" aria-hidden />
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          title={n.hint}
          aria-current={active(n.href) ? 'page' : undefined}
          className={`group flex shrink-0 flex-col rounded-lg px-3 py-2 text-sm font-medium md:shrink ${active(n.href) ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}
        >
          <span className="whitespace-nowrap">{n.label}</span>
          {n.hint && <span className={`mt-0.5 hidden text-xs font-normal leading-tight md:block ${active(n.href) ? 'text-neutral-300' : 'text-neutral-400'}`}>{n.hint}</span>}
        </Link>
      ))}
    </nav>
  );
}

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['student']} title="My academics" wide>
      {() => (
        <div className="flex flex-col gap-6 md:flex-row">
          <aside className="md:w-48 md:shrink-0">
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
