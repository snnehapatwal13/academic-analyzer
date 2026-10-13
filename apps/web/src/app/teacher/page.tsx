'use client';

import RoleShell, { ComingSoon } from '@/components/RoleShell';

export default function TeacherHome() {
  return (
    <RoleShell allow={['teacher']} title="Teacher">
      {(me) => (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold">Welcome, {me.user.name}</h1>
          <ComingSoon items={['Class dashboard, risk queue and topic heatmap (M6)', 'Marks entry and publishing (M4)', 'Interventions and reassessments (M6)']} />
        </div>
      )}
    </RoleShell>
  );
}
