'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import Icon from '@/components/Icon';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';

type Tone = 'blue' | 'green' | 'orange' | 'rose' | 'violet';
interface Stat {
  label: string;
  value: string | number;
  tone: Tone;
}
interface MasterCard {
  href: string;
  icon: string;
  title: string;
  desc: string;
  add?: { href: string; label: string };
  stats?: Stat[];
}

const TONE: Record<Tone, { tile: string; num: string }> = {
  blue: { tile: 'bg-blue-50/70', num: 'text-blue-600' },
  green: { tile: 'bg-green-50/70', num: 'text-green-600' },
  orange: { tile: 'bg-orange-50/70', num: 'text-orange-600' },
  rose: { tile: 'bg-rose-50/70', num: 'text-rose-600' },
  violet: { tile: 'bg-violet-50/70', num: 'text-violet-600' },
};

/** Live numbers for the cards; a number stays a dash until it has loaded. */
function useCounts() {
  const classes = useQuery<{ items: unknown[]; total: number }>({ queryKey: ['academics', 'classes', 'all'], queryFn: () => api('GET', '/academics/classes?page_size=100') });
  const students = useQuery<{ total: number }>({ queryKey: ['home', 'students'], queryFn: () => api('GET', '/people/students?page_size=1') });
  const teachers = useQuery<{ teachers: unknown[]; pending: unknown[] }>({ queryKey: ['teachers', 'list'], queryFn: () => api('GET', '/people/teachers') });
  return {
    classes: classes.data ? classes.data.total ?? classes.data.items.length : '–',
    students: students.data ? students.data.total : '–',
    teachers: teachers.data ? teachers.data.teachers.length : '–',
    pending: teachers.data ? teachers.data.pending.length : '–',
  };
}

function masters(n: ReturnType<typeof useCounts>): MasterCard[] {
  return [
    { href: '/admin/academics', icon: 'building', title: 'Academic years & classes', desc: 'The current year, fixed classes I–XII and their sections (A, B, C).', add: { href: '/admin/academics', label: 'Add year' },
      stats: [{ label: 'Classes', value: n.classes, tone: 'blue' }] },
    { href: '/admin/curriculum', icon: 'book', title: 'Subjects & topics', desc: 'What is taught. Start from the common subjects, then set topics and exam weights.', add: { href: '/admin/curriculum', label: 'Add subject' },
      stats: [{ label: 'Ready-made', value: 16, tone: 'green' }] },
    { href: '/admin/students', icon: 'users', title: 'Students', desc: 'Add students one by one or import a whole class from a CSV file.', add: { href: '/admin/students', label: 'Add / import' },
      stats: [{ label: 'Active', value: n.students, tone: 'violet' }] },
    { href: '/admin/teachers', icon: 'users', title: 'Teachers', desc: 'Invite teachers one by one or upload many together, then assign them to classes.', add: { href: '/admin/teachers', label: 'Add / bulk upload' },
      stats: [{ label: 'Teachers', value: n.teachers, tone: 'green' }, { label: 'Invited', value: n.pending, tone: 'orange' }] },
    { href: '/admin/assessments', icon: 'edit', title: 'Assessments', desc: 'Plan tests and tag each question to a topic. Marks feed the predictions.', add: { href: '/admin/assessments', label: 'Create test' } },
    { href: '/admin/settings', icon: 'sliders', title: 'Prediction settings', desc: 'Risk thresholds, pass marks, assessment type weights and student targets.' },
  ];
}

function CardGrid({ cards }: { cards: MasterCard[] }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((c) => (
        <div key={c.href} className="group flex flex-col rounded-2xl border border-neutral-200/80 bg-white p-5 transition hover:border-neutral-300 hover:shadow-[0_4px_16px_rgba(0,0,0,0.05)]">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tc-tint)] text-[var(--theme-primary)]">
              <Icon name={c.icon} className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold leading-tight text-[#222222]">{c.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-neutral-500">{c.desc}</p>
            </div>
          </div>
          {c.stats && (
            <div className="mt-4 grid grid-flow-col auto-cols-fr gap-2">
              {c.stats.map((st) => (
                <div key={st.label} className={`flex items-baseline gap-2 rounded-lg px-3 py-2 ${TONE[st.tone].tile}`}>
                  <span className={`text-lg font-semibold leading-none ${TONE[st.tone].num}`}>{st.value}</span>
                  <span className="text-[11px] text-neutral-500">{st.label}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-auto flex items-center justify-between pt-4">
            <Link href={c.href} className="text-xs font-semibold text-[#222222] hover:text-[var(--theme-primary)]">Open →</Link>
            {c.add && <Link href={c.add.href} className="rounded-md border border-[var(--theme-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--theme-primary)] hover:bg-[var(--tc-tint)]">+ {c.add.label}</Link>}
          </div>
        </div>
      ))}
    </div>
  );
}


export default function MasterSetupPage() {
  const counts = useCounts();
  return (
    <RoleShell allow={['school_admin']} title="School admin" wide>
      {() => (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-semibold">Master setup</h1>
            <p className="text-xs text-neutral-500">The basics every school needs, in order. Finish these before teachers enter marks.</p>
          </div>
          <CardGrid cards={masters(counts)} />
        </div>
      )}
    </RoleShell>
  );
}
