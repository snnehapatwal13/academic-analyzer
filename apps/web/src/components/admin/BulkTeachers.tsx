'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';

interface Row {
  line: number;
  name: string;
  email: string;
  status: 'invite' | 'error';
  errors: string[];
}
interface Report {
  sent: boolean;
  counts: { invite: number; error: number };
  total: number;
  rows: Row[];
}

const readFile = (f: File): Promise<string> =>
  typeof f.text === 'function'
    ? f.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsText(f);
      });

/** Add many teachers at once from a name,email CSV: check first, then send. */
export default function BulkTeachers() {
  const qc = useQueryClient();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const preview = useMutation({ mutationFn: (text: string) => api<Report>('POST', '/people/teachers/import/preview', { csv: text }) });
  const send = useMutation({
    mutationFn: (text: string) => api<Report>('POST', '/people/teachers/import/send', { csv: text }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['teachers'] }),
  });
  const report = send.data ?? preview.data;
  const err = (preview.error ?? send.error) as Error | null;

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
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5">
      <h2 className="text-sm font-semibold">Add many teachers at once</h2>
      <p className="mt-0.5 text-xs text-neutral-500">
        Upload a CSV with two columns, <strong>name</strong> and <strong>email</strong>. We check every row first; nothing is sent until you confirm.{' '}
        <a href="/api/people/teachers/import/template" download className="underline">Download a template</a>.
      </p>
      {!report && (
        <input type="file" accept=".csv,text/csv" aria-label="Teachers CSV file" onChange={onFile} className="mt-3 block text-sm text-neutral-600 file:mr-3 file:rounded file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1 file:text-xs file:font-medium file:text-[#222222] hover:file:bg-neutral-50" />
      )}
      {preview.isPending && <p className="mt-3 text-xs text-neutral-500">Checking the file…</p>}
      {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.message}</p>}
      {report && (
        <div className="mt-3">
          <p role="status" className="text-sm">
            <strong>{fileName}</strong>: {report.counts.invite} teacher{report.counts.invite === 1 ? '' : 's'} to invite,{' '}
            <span className={report.counts.error ? 'font-semibold text-red-700' : ''}>{report.counts.error} with errors</span>
            {report.sent ? ' — invitations sent. Rows with errors were skipped.' : '. Nothing has been sent yet.'}
          </p>
          <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-neutral-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr><th className="px-3 py-2">Line</th><th>Name</th><th>Email</th><th>Result</th></tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.line} className="border-t border-neutral-100 align-top">
                    <td className="px-3 py-1.5">{r.line}</td>
                    <td>{r.name}</td>
                    <td>{r.email}</td>
                    <td>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${r.status === 'error' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>{r.status}</span>
                      {r.errors.map((e) => <span key={e} className="ml-2 text-red-700">{e}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-3">
            {!report.sent && (
              <button disabled={send.isPending || report.counts.invite === 0} onClick={() => csv && send.mutate(csv)} className="rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
                {send.isPending ? 'Sending…' : `Send ${report.counts.invite} invitation${report.counts.invite === 1 ? '' : 's'}`}
              </button>
            )}
            <button className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100" onClick={restart}>
              {report.sent ? 'Upload another file' : 'Choose another file'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
