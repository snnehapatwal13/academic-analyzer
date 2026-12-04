'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { api } from '@/lib/api';
import { classLabel } from '@/lib/classLabel';

interface ClassItem { id: number; grade: number; sections: string[]; subjects: number; students: number }
interface Analytics {
  class_risk: { High: number; Medium: number; Low: number; total: number }[];
  weak_topics: { topic_id: number; topic: string; subject: string; avg_pct: number }[];
  needs_help?: { counts: { High: number; Medium: number }; students: HelpRow[] };
}
interface HelpRow { student_id: number; name: string; grade: number; risk: 'High' | 'Medium'; low: number; high: number; focus: string | null }
interface Req { status: string }

const dash = '–';

function Tile({ value, label, tone }: { value: string | number; label: string; tone: string }) {
  return (
    <div className="rounded-lg bg-neutral-50 px-2 py-3 text-center">
      <p className={`text-xl font-semibold leading-none ${tone}`}>{value}</p>
      <p className="mt-1.5 text-[11px] text-neutral-500">{label}</p>
    </div>
  );
}

function Bar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs text-[#222222]">
        <span>{label} <strong className="font-semibold">{value}</strong></span>
        <span className="text-neutral-500">{pct}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Panel({ icon, title, href, children, wide = false }: { icon: string; title: string; href?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`flex flex-col rounded-2xl border border-neutral-200/80 bg-white p-5 ${wide ? 'md:col-span-2' : ''}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--tc-tint)] text-[var(--theme-primary)]"><Icon name={icon} className="h-4 w-4" /></span>
        <h3 className="text-sm font-semibold text-[#222222]">{title}</h3>
        {href && <Link href={href} className="ml-auto text-xs font-semibold text-[var(--theme-primary)] hover:underline">View →</Link>}
      </div>
      <div className="mt-4 flex-1 space-y-3">{children}</div>
    </section>
  );
}

/** A live summary of the school: people, classes, risk, requests and the weakest topics. */
export default function Overview() {
  const classes = useQuery<{ items: ClassItem[] }>({ queryKey: ['academics', 'classes', 'current'], queryFn: () => api('GET', '/academics/classes?page_size=100&year=current') });
  const active = useQuery<{ total: number }>({ queryKey: ['home', 'students'], queryFn: () => api('GET', '/people/students?page_size=1') });
  const gone = useQuery<{ total: number }>({ queryKey: ['home', 'withdrawn'], queryFn: () => api('GET', '/people/students?status=withdrawn&page_size=1') });
  const teachers = useQuery<{ teachers: { assignments: number }[]; pending: unknown[] }>({ queryKey: ['teachers', 'list'], queryFn: () => api('GET', '/people/teachers') });
  const reqs = useQuery<Req[]>({ queryKey: ['student-requests', 'staff'], queryFn: () => api('GET', '/student-requests') });
  const an = useQuery<Analytics>({ queryKey: ['admin', 'analytics'], queryFn: () => api('GET', '/school-analytics') });

  const cl = classes.data?.items ?? [];
  const risk = (an.data?.class_risk ?? []).reduce((a, c) => ({ High: a.High + c.High, Medium: a.Medium + c.Medium, Low: a.Low + c.Low, total: a.total + c.total }), { High: 0, Medium: 0, Low: 0, total: 0 });
  const t = teachers.data?.teachers ?? [];
  const assigned = t.filter((x) => x.assignments > 0).length;
  const rq = Array.isArray(reqs.data) ? reqs.data : [];
  const count = (s: string) => rq.filter((r) => r.status === s).length;
  const weak = (an.data?.weak_topics ?? []).slice(0, 4);
  const help = an.data?.needs_help;

  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      <Panel icon="users" title="Student overview" href="/admin/students">
        <div className="grid grid-cols-3 gap-2">
          <Tile value={active.data ? active.data.total : dash} label="Active students" tone="text-green-600" />
          <Tile value={gone.data ? gone.data.total : dash} label="Withdrawn" tone="text-neutral-600" />
          <Tile value={an.data ? risk.High : dash} label="High risk" tone="text-red-500" />
        </div>
        <Bar label="Low risk" value={risk.Low} total={risk.total} color="bg-green-400" />
        <Bar label="Medium risk" value={risk.Medium} total={risk.total} color="bg-amber-300" />
        <Bar label="High risk" value={risk.High} total={risk.total} color="bg-red-400" />
      </Panel>

      <Panel icon="alert" title="Students who need help" href="/admin/analytics" wide>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          <Tile value={help ? help.counts.High : dash} label="High risk: weak, act now" tone="text-red-500" />
          <Tile value={help ? help.counts.Medium : dash} label="Medium risk: keep watching" tone="text-amber-600" />
        </div>
        {help && help.students.length === 0 ? (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">Nobody is at medium or high risk right now.</p>
        ) : (
          <ul className="divide-y divide-neutral-100" aria-label="Students who need help">
            {(help?.students ?? []).slice(0, 6).map((r) => (
              <li key={r.student_id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 text-sm">
                <span className="font-medium text-[#222222]">{r.name}</span>
                <span className="text-xs text-neutral-500">{classLabel(r)}</span>
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${r.risk === 'High' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{r.risk}</span>
                <span className="tabular-nums text-xs text-neutral-700">{r.low}–{r.high}% likely</span>
                {r.focus && <span className="text-xs text-neutral-500">focus: {r.focus}</span>}
              </li>
            ))}
          </ul>
        )}
        {help && help.counts.High + help.counts.Medium > 6 && <p className="text-xs text-neutral-500">Showing the 6 most at risk of {help.counts.High + help.counts.Medium}. Each class teacher sees their own full list under At-risk students.</p>}
      </Panel>

      <Panel icon="users" title="Teacher overview" href="/admin/teachers">
        <div className="grid grid-cols-3 gap-2">
          <Tile value={teachers.data ? t.length : dash} label="Teachers" tone="text-green-600" />
          <Tile value={teachers.data ? teachers.data.pending.length : dash} label="Invited" tone="text-orange-500" />
          <Tile value={teachers.data ? t.length - assigned : dash} label="No class yet" tone="text-red-500" />
        </div>
        <Bar label="Teachers with classes" value={assigned} total={t.length} color="bg-blue-400" />
        <p className="text-xs text-neutral-500">Teachers only see the classes you assign them.</p>
      </Panel>

      <Panel icon="building" title="Classes & sections" href="/admin/setup/classes">
        <div className="grid grid-cols-3 gap-2">
          <Tile value={classes.data ? cl.length : dash} label="Classes" tone="text-blue-600" />
          <Tile value={classes.data ? cl.reduce((n, c) => n + c.sections.length, 0) : dash} label="Sections" tone="text-violet-600" />
          <Tile value={classes.data ? cl.reduce((n, c) => n + c.subjects, 0) : dash} label="Subjects" tone="text-green-600" />
        </div>
        {cl.slice(0, 3).map((c) => (
          <Bar key={c.id} label={`${classLabel(c)} · ${c.sections.length} section${c.sections.length === 1 ? '' : 's'} · students`} value={c.students} total={Math.max(1, ...cl.map((x) => x.students))} color="bg-blue-300" />
        ))}
      </Panel>

      <Panel icon="inbox" title="Student requests" href="/admin/requests">
        <div className="grid grid-cols-3 gap-2">
          <Tile value={reqs.data ? count('pending') : dash} label="Pending" tone="text-orange-500" />
          <Tile value={reqs.data ? count('approved') : dash} label="Approved" tone="text-green-600" />
          <Tile value={reqs.data ? count('declined') : dash} label="Declined" tone="text-red-500" />
        </div>
        {count('pending') > 0 ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{count('pending')} request{count('pending') === 1 ? '' : 's'} waiting for a decision.</p>
        ) : (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">Nothing waiting. All requests are answered.</p>
        )}
      </Panel>

      <Panel icon="alert" title="Weakest topics" href="/admin/analytics">
        {weak.length === 0 ? <p className="text-xs text-neutral-500">No marks yet, so no weak topics to show.</p> : weak.map((w) => (
          <Bar key={w.topic_id} label={`${w.topic} · ${w.subject}`} value={Math.round(w.avg_pct)} total={100} color="bg-orange-400" />
        ))}
      </Panel>

      <Panel icon="refresh" title="Quick actions">
        <div className="grid grid-cols-2 gap-2">
          {[['/admin/students', '+ Add student'], ['/admin/teachers', '+ Add teacher'], ['/admin/assessments', '+ Create test'], ['/admin/invitations', 'Invite parents']].map(([h, l]) => (
            <Link key={h} href={h} className="rounded-lg border border-neutral-300 px-3 py-2 text-center text-xs font-semibold text-[#222222] hover:border-[var(--theme-primary)] hover:text-[var(--theme-primary)]">{l}</Link>
          ))}
        </div>
      </Panel>
    </div>
  );
}
