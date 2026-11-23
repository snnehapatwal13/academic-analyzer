'use client';

import Link from 'next/link';
import RequestsInbox from '@/components/RequestsInbox';
import RoleShell from '@/components/RoleShell';

export default function AdminRequests() {
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Student requests</h1>
              <p className="text-xs text-neutral-500">Requests for help from students and parents. Approve or decline them.</p>
            </div>
          </div>
          <p className="text-sm text-neutral-600">Requests for help or a short topic test from students and parents across the school.</p>
          <RequestsInbox />
        </div>
      )}
    </RoleShell>
  );
}
