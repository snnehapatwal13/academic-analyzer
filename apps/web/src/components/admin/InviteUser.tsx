'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

const ROLES = [
  ['teacher', 'Teacher'],
  ['school_admin', 'School admin'],
];

/** Invite a teacher or another school administrator by email. */
export default function InviteUser({ onDone }: { onDone?: () => void }) {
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
      <p className="mt-1 text-sm text-neutral-600">They get an email with a link to set their own password. Student and parent logins are managed under Students & families.</p>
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
          <div className="flex items-center gap-3">
            <button disabled={busy} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? 'Sending…' : 'Send invitation'}
            </button>
            {onDone && <button type="button" className="text-xs underline" onClick={onDone}>Close</button>}
          </div>
        </div>
      </form>
    </section>
  );
}

