'use client';

import { useState } from 'react';
import Link from 'next/link';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

const ROLES = [
  ['teacher', 'Teacher'],
  ['school_admin', 'School admin'],
];

function InviteForm() {
  const [role, setRole] = useState('teacher');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMsg(null);
    try {
      await api('POST', '/auth/invite', {
        email: f.get('email'),
        name: f.get('name'),
        role,
        student_id: null,
      });
      setMsg({ ok: true, text: `Invitation sent to ${f.get('email')}. The link works once and expires in 7 days.` });
      (e.target as HTMLFormElement).reset();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  const input = 'mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal';
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6">
      <h2 className="text-sm font-semibold">Invite a teacher or administrator</h2>
      <p className="mt-1 text-sm text-neutral-600">They get an email with a link to set their own password. Student and parent logins are managed on the Students page.</p>
      <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Name
          <input name="name" required className={input} />
        </label>
        <label className="text-sm font-medium">
          Email
          <input name="email" type="email" required className={input} />
        </label>
        <label className="text-sm font-medium">
          Role
          <select value={role} onChange={(e) => setRole(e.target.value)} className={input}>
            {ROLES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2">
          {msg && (
            <p role={msg.ok ? 'status' : 'alert'} className={`mb-3 rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
              {msg.text}
            </p>
          )}
          <button disabled={busy} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? 'Sending…' : 'Send invitation'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default function AdminHome() {
  return (
    <RoleShell allow={['school_admin']} title="School admin">
      {(me) => (
        <div className="space-y-5">
          <h1 className="text-xl font-semibold">Welcome, {me.user.name}</h1>
          <section className="rounded-2xl border border-neutral-200 bg-white p-6">
            <h2 className="text-sm font-semibold">Set up your school</h2>
            <ul className="mt-2 space-y-1 text-sm">
              <li>
                <Link href="/admin/academics" className="font-medium text-neutral-900 underline">
                  Academic years, classes and sections
                </Link>
              </li>
              <li>
                <Link href="/admin/curriculum" className="font-medium text-neutral-900 underline">
                  Subjects, domains, topics and exam weights
                </Link>
              </li>
              <li>
                <Link href="/admin/students" className="font-medium text-neutral-900 underline">
                  Students (add one by one or import a CSV file)
                </Link>
              </li>
              <li>
                <Link href="/admin/invitations" className="font-medium text-neutral-900 underline">
                  Invite many students and parents at once (CSV)
                </Link>
              </li>
              <li>
                <Link href="/admin/teachers" className="font-medium text-neutral-900 underline">
                  Teachers and their class assignments
                </Link>
              </li>
              <li>
                <Link href="/admin/assessments" className="font-medium text-neutral-900 underline">
                  Assessments (create and tag topics with marks)
                </Link>
              </li>
              <li>
                <Link href="/admin/settings" className="font-medium text-neutral-900 underline">
                  Rules and settings (thresholds, assessment types, targets, history)
                </Link>
              </li>
              <li>
                <Link href="/admin/users" className="font-medium text-neutral-900 underline">
                  Users &amp; roles (deactivate, unlock, force password reset)
                </Link>
              </li>
              <li>
                <Link href="/admin/jobs" className="font-medium text-neutral-900 underline">
                  Jobs, ERP sync &amp; audit log
                </Link>
              </li>
              <li>
                <Link href="/admin/analytics" className="font-medium text-neutral-900 underline">
                  School analytics (risk by class, weakest topics)
                </Link>
              </li>
            </ul>
          </section>
          <InviteForm />
        </div>
      )}
    </RoleShell>
  );
}
