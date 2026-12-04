'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface Entry {
  id: string;
  name: string;
  description: string;
}
interface Report {
  id: string;
  name: string;
  description: string;
  generated_at: string;
  students: number;
  columns: string[];
  rows: (string | number)[][];
}

const PREVIEW = 50;

/** The reports screen. With an `id` (chosen in the sidebar) it shows just that report; without one it offers the list as cards. */
export default function ReportsView({ id = null }: { id?: string | null }) {
  const ws = useWorkspace();
  const [chosen, setPicked] = useState<string | null>(null);
  const picked = id ?? chosen;
  const catalogue = useQuery<Entry[]>({ queryKey: ['reports', 'catalogue'], queryFn: () => api('GET', '/workspace/reports') });
  const section = ws.section ? `?section=${encodeURIComponent(ws.section)}` : '';
  const base = `/workspace/classes/${ws.classId}/reports/${picked}`;
  const report = useQuery<Report>({ queryKey: ['reports', ws.classId, ws.section, picked], queryFn: () => api('GET', `${base}${section}`), enabled: ws.classId !== null && picked !== null });

  if (ws.loading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (ws.classId === null) return <p className="text-sm text-neutral-600">You have no classes assigned yet.</p>;
  const r = report.data;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">{id !== null ? (catalogue.data?.find((e) => e.id === id)?.name ?? 'Report') : 'Reports'}</h1>
        <p className="text-sm text-neutral-500">
          {id !== null ? (catalogue.data?.find((e) => e.id === id)?.description ?? '') + ' ' : 'Ten reports from the stored results for '}{ws.cls ? classLabel(ws.cls) : ''}{ws.section ? ` · Section ${ws.section}` : ''}.{id !== null ? ' Download it as a PDF or Word file.' : ' Open one to preview it, or download it as a PDF or Word file.'}
        </p>
      </div>

      {id === null && (catalogue.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(catalogue.error as Error).message}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Reports">
          {(catalogue.data ?? []).map((e) => (
            <li key={e.id}>
              <button
                onClick={() => setPicked(e.id)}
                aria-pressed={picked === e.id}
                className={`h-full w-full rounded-2xl border p-4 text-left ${picked === e.id ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 bg-white hover:bg-neutral-50'}`}
              >
                <span className="block text-sm font-semibold">{e.name}</span>
                <span className="mt-1 block text-xs text-neutral-600">{e.description}</span>
              </button>
            </li>
          ))}
        </ul>
      ))}
      {id !== null && catalogue.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(catalogue.error as Error).message}</p>}

      {picked && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-5" aria-label="Report preview">
          {report.isError ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(report.error as Error).message}</p>
          ) : !r ? (
            <p className="text-sm text-neutral-500">Loading…</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold">{r.name}</h2>
                <span className="text-xs text-neutral-500">{r.rows.length} row{r.rows.length === 1 ? '' : 's'} · {r.students} student{r.students === 1 ? '' : 's'} · made {new Date(r.generated_at + 'Z').toLocaleString()}</span>
                <span className="ml-auto flex gap-2">
                  <a href={`/api${base}/pdf${section}`} download className="btn_primary">Download PDF</a>
                  <a href={`/api${base}/docx${section}`} download className="btn_border">Download Word</a>
                </span>
              </div>
              {r.rows.length === 0 ? (
                <p className="mt-4 text-sm text-neutral-500">There is nothing to show in this report yet.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">{r.name}</caption>
                    <thead className="bg-neutral-50 text-xs uppercase text-neutral-500"><tr>{r.columns.map((c) => <th key={c} className="px-3 py-2">{c}</th>)}</tr></thead>
                    <tbody>
                      {r.rows.slice(0, PREVIEW).map((row, i) => (
                        <tr key={i} className="border-t border-neutral-100">
                          {row.map((v, j) => <td key={j} className={`px-3 py-1.5 ${typeof v === 'number' ? 'tabular-nums' : ''}`}>{v === '' ? <span className="text-neutral-500">—</span> : v}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {r.rows.length > PREVIEW && <p className="mt-3 text-xs text-neutral-500">Showing the first {PREVIEW} of {r.rows.length} rows. The PDF and Word files have all of them.</p>}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
