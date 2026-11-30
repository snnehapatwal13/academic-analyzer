'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import InviteUser from '@/components/admin/InviteUser';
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
  if (u.locked) return <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">Locked</span>;
  if (u.membership_status === 'disabled') return <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-500">Disabled</span>;
  return <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">Active</span>;
}

export default function UsersPage() {
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [resetLink, setResetLink] = useState<{ name: string; link: string } | null>(null);
  const [inviting, setInviting] = useState(false);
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
            <button type="button" onClick={() => setInviting(!inviting)} className="ml-auto rounded-lg bg-[var(--theme-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">+ Invite user</button>
          </div>
          {inviting && <InviteUser onDone={() => setInviting(false)} />}

          {resetLink && (
            <div role="dialog" aria-label="Reset link" className="rounded-2xl border border-neutral-200 bg-white p-5 text-sm space-y-2">
              <p className="font-semibold">Password reset link for {resetLink.name}</p>
              <p className="text-neutral-600">Share this link with the user. It expires in 60 minutes and works once.</p>
              <code className="block break-all rounded bg-neutral-100 px-3 py-2 text-xs">{resetLink.link}</code>
              <button className={small} onClick={() => setResetLink(null)}>Close</button>
            </div>
          )}

          <section className="rounded-2xl border border-neutral-200 bg-white p-6">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold">Users{list.data ? ` (${list.data.total})` : ''}</h2>
              <select aria-label="Role filter" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className={input}>
                {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <input aria-label="Search users" placeholder="Search by name or email" value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1); }} className={`${input} ml-auto w-64`} />
            </div>

            <table className="mt-4 w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase text-neutral-500">
                  <th className="py-2 pr-3">Name</th>
                  <th className="pr-3">Email</th>
                  <th className="pr-3">Role</th>
                  <th className="pr-3">Status</th>
                  <th className="pr-3">Last login</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data?.items.length === 0 && (
                  <tr><td colSpan={6} className="py-6 text-center text-sm text-neutral-500">No users match.</td></tr>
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

            {list.data && list.data.total > 0 && (
              <div className="mt-4 flex items-center justify-end gap-3 text-sm">
                <span className="text-neutral-600">{(page - 1) * 20 + 1}–{Math.min(page * 20, list.data.total)} of {list.data.total}</span>
                <button className={small} aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Previous</button>
                <button className={small} aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
              </div>
            )}
          </section>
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
      <td className="py-2 pr-3">
        <span className="flex items-center gap-2.5 font-medium">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--theme-primary)]/30 bg-[var(--tc-tint)] text-xs font-semibold text-[var(--theme-primary)]" aria-hidden="true">{u.name.trim().charAt(0).toUpperCase()}</span>
          {u.name}
        </span>
      </td>
      <td className="pr-3 text-neutral-600">{u.email}</td>
      <td className="pr-3"><span className="rounded-full bg-[var(--tc-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--theme-primary)]">{ROLE_LABEL[u.role] ?? u.role}</span></td>
      <td className="pr-3"><StatusBadge u={u} /></td>
      <td className="pr-3 text-neutral-500">{u.last_login ? new Date(u.last_login).toLocaleDateString() : '—'}</td>
      <td>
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
