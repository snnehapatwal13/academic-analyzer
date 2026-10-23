'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { HELP } from './helpContent';
import { useWorkspace } from './WorkspaceProvider';

export const NAV: { href: string; label: string }[] = [
  { href: '/teacher', label: 'Dashboard' },
  { href: '/teacher/risk-queue', label: 'Risk queue' },
  { href: '/teacher/heatmap', label: 'Topic heatmap' },
  { href: '/teacher/interventions', label: 'Practice tracker' },
  { href: '/teacher/reports', label: 'Reports' },
  { href: '/teacher/what-if', label: 'What-if' },
  { href: '/teacher/assessments', label: 'Assessments' },
];

const select = 'w-full rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm';

function HelpDrawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside role="dialog" aria-label="Help" className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center">
          <h2 className="text-base font-semibold">What the words mean</h2>
          <button className="ml-auto rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100" onClick={onClose}>
            Close
          </button>
        </div>
        <dl className="mt-4 space-y-4 text-sm">
          {HELP.map((h) => (
            <div key={h.term}>
              <dt className="font-semibold">{h.term}</dt>
              <dd className="mt-0.5 text-neutral-600">{h.text}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}

/** The teacher's frame: a sidebar with the class and section choice, the pages, and a help drawer. */
export default function TeacherWorkspace({ children }: { children: React.ReactNode }) {
  const ws = useWorkspace();
  const path = usePathname();
  const [help, setHelp] = useState(false);
  const active = (href: string) => (href === '/teacher' ? path === '/teacher' : path.startsWith(href));
  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <aside className="md:w-56 md:shrink-0" aria-label="Workspace">
        <div className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3">
          {ws.loading ? (
            <p className="text-sm text-neutral-500">Loading…</p>
          ) : ws.classes.length === 0 ? (
            <p className="text-sm text-neutral-600">You have no classes assigned yet. Ask your school administrator to assign you.</p>
          ) : (
            <>
              <label className="block text-xs font-semibold uppercase text-neutral-500">
                Class
                <select aria-label="Class" className={`${select} mt-1 font-normal normal-case`} value={ws.classId ?? ''} onChange={(e) => ws.setClassId(Number(e.target.value))}>
                  {ws.classes.map((c) => (
                    <option key={c.class_id} value={c.class_id}>
                      Class {c.grade} · {c.academic_year}
                    </option>
                  ))}
                </select>
              </label>
              {ws.sections.length > 0 && (
                <label className="block text-xs font-semibold uppercase text-neutral-500">
                  Section
                  <select aria-label="Section" className={`${select} mt-1 font-normal normal-case`} value={ws.section} onChange={(e) => ws.setSection(e.target.value)}>
                    <option value="">All my sections</option>
                    {ws.sections.map((s) => (
                      <option key={s} value={s}>
                        Section {s}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
        </div>
        <nav className="mt-3 flex gap-1 overflow-x-auto md:flex-col" aria-label="Pages">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? 'page' : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${active(n.href) ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}
            >
              {n.label}
            </Link>
          ))}
          <button className="rounded-lg px-3 py-2 text-left text-sm font-medium text-neutral-700 hover:bg-neutral-100" onClick={() => setHelp(true)}>
            Help
          </button>
        </nav>
      </aside>
      <section className="min-w-0 flex-1">{children}</section>
      {help && <HelpDrawer onClose={() => setHelp(false)} />}
    </div>
  );
}
