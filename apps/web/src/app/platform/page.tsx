'use client';

import RoleShell, { ComingSoon } from '@/components/RoleShell';

export default function PlatformHome() {
  return (
    <RoleShell allow={['super_admin']} title="Platform">
      {() => <ComingSoon items={['Create schools and clone board templates (M2)']} />}
    </RoleShell>
  );
}
