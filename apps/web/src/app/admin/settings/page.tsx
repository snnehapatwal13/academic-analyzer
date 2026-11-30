'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import ClassPicker, { useClassPicker } from '@/components/admin/ClassPicker';
import { api } from '@/lib/api';

const input = 'rounded-lg border border-neutral-300 px-2 py-1 text-sm';
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';
const primary = 'rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40';
const card = 'rounded-2xl border border-neutral-200 bg-white p-6';

function ErrorNote({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {(error as Error).message}
    </p>
  ) : null;
}

function useChange<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }) });
}

function Pager({ page, total, size, set }: { page: number; total: number; size: number; set: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (total === 0 || pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-end gap-3 text-sm">
      <span className="text-neutral-600">{(page - 1) * size + 1}–{Math.min(page * size, total)} of {total}</span>
      <button className={small} aria-label="Previous page" disabled={page <= 1} onClick={() => set(page - 1)}>‹ Previous</button>
      <button className={small} aria-label="Next page" disabled={page >= pages} onClick={() => set(page + 1)}>Next ›</button>
    </div>
  );
}

/** Same heading on every tab: a title and one line saying what it does. */
function Head({ title, note, aside }: { title: string; note: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-neutral-500">{note}</p>
      </div>
      {aside && <div className="ml-auto">{aside}</div>}
    </div>
  );
}

// ------------------------------------------------------------- thresholds
interface Thresholds {
  version: number;
  values: Record<string, number>;
  labels: Record<string, string>;
  defaults: Record<string, number>;
}
const GROUPS: [string, string[]][] = [
  ['Performance bands (% of a topic or subject)', ['bands.strong', 'bands.average', 'bands.needs_improvement']],
  ['Targets and risk', ['priority.target', 'risk.low_min', 'risk.medium_min', 'risk.pass_mark']],
  ['Recommendations', ['recommendation.max_active_topics', 'recommendation.cycle_days', 'recommendation.exit_pct', 'recommendation.coverage_trigger']],
];

function ThresholdsTab() {
  const q = useQuery<Thresholds>({ queryKey: ['settings', 'thresholds'], queryFn: () => api('GET', '/settings/thresholds') });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const save = useChange(async () => {
    const body = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k.replace('.', '_'), Number(v)]));
    const res = await api<{ saved: boolean }>('PUT', '/settings/thresholds', body);
    setDraft({});
    return res;
  });
  if (q.isError) return <ErrorNote error={q.error} />;
  if (!q.data) return <p className="text-sm text-neutral-500">Loading…</p>;
  const { values, labels, defaults } = q.data;
  const dirty = Object.keys(draft).some((k) => Number(draft[k]) !== values[k]);
  return (
    <section className={card}>
      <Head
        title="Risk thresholds"
        note="What counts as weak, average or strong, and when a student is at risk. Each change is saved as a new version with your name."
        aside={<span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600">Current version {q.data.version}</span>}
      />
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {GROUPS.map(([title, keys]) => (
          <fieldset key={title} className="rounded-xl border border-neutral-200 p-4">
            <legend className="px-1 text-xs font-semibold uppercase text-neutral-500">{title}</legend>
            <div className="space-y-3">
              {keys.map((k) => {
                const now = Number(draft[k] ?? values[k]);
                return (
                  <label key={k} className="block text-sm">
                    {labels[k]}
                    <input type="number" step="any" value={draft[k] ?? values[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className={`${input} mt-1 block w-full`} />
                    {now !== defaults[k] && (
                      <span className="mt-1 flex items-center gap-2 text-xs text-neutral-500">
                        Default is {defaults[k]}
                        <button type="button" className="underline" onClick={() => setDraft({ ...draft, [k]: String(defaults[k]) })}>Reset</button>
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-5 flex items-center gap-3">
        <button className={primary} disabled={!dirty || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending ? 'Saving…' : 'Save thresholds'}</button>
        {dirty && <button className={small} onClick={() => setDraft({})}>Discard</button>}
        {save.isSuccess && !dirty && <span role="status" className="text-sm text-green-700">Saved.</span>}
      </div>
      <ErrorNote error={save.error} />
    </section>
  );
}

// ------------------------------------------------------ assessment types
interface AType { id: number; name: string; weight: number; is_final: boolean; used: boolean }

function TypesTab() {
  const q = useQuery<AType[]>({ queryKey: ['settings', 'types'], queryFn: () => api('GET', '/assessment-types') });
  const add = useChange((v: { name: string; weight: number }) => api('POST', '/assessment-types', v));
  const edit = useChange((v: { id: number; weight: number }) => api('PUT', `/assessment-types/${v.id}`, { weight: v.weight }));
  const remove = useChange((id: number) => api('DELETE', `/assessment-types/${id}`));
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    add.mutate({ name: String(f.get('name')), weight: Number(f.get('weight')) }, { onSuccess: () => form.reset() });
  }
  return (
    <section className={card}>
      <Head title="Assessment types" note="A bigger weight means that kind of test counts for more in a student's results. The final exam is what we predict, so it has no weight." />
      {q.isError ? <ErrorNote error={q.error} /> : (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500"><tr><th className="py-2">Type</th><th>Weight</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {q.data?.map((t) => (
              <tr key={t.id} className="border-t border-neutral-100">
                <td className="py-2 font-medium">{t.name}{t.is_final && <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">final exam</span>}</td>
                <td>
                  {t.is_final ? '—' : (
                    <input aria-label={`Weight of ${t.name}`} type="number" step="any" min={0.01} defaultValue={t.weight} className={`${input} w-24`}
                      onBlur={(e) => { const w = Number(e.target.value); if (w !== t.weight && w > 0) edit.mutate({ id: t.id, weight: w }); }} />
                  )}
                </td>
                <td className="text-right">
                  {!t.is_final && <button className={small} aria-label={`Delete ${t.name}`} onClick={() => window.confirm(`Delete ${t.name}?`) && remove.mutate(t.id)}>Delete</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-4">
        <input name="name" required placeholder="New type, e.g. Lab test" aria-label="New type name" className={`${input} w-56`} />
        <input name="weight" required type="number" step="any" min={0.01} defaultValue={1} aria-label="New type weight" className={`${input} w-24`} />
        <button className={primary}>Add type</button>
      </form>
      <ErrorNote error={add.error ?? edit.error ?? remove.error} />
    </section>
  );
}

// ------------------------------------------------------------------ rules
interface Rule { id: string; condition: string; action: string; load: string; on: boolean; custom: boolean }

function RulesTab() {
  const q = useQuery<Rule[]>({ queryKey: ['settings', 'rules'], queryFn: () => api('GET', '/recommendation-rules') });
  const patch = useChange((v: { id: string; body: Partial<Rule> }) => api('PUT', `/recommendation-rules/${v.id}`, v.body));
  const add = useChange((v: { condition: string; action: string; load: string }) => api('POST', '/recommendation-rules', v));
  const remove = useChange((id: string) => api('DELETE', `/recommendation-rules/${id}`));
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    add.mutate({ condition: String(f.get('condition')), action: String(f.get('action')), load: String(f.get('load')) }, { onSuccess: () => form.reset() });
  }
  return (
    <section className={card}>
      <Head title="Recommendation rules" note="What a teacher is advised to do when a condition is met. Switch built-in rules off or reword them; rules you add are notes for teachers." />
      {q.isError ? <ErrorNote error={q.error} /> : (
        <ul className="mt-4 divide-y divide-neutral-100">
          {q.data?.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" aria-label={`Rule on: ${r.condition}`} checked={r.on} onChange={(e) => patch.mutate({ id: r.id, body: { on: e.target.checked } })} />
                <span className={`font-medium ${r.on ? '' : 'text-neutral-500 line-through'}`}>{r.condition}</span>
              </label>
              <span className="min-w-60 flex-1 text-neutral-600">{r.action} · {r.load}</span>
              <button className={small} aria-label={`Edit action of ${r.condition}`} onClick={() => { const a = window.prompt('What should happen?', r.action)?.trim(); if (a) patch.mutate({ id: r.id, body: { action: a } }); }}>Edit</button>
              {r.custom && <button className={small} aria-label={`Delete rule ${r.condition}`} onClick={() => window.confirm(`Delete ${r.condition}?`) && remove.mutate(r.id)}>Delete</button>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} className="mt-4 grid gap-2 border-t border-neutral-100 pt-4 sm:grid-cols-4">
        <input name="condition" required placeholder="When…" aria-label="Rule condition" className={input} />
        <input name="action" required placeholder="Do…" aria-label="Rule action" className={input} />
        <input name="load" required placeholder="How often" aria-label="Rule load" className={input} />
        <button className={primary}>Add rule</button>
      </form>
      <ErrorNote error={patch.error ?? add.error ?? remove.error} />
    </section>
  );
}

// ---------------------------------------------------------------- targets
interface TargetList { school_target: number; total: number; items: { student_id: number; name: string; admission_no: string | null; target: number | null }[] }

function TargetsTab() {
  const pick = useClassPicker();
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const classId = pick.current?.id ?? null;
  const list = useQuery<TargetList>({
    queryKey: ['settings', 'targets', classId, term, page],
    queryFn: () => api('GET', `/settings/targets?class_id=${classId}&page=${page}&page_size=10${term ? `&q=${encodeURIComponent(term)}` : ''}`),
    enabled: classId !== null,
    placeholderData: (p) => p,
  });
  const set = useChange((v: { id: number; target: number | null }) => api('PUT', `/students/${v.id}/target`, { target: v.target }));
  if (pick.classes.data && pick.items.length === 0) return <section className={card}><p className="text-sm">No classes are set up for {pick.year || 'this year'} yet. <Link href="/admin/academics" className="underline">Set them up first</Link>.</p></section>;
  return (
    <section className={card}>
      <Head
        title="Student targets"
        note={`A student's own target replaces the school target${list.data ? ` (${list.data.school_target}%)` : ''} when judging their risk. Leave it empty to use the school target.`}
      />
      <div className="mt-4">
        <ClassPicker pick={pick} onChange={() => setPage(1)} />
      </div>
      <div className="mt-3 flex">
        <input aria-label="Search students" placeholder="Search by name or admission no." value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} className={`${input} ml-auto w-64`} />
      </div>
      {list.isError ? <ErrorNote error={list.error} /> : list.data?.items.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{term ? 'No student matches.' : 'No students in this class yet.'}</p>
      ) : (
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-xs uppercase text-neutral-500"><tr><th className="py-2">Student</th><th>Admission no.</th><th>Target %</th></tr></thead>
          <tbody>
            {list.data?.items.map((s) => (
              <tr key={s.student_id} className="border-t border-neutral-100">
                <td className="py-2 font-medium">
                  <span className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--theme-primary)]/30 bg-[var(--tc-tint)] text-xs font-semibold text-[var(--theme-primary)]" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span>
                    {s.name}
                  </span>
                </td>
                <td>{s.admission_no ?? '—'}</td>
                <td>
                  <input aria-label={`Target for ${s.name}`} type="number" min={0} max={100} placeholder={String(list.data?.school_target)} defaultValue={s.target ?? ''} className={`${input} w-24`}
                    onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== s.target) set.mutate({ id: s.student_id, target: v }); }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager page={page} total={list.data?.total ?? 0} size={10} set={setPage} />
      <ErrorNote error={set.error} />
    </section>
  );
}

// ---------------------------------------------------------------- history
interface Version { version: number; saved: string; by: string; note: string; changes: { label: string; old: unknown; new: unknown }[] }
const show = (v: unknown) => (v === null || v === undefined ? 'none' : v === true ? 'on' : v === false ? 'off' : String(v));

function HistoryTab() {
  const [page, setPage] = useState(1);
  const q = useQuery<{ items: Version[]; total: number }>({ queryKey: ['settings', 'history', page], queryFn: () => api('GET', `/settings/history?page=${page}&page_size=10`), placeholderData: (p) => p });
  if (q.isError) return <ErrorNote error={q.error} />;
  return (
    <section className={card}>
      <Head title="History" note="Every settings change, newest first, so you can always see what applied when." />
      <ol className="mt-4 space-y-4">
        {q.data?.items.map((v) => (
          <li key={v.version} className="border-l-2 border-neutral-200 pl-4 text-sm">
            <p><span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold">Version {v.version}</span> · {new Date(v.saved).toLocaleString()} · {v.by}</p>
            {v.changes.length > 0 ? (
              <ul className="mt-1 list-disc pl-5 text-neutral-700">
                {v.changes.map((c, i) => <li key={i}>{c.label}: <span className="line-through">{show(c.old)}</span> → <strong>{show(c.new)}</strong></li>)}
              </ul>
            ) : <p className="mt-1 text-neutral-700">{v.note}</p>}
          </li>
        ))}
      </ol>
      <Pager page={page} total={q.data?.total ?? 0} size={10} set={setPage} />
    </section>
  );
}

const TABS = [['thresholds', 'Thresholds'], ['types', 'Assessment types'], ['rules', 'Recommendation rules'], ['targets', 'Student targets'], ['history', 'History']] as const;

export default function SettingsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('thresholds');
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="text-sm text-neutral-500 hover:underline">← Back</Link>
            <div>
              <h1 className="text-xl font-semibold">Rules and settings</h1>
              <p className="text-xs text-neutral-500">Risk thresholds, test weights and recommendation rules. Changing them changes the predictions.</p>
            </div>
          </div>
          <div role="tablist" className="flex flex-wrap gap-1 border-b border-neutral-200">
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === id ? 'border-[var(--theme-primary)] font-semibold text-[var(--theme-primary)]' : 'border-transparent font-medium text-neutral-600 hover:text-[var(--theme-primary)]'}`}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'thresholds' && <ThresholdsTab />}
          {tab === 'types' && <TypesTab />}
          {tab === 'rules' && <RulesTab />}
          {tab === 'targets' && <TargetsTab />}
          {tab === 'history' && <HistoryTab />}
        </div>
      )}
    </RoleShell>
  );
}
