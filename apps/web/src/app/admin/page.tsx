'use client';

import Overview from '@/components/admin/Overview';
import RoleShell from '@/components/RoleShell';

export default function AdminHome() {
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {(me) => (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold">Welcome, {me.user.name.split(' ')[0]}</h1>
            <p className="mt-1 text-sm text-neutral-500">You are the school administrator for <strong>{me.school}</strong>.</p>
          </div>
          <Overview />
        </div>
      )}
    </RoleShell>
  );
}
