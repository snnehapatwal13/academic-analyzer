'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';

interface Job { id: number; name: string; status: string; queued_at: string; seconds?: number | null; result?: Record<string, unknown>; error?: string | null }
interface ErpStatus { source: string; usable: boolean; detail: string }
interface AuditRow { audit_id: number; at: string; actor: string | null; action: string; status: number | null }
interface AuditList { total: number; items: AuditRow[] }

const STATUS_CLS: Record<string, string> = {
  pending: 'bg-neutral-100 text-neutral-600',
  running: 'bg-blue-50 text-blue-700',
  done: 'bg-green-50 text-green-700',
  error: 'bg-red-50 text-red-700',
};

function JobsTab() {
  const qc = useQueryClient();
  const jobs = useQuery<Job[]>({ queryKey: ['admin', 'jobs'], queryFn: () => api('GET', '/jobs'), refetchInterval: 5000 });
  const erp = useQuery<ErpStatus>({ queryKey: ['admin', 'erp'], queryFn: () => api('GET', '/erp/status') });
  const sync = useMutation({ mutationFn: () => api('POST', '/sync', {}), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'jobs'] }) });
  const recompute = useMutation({ mutationFn: () => api('POST', '/recompute', { reason: 'manual recompute' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'jobs'] }) });

  return (
    <div className="space-y-5">
      <section className={card}>
        <h2 className="text-sm font-semibold">ERP sync</h2>
        {erp.data && (
          <p className="mt-1 text-sm text-neutral-600">
            Source: <strong>{erp.data.source}</strong> · {erp.data.detail}
            {!erp.data.usable && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-700">Not configured</span>}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={primary} disabled={sync.isPending || !erp.data?.usable} onClick={() => sync.mutate()}>
            {sync.isPending ? 'Syncing…' : 'Sync from ERP'}
          </button>
          <button className={small} disabled={recompute.isPending} onClick={() => recompute.mutate()}>
            {recompute.isPending ? 'Running…' : 'Recompute all'}
          </button>
        </div>
        {sync.isError && <p role="alert" className="mt-2 text-sm text-red-700">{(sync.error as Error).message}</p>}
        {recompute.isError && <p role="alert" className="mt-2 text-sm text-red-700">{(recompute.error as Error).message}</p>}
      </section>

      <section className={card}>
        <h2 className="text-sm font-semibold">Recent jobs</h2>
        <p className="mt-1 text-sm text-neutral-600">Refreshes every 5 seconds.</p>
        {jobs.isError ? (
          <p role="alert" className="mt-3 text-sm text-red-700">{(jobs.error as Error).message}</p>
        ) : jobs.data?.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-500">No jobs yet.</p>
        ) : (
          <table className="mt-4 w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500">
              <tr><th className="py-2">Label</th><th>Status</th><th>Enqueued</th><th>Duration</th></tr>
            </thead>
            <tbody>
              {jobs.data?.map((j) => (
                <tr key={j.id} className="border-t border-neutral-100">
                  <td className="py-2 font-medium">{j.name}</td>
                  <td>
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS_CLS[j.status] ?? 'bg-neutral-100 text-neutral-600'}`}>{j.status}</span>
                  </td>
                  <td className="text-neutral-500">{new Date(j.queued_at).toLocaleString()}</td>
                  <td className="text-neutral-500">{j.seconds != null ? `${j.seconds}s` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function AuditTab() {
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery<AuditList>({
    queryKey: ['admin', 'audit', action, actor, page],
    queryFn: () => api('GET', `/audit-log?page=${page}&page_size=20${action ? `&action=${encodeURIComponent(action)}` : ''}${actor ? `&actor=${encodeURIComponent(actor)}` : ''}`),
    placeholderData: (p) => p,
  });
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / 20));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <input aria-label="Filter by action" placeholder="Filter by action (e.g. POST /interventions)" value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }} className={`${input} w-72`} />
        <input aria-label="Filter by actor" placeholder="Filter by actor email" value={actor}
          onChange={(e) => { setActor(e.target.value); setPage(1); }} className={`${input} w-64`} />
      </div>
      <section className={card}>
        {list.isError ? (
          <p role="alert" className="text-sm text-red-700">{(list.error as Error).message}</p>
        ) : list.data?.items.length === 0 ? (
          <p className="text-sm text-neutral-500">No audit entries match.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500">
              <tr><th className="py-2">When</th><th>Actor</th><th>Action</th><th>Status</th></tr>
            </thead>
            <tbody>
              {list.data?.items.map((r) => (
                <tr key={r.audit_id} className="border-t border-neutral-100">
                  <td className="py-2 text-neutral-500">{new Date(r.at).toLocaleString()}</td>
                  <td className="py-2 text-neutral-700">{r.actor ?? '—'}</td>
                  <td className="py-2 font-mono text-xs">{r.action}</td>
                  <td className="py-2">
                    {r.status != null && (
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${r.status < 300 ? 'bg-green-50 text-green-700' : r.status < 400 ? 'bg-blue-50 text-blue-700' : 'bg-red-50 text-red-700'}`}>
                        {r.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {pages > 1 && (
          <div className="mt-4 flex items-center gap-3 text-sm">
            <button className={small} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button className={small} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </section>
    </div>
  );
}

const TABS = [['jobs', 'Jobs & sync'], ['audit', 'Audit log']] as const;

export default function JobsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('jobs');
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Jobs, sync &amp; audit</h1>
              <p className="text-xs text-neutral-500">Run a data sync or recalculate predictions, and see who changed what and when.</p>
            </div>
          </div>
          <div role="tablist" className="flex flex-wrap gap-2">
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === id ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white hover:bg-neutral-100'}`}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'jobs' && <JobsTab />}
          {tab === 'audit' && <AuditTab />}
        </div>
      )}
    </RoleShell>
  );
}
