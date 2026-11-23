'use client';

import { useMutation } from '@tanstack/react-query';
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

const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';

const readFile = (f: File): Promise<string> =>
  typeof f.text === 'function'
    ? f.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsText(f);
      });

function Wizard() {
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const preview = useMutation({ mutationFn: (text: string) => api<Report>('POST', '/people/invitations/import/preview', { csv: text }) });
  const send = useMutation({ mutationFn: (text: string) => api<Report>('POST', '/people/invitations/import/send', { csv: text }) });
  const report = send.data ?? preview.data;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    send.reset();
    const text = await readFile(file);
    setCsv(text);
    setFileName(file.name);
    preview.mutate(text);
  }
  function restart() {
    setCsv(null);
    setFileName('');
    preview.reset();
    send.reset();
  }

  const todo = (report?.counts.invite ?? 0) + (report?.counts.link ?? 0);
  const rows = (report?.rows ?? []).filter((r) => !onlyErrors || r.status === 'error');
  const badge = (s: string) => (s === 'error' ? 'bg-red-100 text-red-800' : s === 'link' ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800');
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6">
      <p className="text-sm text-neutral-600">
        One row per person: <strong>admission_no, role</strong> (student or parent)<strong>, name, email, relationship</strong> (for parents: mother, father, guardian or other).{' '}
        <a href="/api/people/invitations/template" download className="underline">Download a template</a>. The students must already exist, and a student can have only one login.
        A parent who already has an account in this school is linked straight away without an email, which is how one parent gets several children.
      </p>
      {!report && (
        <label className="mt-3 inline-block text-sm font-medium">
          Choose a CSV file
          <input type="file" accept=".csv,text/csv" onChange={onFile} className="mt-1 block text-sm text-neutral-600 file:mr-3 file:rounded file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1 file:text-xs file:font-medium file:text-neutral-800 hover:file:bg-neutral-50" />
        </label>
      )}
      {preview.isPending && <p className="mt-3 text-sm text-neutral-500">Checking the file…</p>}
      {(preview.error ?? send.error) && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{((preview.error ?? send.error) as Error).message}</p>
      )}
      {report && (
        <div className="mt-4">
          <p className="text-sm" role="status">
            <strong>{fileName}</strong>: {report.counts.invite} invitation{report.counts.invite === 1 ? '' : 's'}, {report.counts.link} linked without email,{' '}
            <span className={report.counts.error ? 'font-semibold text-red-700' : ''}>{report.counts.error} with errors</span>
            {report.sent ? ' — done. Rows with errors were skipped.' : '. Nothing has been sent yet.'}
          </p>
          {report.counts.error > 0 && (
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Show only rows with errors
            </label>
          )}
          <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-neutral-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr><th className="px-3 py-2">Line</th><th>Student</th><th>Role</th><th>Name</th><th>Email</th><th>Result</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-t border-neutral-100 align-top">
                    <td className="px-3 py-1.5">{r.line}</td>
                    <td>{r.student ?? r.admission_no}</td>
                    <td>{r.role}{r.relationship ? ` (${r.relationship})` : ''}</td>
                    <td>{r.name}</td>
                    <td>{r.email}</td>
                    <td>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${badge(r.status)}`}>{r.status === 'link' ? 'link now' : r.status}</span>
                      {r.errors.map((e) => <span key={e} className="ml-2 text-red-700">{e}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center gap-3">
            {!report.sent && (
              <button className={primary} disabled={send.isPending || todo === 0} onClick={() => csv && send.mutate(csv)}>
                {send.isPending ? 'Sending…' : `Send ${report.counts.invite} invitation${report.counts.invite === 1 ? '' : 's'}${report.counts.link ? ` and link ${report.counts.link}` : ''}`}
              </button>
            )}
            <button className={small} onClick={restart}>{report.sent ? 'Use another file' : 'Choose another file'}</button>
          </div>
        </div>
      )}
    </section>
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
              <p className="text-xs text-neutral-500">Send login links in bulk. Each person sets their own password.</p>
            </div>
          </div>
          <Wizard />
        </div>
      )}
    </RoleShell>
  );
}
