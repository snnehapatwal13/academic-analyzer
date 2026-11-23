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

const SETUP_STEPS = [
  {
    step: '1',
    href: '/admin/academics',
    label: 'Set up academic years, classes & sections',
    desc: 'Create the current academic year, add classes (e.g. Class 10) and their sections (A, B, C).',
  },
  {
    step: '2',
    href: '/admin/curriculum',
    label: 'Add subjects, domains and topics',
    desc: 'Define what is taught — subjects break into domains, domains into topics. Each topic gets an exam weight.',
  },
  {
    step: '3',
    href: '/admin/students',
    label: 'Add students',
    desc: 'Add students one by one, or import a CSV file. Each student is enrolled in a class and section.',
  },
  {
    step: '4',
    href: '/admin/teachers',
    label: 'Assign teachers to classes',
    desc: 'A teacher only sees students in their assigned classes. Assign at least one teacher per class.',
  },
  {
    step: '5',
    href: '/admin/assessments',
    label: 'Create assessments',
    desc: 'Plan tests and tag each question to a topic. Marks entered by teachers feed the predictions.',
  },
];

const MANAGE_LINKS = [
  { href: '/admin/invitations', label: 'Bulk-invite students & parents', desc: 'Upload a CSV to send login invitations to many people at once.' },
  { href: '/admin/settings', label: 'Prediction settings', desc: 'Set risk thresholds, pass marks, assessment type weights, and per-student targets.' },
  { href: '/admin/requests', label: 'Student requests', desc: 'Approve or decline requests for help from students and parents.' },
  { href: '/admin/users', label: 'Users & access control', desc: 'Deactivate accounts, unlock locked users, or force a password reset.' },
  { href: '/admin/jobs', label: 'Background jobs & audit log', desc: 'Trigger a data sync or recompute, and see a full log of who changed what.' },
  { href: '/admin/analytics', label: 'School analytics', desc: 'Risk distribution by class and the weakest topics across the whole school.' },
];

export default function AdminHome() {
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {(me) => (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold">Welcome, {me.user.name.split(' ')[0]}</h1>
            <p className="mt-1 text-sm text-neutral-500">You are the school administrator for <strong>{me.school}</strong>.</p>
          </div>

          {/* Two-column grid on large screens */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left — Setup steps */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6">
              <h2 className="font-semibold">Getting started — follow these steps in order</h2>
              <p className="mt-1 text-sm text-neutral-500">Complete all five steps before teachers can enter marks and predictions can run.</p>
              <ol className="mt-4 space-y-3">
                {SETUP_STEPS.map((s) => (
                  <li key={s.href} className="flex gap-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white">{s.step}</span>
                    <div>
                      <Link href={s.href} className="text-sm font-semibold text-[#222222] underline underline-offset-2 hover:text-[var(--theme-primary)]">{s.label}</Link>
                      <p className="mt-0.5 text-xs text-neutral-500">{s.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Right — Manage links + Invite */}
            <div className="flex flex-col gap-6">
              <section className="rounded-2xl border border-neutral-200 bg-white p-6">
                <h2 className="font-semibold">Manage</h2>
                <ul className="mt-3 divide-y divide-neutral-100">
                  {MANAGE_LINKS.map((l) => (
                    <li key={l.href} className="py-2.5">
                      <Link href={l.href} className="text-sm font-semibold text-[#222222] underline underline-offset-2 hover:text-[var(--theme-primary)]">{l.label}</Link>
                      <p className="mt-0.5 text-xs text-neutral-500">{l.desc}</p>
                    </li>
                  ))}
                </ul>
              </section>

              <InviteForm />
            </div>
          </div>
        </div>
      )}
    </RoleShell>
  );
}
