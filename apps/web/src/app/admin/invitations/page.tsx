'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

interface Row {
  line: number;
  admission_no: string;
  role: string;
  name: string;
  email: string;
  relationship: string;
  status: 'invite' | 'link' | 'error';
  student?: string;
  errors: string[];
}
interface Report {
  sent: boolean;
  counts: { invite: number; link: number; error: number };
  total: number;
  rows: Row[];
}

interface StudentRow {
  student_id: number;
  name: string;
  admission_no: string | null;
  grade: number;
  section: string | null;
}
interface Entry {
  key: number;
  admission_no: string;
  role: 'student' | 'parent';
  name: string;
  email: string;
  relationship: string;
}

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';
const RELATIONS = ['mother', 'father', 'guardian', 'other'];

let nextKey = 1;
const blank = (): Entry => ({ key: nextKey++, admission_no: '', role: 'parent', name: '', email: '', relationship: 'mother' });
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** The server checks and sends the same CSV text it always did; the admin just never has to make a file. */
const toCsv = (rows: Entry[]) =>
  ['admission_no,role,name,email,relationship', ...rows.map((r) => [r.admission_no, r.role, r.name, r.email, r.role === 'parent' ? r.relationship : ''].map((v) => cell(v.trim())).join(','))].join('\n') + '\n';

function Steps({ step }: { step: 1 | 2 }) {
  const items = ['Enter details', 'Review & send'];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {items.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const on = n === step;
        return (
          <li key={label} className="flex items-center gap-2">
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-emerald-500 text-white' : on ? 'bg-[var(--theme-primary)] text-white' : 'bg-neutral-100 text-neutral-500'}`}>{done ? '✓' : n}</span>
            <span className={on ? 'font-semibold text-[#222222]' : 'text-neutral-500'}>{label}</span>
            {n < 2 && <span className="mx-1 h-px w-8 bg-neutral-200" />}
          </li>
        );
      })}
    </ol>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone: 'green' | 'blue' | 'red' }) {
  const tones = { green: 'bg-emerald-50 text-emerald-700', blue: 'bg-sky-50 text-sky-700', red: value ? 'bg-red-50 text-red-700' : 'bg-neutral-50 text-neutral-500' };
  return (
    <div className={`rounded-xl px-4 py-3 ${tones[tone]}`}>
      <div className="text-2xl font-bold leading-none">{value}</div>
      <div className="mt-1 text-xs font-medium">{label}</div>
    </div>
  );
}

