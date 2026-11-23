'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';

interface Report {
  committed: boolean;
  columns: { matched: { header: string; topic_id: number; name: string; max_marks: number }[]; ignored: string[]; topics_without_a_column: string[] };
  counts: { update: number; unchanged: number; error: number };
  cells_changed: number;
  not_in_file: number;
  total: number;
  rows: { line: number; admission_no: string; name: string; status: 'update' | 'unchanged' | 'error'; errors: string[]; changes: number }[];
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

/** Upload marks from a CSV: preview every row, then apply the good ones to the draft. Nothing is published. */
export default function MarksImport({ assessmentId, beforeUpload, onApplied }: { assessmentId: number; beforeUpload: () => Promise<void>; onApplied: () => void }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const base = `/marks/assessments/${assessmentId}/import`;
  const preview = useMutation({ mutationFn: (text: string) => api<Report>('POST', `${base}/preview`, { csv: text }) });
  const apply = useMutation({
    mutationFn: (text: string) => api<Report>('POST', `${base}/commit`, { csv: text }),
    onSuccess: onApplied,
  });
  const report = apply.data ?? preview.data;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    apply.reset();
    await beforeUpload(); // the preview compares against what is saved, so save pending typing first
    const text = await readFile(file);
    setCsv(text);
    setFileName(file.name);
    preview.mutate(text);
  }
  function restart() {
    setCsv(null);
    setFileName('');
    preview.reset();
    apply.reset();
  }

  const rows = (report?.rows ?? []).filter((r) => !onlyErrors || r.status === 'error');
  const badge = (s: string) => (s === 'error' ? 'bg-red-100 text-red-800' : s === 'update' ? 'bg-green-100 text-green-800' : 'bg-neutral-100 text-neutral-600');
  const toApply = report?.counts.update ?? 0;
  return (
    <section aria-label="Import marks from CSV" className="rounded-2xl border border-neutral-200 bg-white p-5">
      <p className="text-sm text-neutral-600">
        One row per student: <strong>admission_no</strong>, then one column per topic (the column header is the topic&apos;s name), and optionally <strong>absent</strong> (yes or no).{' '}
        <a href={`/api${base}/template`} download className="underline">Download the template</a>, which already holds your students and their marks so far. A blank cell leaves the mark as it is. Importing only fills the draft; nothing is published.
      </p>
      {!report && (
        <label className="mt-3 inline-block text-sm font-medium">
          Choose a CSV file
          <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={onFile} className="mt-1 block text-sm text-neutral-600 file:mr-3 file:rounded file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1 file:text-xs file:font-medium file:text-neutral-800 hover:file:bg-neutral-50" />
        </label>
      )}
      {preview.isPending && <p className="mt-3 text-sm text-neutral-500">Checking the file…</p>}
      {(preview.error ?? apply.error) && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{((preview.error ?? apply.error) as Error).message}</p>}
      {report && (
        <div className="mt-4 space-y-3">
          <div className="text-sm">
            <span className="font-medium">Columns matched: </span>
            {report.columns.matched.map((c) => <span key={c.topic_id} className="mr-2 inline-block rounded bg-neutral-100 px-1.5 py-0.5 text-xs">{c.header} → {c.name} (max {c.max_marks})</span>)}
            {report.columns.ignored.length > 0 && <p className="mt-1 text-amber-700">Ignored columns: {report.columns.ignored.join(', ')}</p>}
            {report.columns.topics_without_a_column.length > 0 && <p className="mt-1 text-neutral-600">No column for: {report.columns.topics_without_a_column.join(', ')} (those marks stay as they are)</p>}
          </div>
          <p role="status" className="text-sm">
            <strong>{fileName}</strong>: {report.counts.update} row{report.counts.update === 1 ? '' : 's'} to update ({report.cells_changed} change{report.cells_changed === 1 ? '' : 's'}), {report.counts.unchanged} unchanged,{' '}
            <span className={report.counts.error ? 'font-semibold text-red-700' : ''}>{report.counts.error} with errors</span>
            {report.committed ? ' — applied. Rows with errors were skipped.' : '. Nothing has been saved yet.'}
          </p>
          {report.counts.error > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Show only rows with errors
            </label>
          )}
          <div className="max-h-72 overflow-auto rounded-lg border border-neutral-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-neutral-50 text-xs uppercase text-neutral-500"><tr><th className="px-3 py-2">Line</th><th>Admission no.</th><th>Student</th><th>Result</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-t border-neutral-100 align-top">
                    <td className="px-3 py-1.5">{r.line}</td>
                    <td>{r.admission_no}</td>
                    <td>{r.name}</td>
                    <td>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${badge(r.status)}`}>{r.status}{r.status === 'update' ? ` (${r.changes})` : ''}</span>
                      {r.errors.map((e) => <span key={e} className="ml-2 text-red-700">{e}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-3">
            {!report.committed && (
              <button className={primary} disabled={apply.isPending || toApply === 0} onClick={() => csv && apply.mutate(csv)}>
                {apply.isPending ? 'Applying…' : `Apply ${toApply} row${toApply === 1 ? '' : 's'}`}
              </button>
            )}
            <button className={small} onClick={restart}>{report.committed ? 'Import another file' : 'Choose another file'}</button>
          </div>
        </div>
      )}
    </section>
  );
}
