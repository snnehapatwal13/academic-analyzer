'use client';

import RoleShell, { ComingSoon } from '@/components/RoleShell';

export default function ParentHome() {
  return (
    <RoleShell allow={['parent']} title="Parent">
      {(me) => (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold">Welcome, {me.user.name}</h1>
          <p className="text-sm text-neutral-600">
            Your children: {me.children.length ? me.children.map((c) => c.name).join(', ') : 'none linked yet. Ask the school to link your account.'}
          </p>
          <ComingSoon items={['Your child’s report and plan, read-only (M7)']} />
        </div>
      )}
    </RoleShell>
  );
}
