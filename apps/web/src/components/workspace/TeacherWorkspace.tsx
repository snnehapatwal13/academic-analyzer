'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import AppFrame from '@/components/AppFrame';
import Icon from '@/components/Icon';
import { t } from '@/lib/i18n';
import { HELP } from './helpContent';
import { useWorkspace } from './WorkspaceProvider';
import { classLabel } from '@/lib/classLabel';

export const NAV: { href: string; label: string; hint?: string; icon: string }[] = [
  { href: '/teacher', label: t('nav.teacher.dashboard'), icon: 'home' },
  { href: '/teacher/students', label: t('nav.teacher.students'), hint: t('nav.teacher.students.hint'), icon: 'users' },
  { href: '/teacher/risk-queue', label: t('nav.teacher.riskQueue'), hint: t('nav.teacher.riskQueue.hint'), icon: 'alert' },
  { href: '/teacher/heatmap', label: t('nav.teacher.heatmap'), hint: t('nav.teacher.heatmap.hint'), icon: 'grid' },
  { href: '/teacher/interventions', label: t('nav.teacher.practice'), hint: t('nav.teacher.practice.hint'), icon: 'edit' },
  { href: '/teacher/assessments', label: t('nav.teacher.assessments'), hint: t('nav.teacher.assessments.hint'), icon: 'book' },
  { href: '/teacher/reports', label: t('nav.teacher.reports'), hint: t('nav.teacher.reports.hint'), icon: 'file' },
  { href: '/teacher/what-if', label: t('nav.teacher.whatIf'), hint: t('nav.teacher.whatIf.hint'), icon: 'sliders' },
  { href: '/teacher/requests', label: t('nav.teacher.requests'), hint: t('nav.teacher.requests.hint'), icon: 'inbox' },
];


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
  const [help, setHelp] = useState(false);
  // the Reports entry opens a drop-down with one line per report
  const reports = useQuery<{ id: string; name: string; description: string }[]>({ queryKey: ['reports', 'catalogue'], queryFn: () => api('GET', '/workspace/reports') });
  const list = Array.isArray(reports.data) ? reports.data : [];
  const nav = NAV.map((n) => (n.href === '/teacher/reports' && list.length > 0 ? { ...n, sub: list.map((r) => ({ href: `/teacher/reports/${r.id}`, label: r.name, hint: r.description })) } : n));
  // the class and section pickers live in the page header (top right); a portal puts them there
  const [slot, setSlot] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => setSlot(document.getElementById('header-slot')), []);
  const picker = (
    <div className="mr-3 flex items-center gap-3 border-r border-neutral-200 pr-4" aria-label="Workspace">
      {ws.loading ? (
        <p className="text-xs text-neutral-500">Loading…</p>
      ) : ws.classes.length === 0 ? (
        <p className="max-w-[220px] text-xs text-neutral-600">You have no classes assigned yet. Ask your school administrator to assign you.</p>
      ) : (
        <>
          <select aria-label="Class" className="h-8 rounded-md border border-neutral-300 bg-white px-3 pr-8 text-xs" value={ws.classId ?? ''} onChange={(e) => ws.setClassId(Number(e.target.value))}>
            {ws.classes.map((c) => (
              <option key={c.class_id} value={c.class_id}>
                {classLabel(c, ws.classes)}
              </option>
            ))}
          </select>
          {ws.sections.length > 0 && (
            <select aria-label="Section" className="h-8 rounded-md border border-neutral-300 bg-white px-3 pr-8 text-xs" value={ws.section} onChange={(e) => ws.setSection(e.target.value)}>
              <option value="">All my sections</option>
              {ws.sections.map((s) => (
                <option key={s} value={s}>
                  Section {s}
                </option>
              ))}
            </select>
          )}
        </>
      )}
    </div>
  );
  const top = slot === undefined ? null : slot ? createPortal(picker, slot) : <div className="sidebar-card">{picker}</div>;
  const helpBtn = (
    <button className="nav-link-btn w-full text-left" onClick={() => setHelp(true)}>
      <Icon name="help" />
      <span>Glossary &amp; help</span>
    </button>
  );
  return (
    <>
      <AppFrame top={top} nav={nav} navLabel="Pages" ariaLabel="Workspace" bottom={helpBtn}>
        <div className="mx-auto max-w-7xl">{children}</div>
      </AppFrame>
      {help && <HelpDrawer onClose={() => setHelp(false)} />}
    </>
  );
}
