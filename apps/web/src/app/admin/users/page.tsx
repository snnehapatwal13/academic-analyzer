'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40';

interface UserRow {
  user_id: number; name: string; email: string; role: string;
  user_status: string; membership_status: string; membership_id: number;
  locked: boolean; locked_until: string | null; last_login: string | null; failed_logins: number;
}

interface UserList { total: number; items: UserRow[] }

const ROLES = [
  ['', 'All roles'], ['teacher', 'Teachers'], ['school_admin', 'Admins'],
  ['student', 'Students'], ['parent', 'Parents'],
];

const ROLE_LABEL: Record<string, string> = {
  school_admin: 'Admin', teacher: 'Teacher', student: 'Student', parent: 'Parent',
};

function StatusBadge({ u }: { u: UserRow }) {
  if (u.locked) return <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-700">Locked</span>;
  if (u.membership_status === 'disabled') return <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-500">Disabled</span>;
  return <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs font-semibold text-green-700">Active</span>;
}

export default function UsersPage() {
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [resetLink, setResetLink] = useState<{ name: string; link: string } | null>(null);
  const qc = useQueryClient();
  const list = useQuery<UserList>({
    queryKey: ['admin', 'users', role, q, page],
    queryFn: () => api('GET', `/people/users?page=${page}&page_size=20${role ? `&role=${role}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: (p) => p,
  });

  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / 20));

  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Users &amp; roles</h1>
              <p className="text-xs text-neutral-500">Everyone who can log in. Unlock accounts, force a password reset or deactivate someone who has left.</p>
            </div>
          </div>

          {resetLink && (
            <div role="dialog" aria-label="Reset link" className="rounded-2xl border border-neutral-200 bg-white p-5 text-sm space-y-2">
              <p className="font-semibold">Password reset link for {resetLink.name}</p>
              <p className="text-neutral-600">Share this link with the user. It expires in 60 minutes and works once.</p>
              <code className="block break-all rounded bg-neutral-100 px-3 py-2 text-xs">{resetLink.link}</code>
              <button className={small} onClick={() => setResetLink(null)}>Close</button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <select aria-label="Role filter" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className={input}>
              {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input aria-label="Search users" placeholder="Search by name or email" value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }} className={`${input} w-64`} />
            <span className="ml-auto text-sm text-neutral-500">{list.data?.total ?? '—'} users</span>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-100">
                <tr className="text-xs uppercase text-neutral-500">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last login</th>
                  <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data?.items.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-neutral-500">No users match.</td></tr>
                )}
                {list.data?.items.map((u) => (
                  <UserRow key={`${u.user_id}-${u.role}`} u={u}
                    onDeactivate={() => api('POST', `/people/users/${u.user_id}/deactivate`).then(() => qc.invalidateQueries({ queryKey: ['admin', 'users'] }))}
                    onActivate={() => api('POST', `/people/users/${u.user_id}/activate`).then(() => qc.invalidateQueries({ queryKey: ['admin', 'users'] }))}
                    onUnlock={() => api('POST', `/people/users/${u.user_id}/unlock`).then(() => qc.invalidateQueries({ queryKey: ['admin', 'users'] }))}
                    onForceReset={() => api<{ link: string; token: string }>('POST', `/people/users/${u.user_id}/force-reset`)
                      .then((r) => setResetLink({ name: u.name, link: window.location.origin + r.link }))} />
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="flex items-center gap-3 text-sm">
              <button className={small} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button className={small} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </div>
      )}
    </RoleShell>
  );
}

function UserRow({ u, onDeactivate, onActivate, onUnlock, onForceReset }: {
  u: UserRow;
  onDeactivate: () => void; onActivate: () => void; onUnlock: () => void; onForceReset: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (label: string, fn: () => Promise<void> | void) => {
    setBusy(label);
    try { await fn(); } finally { setBusy(null); }
  };
  return (
    <tr className="border-t border-neutral-100">
      <td className="px-4 py-2 font-medium">{u.name}</td>
      <td className="px-4 py-2 text-neutral-600">{u.email}</td>
      <td className="px-4 py-2">{ROLE_LABEL[u.role] ?? u.role}</td>
      <td className="px-4 py-2"><StatusBadge u={u} /></td>
      <td className="px-4 py-2 text-neutral-500">{u.last_login ? new Date(u.last_login).toLocaleDateString() : '—'}</td>
      <td className="px-4 py-2">
        <div className="flex flex-wrap justify-end gap-1">
          {u.locked && (
            <button className={small} disabled={busy === 'unlock'} onClick={() => act('unlock', onUnlock)}>
              {busy === 'unlock' ? '…' : 'Unlock'}
            </button>
          )}
          {u.membership_status === 'active' && !u.locked ? (
            <button className={small} disabled={busy === 'deactivate'} onClick={() => act('deactivate', onDeactivate)}>
              {busy === 'deactivate' ? '…' : 'Deactivate'}
            </button>
          ) : u.membership_status === 'disabled' ? (
            <button className={primary} disabled={busy === 'activate'} onClick={() => act('activate', onActivate)}>
              {busy === 'activate' ? '…' : 'Activate'}
            </button>
          ) : null}
          <button className={small} disabled={busy === 'reset'} onClick={() => act('reset', onForceReset)}>
            {busy === 'reset' ? '…' : 'Reset password'}
          </button>
        </div>
      </td>
    </tr>
  );
}
