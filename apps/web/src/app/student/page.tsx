'use client';

import RoleShell, { ComingSoon } from '@/components/RoleShell';

export default function StudentHome() {
  return (
    <RoleShell allow={['student']} title="My academics">
      {(me) => (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold">Hello, {me.user.name}</h1>
          <ComingSoon items={['Your report with predicted ranges (M7)', 'What to do next, progress, ask for help (M7)']} />
        </div>
      )}
    </RoleShell>
  );
}
