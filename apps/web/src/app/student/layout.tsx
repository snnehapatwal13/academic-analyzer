'use client';

import { t } from '@/lib/i18n';
import AppFrame from '@/components/AppFrame';
import RoleShell from '@/components/RoleShell';

const NAV = [
  { href: '/student', label: t('nav.student.report'), hint: t('nav.student.report.hint'), icon: 'home' },
  { href: '/student/plan', label: t('nav.student.plan'), hint: t('nav.student.plan.hint'), icon: 'book' },
  { href: '/student/progress', label: t('nav.student.progress'), hint: t('nav.student.progress.hint'), icon: 'trend' },
  { href: '/student/request', label: t('nav.student.request'), hint: t('nav.student.request.hint'), icon: 'inbox' },
  { href: '/student/what-if', label: t('nav.student.whatIf'), hint: t('nav.student.whatIf.hint'), icon: 'sliders' },
  { href: '/student/help', label: t('nav.student.help'), hint: t('nav.student.help.hint'), icon: 'help' },
];

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['student']} title="My academics" wide frame={false}>
      {() => <AppFrame nav={NAV} navLabel="Student pages" ariaLabel="Student menu"><div className="mx-auto max-w-7xl">{children}</div></AppFrame>}
    </RoleShell>
  );
}