function Wizard() {
  const students = useQuery<{ items: StudentRow[] }>({ queryKey: ['people', 'students', 'pick'], queryFn: () => api('GET', '/people/students?page_size=200') });
  const [entries, setEntries] = useState<Entry[]>(() => [blank()]);
  const [csv, setCsv] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'invite' | 'link' | 'error'>('all');
  const preview = useMutation({ mutationFn: (text: string) => api<Report>('POST', '/people/invitations/import/preview', { csv: text }) });
  const send = useMutation({ mutationFn: (text: string) => api<Report>('POST', '/people/invitations/import/send', { csv: text }) });
  const report = send.data ?? preview.data;
  const pick = (students.data?.items ?? []).filter((s) => s.admission_no);

  const patch = (key: number, p: Partial<Entry>) => setEntries((es) => es.map((e) => (e.key === key ? { ...e, ...p } : e)));
  const complete = entries.filter((e) => e.admission_no && e.name.trim() && e.email.trim());

  function check(e: React.FormEvent) {
    e.preventDefault();
    const text = toCsv(complete);
    send.reset();
    setCsv(text);
    setFilter('all');
    preview.mutate(text);
  }
  function edit() {
    setCsv(null);
    preview.reset();
    send.reset();
  }
  function again() {
    setEntries([blank()]);
    edit();
  }

  const todo = (report?.counts.invite ?? 0) + (report?.counts.link ?? 0);
  const rows = (report?.rows ?? []).filter((r) => filter === 'all' || r.status === filter);
  const badge = (s: string) => (s === 'error' ? 'bg-red-100 text-red-800' : s === 'link' ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800');
  const chips: ['all' | 'invite' | 'link' | 'error', string, number][] = report
    ? [['all', 'All', report.total], ['invite', 'To invite', report.counts.invite], ['link', 'Linked now', report.counts.link], ['error', 'Errors', report.counts.error]]
    : [];
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-neutral-200 bg-white px-5 py-4">
        <Steps step={report ? 2 : 1} />
      </section>

      {!report && (
        <form onSubmit={check} className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-sm font-semibold">Who should get a login?</h2>
          <p className="mt-0.5 text-xs text-neutral-500">Add one line per person. Nothing is sent until you have reviewed it. A parent who already has an account is linked straight away, with no email.</p>
          <div className="mt-4 space-y-3">
            {entries.map((r, i) => (
              <div key={r.key} className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-medium">
                  {i === 0 && <span className="block text-xs text-neutral-500">Student</span>}
                  <select aria-label={`Student for line ${i + 1}`} value={r.admission_no} onChange={(e) => patch(r.key, { admission_no: e.target.value })} className={`${input} w-56`}>
                    <option value="">Choose a student…</option>
                    {pick.map((s) => <option key={s.student_id} value={s.admission_no!}>{s.name} · {s.admission_no}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  {i === 0 && <span className="block text-xs text-neutral-500">Login for</span>}
                  <select aria-label={`Role for line ${i + 1}`} value={r.role} onChange={(e) => patch(r.key, { role: e.target.value as Entry['role'] })} className={input}>
                    <option value="parent">Parent</option>
                    <option value="student">Student</option>
                  </select>
                </label>
                <label className="text-sm font-medium">
                  {i === 0 && <span className="block text-xs text-neutral-500">Full name</span>}
                  <input aria-label={`Name for line ${i + 1}`} value={r.name} onChange={(e) => patch(r.key, { name: e.target.value })} className={`${input} w-48`} />
                </label>
                <label className="text-sm font-medium">
                  {i === 0 && <span className="block text-xs text-neutral-500">Email</span>}
                  <input aria-label={`Email for line ${i + 1}`} type="email" value={r.email} onChange={(e) => patch(r.key, { email: e.target.value })} className={`${input} w-60`} />
                </label>
                {r.role === 'parent' && (
                  <label className="text-sm font-medium">
                    {i === 0 && <span className="block text-xs text-neutral-500">Relationship</span>}
                    <select aria-label={`Relationship for line ${i + 1}`} value={r.relationship} onChange={(e) => patch(r.key, { relationship: e.target.value })} className={input}>
                      {RELATIONS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
                    </select>
                  </label>
                )}
                {entries.length > 1 && (
                  <button type="button" className={small} aria-label={`Remove line ${i + 1}`} onClick={() => setEntries((es) => es.filter((e) => e.key !== r.key))}>Remove</button>
                )}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={small} onClick={() => setEntries((es) => [...es, blank()])}>+ Add another person</button>
            <button className={`${primary} ml-auto`} disabled={complete.length === 0 || preview.isPending}>{preview.isPending ? 'Checking…' : `Review ${complete.length || ''} ${complete.length === 1 ? 'person' : 'people'}`}</button>
          </div>
          {students.isSuccess && pick.length === 0 && <p className="mt-3 text-xs text-neutral-500">No students with an admission number yet. Add students first.</p>}
        </form>
      )}

      {(preview.error ?? send.error) && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{((preview.error ?? send.error) as Error).message}</p>
      )}

      {report && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="grid grid-cols-3 gap-3 sm:max-w-md">
            <Tile label="Invitations" value={report.counts.invite} tone="green" />
            <Tile label="Linked, no email" value={report.counts.link} tone="blue" />
            <Tile label="With errors" value={report.counts.error} tone="red" />
          </div>
          <p className="mt-3 text-sm text-neutral-700" role="status">
            {report.counts.invite} invitation{report.counts.invite === 1 ? '' : 's'}, {report.counts.link} linked without email,{' '}
            <span className={report.counts.error ? 'font-semibold text-red-700' : ''}>{report.counts.error} with errors</span>
            {report.sent ? ' — done. Rows with errors were skipped.' : '. Nothing has been sent yet.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {chips.map(([k, label, n]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === k ? 'bg-[var(--theme-primary)] text-white' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}`}>
                {label} · {n}
              </button>
            ))}
          </div>
          <div className="mt-3 max-h-96 overflow-auto rounded-xl border border-neutral-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr><th className="px-3 py-2">Line</th><th>Student</th><th>Person</th><th>Email</th><th>Result</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-t border-neutral-100 align-top">
                    <td className="px-3 py-2 text-neutral-500">{r.line - 1}</td>
                    <td>{r.student ?? r.admission_no}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--tc-tint)] text-xs font-bold text-[var(--theme-primary)]">{(r.name || '?').charAt(0).toUpperCase()}</span>
                        <span>
                          <span className="block font-medium text-[#222222]">{r.name}</span>
                          <span className="block text-xs text-neutral-500">{r.role}{r.relationship ? ` (${r.relationship})` : ''}</span>
                        </span>
                      </div>
                    </td>
                    <td>{r.email}</td>
                    <td>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge(r.status)}`}>{r.status === 'link' ? 'link now' : r.status}</span>
                      {r.errors.map((e) => <span key={e} className="ml-2 text-xs text-red-700">{e}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center gap-3">
            {!report.sent && (
              <button className="rounded-lg bg-[var(--theme-primary)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40" disabled={send.isPending || todo === 0} onClick={() => csv && send.mutate(csv)}>
                {send.isPending ? 'Sending…' : `Send ${report.counts.invite} invitation${report.counts.invite === 1 ? '' : 's'}${report.counts.link ? ` and link ${report.counts.link}` : ''}`}
              </button>
            )}
            {report.sent ? (
              <button className={small} onClick={again}>Invite more people</button>
            ) : (
              <button className={small} onClick={edit}>← Edit details</button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default function InvitationsPage() {
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Invite students and parents</h1>
              <p className="text-xs text-neutral-500">Type in who needs a login. Each person gets a link and sets their own password.</p>
            </div>
          </div>
          <Wizard />
        </div>
      )}
    </RoleShell>
  );
}
