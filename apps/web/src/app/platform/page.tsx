'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import RoleShell from '@/components/RoleShell';
import { api } from '@/lib/api';
import { ROLE_HOME, useSession } from '@/lib/auth';
import { t } from '@/lib/i18n';

interface Board {
  board: string;
  grades: number[];
}
interface SchoolRow {
  id: number;
  name: string;
  board: string;
  academic_year: string;
  classes: number;
  subjects: number;
  admins: number;
}
interface SchoolList {
  items: SchoolRow[];
  total: number;
  page: number;
  page_size: number;
}

const PAGE_SIZE = 10;
const input = 'mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal';

function CreateSchoolForm() {
  const qc = useQueryClient();
  const boards = useQuery<Board[]>({ queryKey: ['boards'], queryFn: () => api<Board[]>('GET', '/platform/boards') });
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<{ name: string; classes_created: number; admin_invited: string }>('POST', '/platform/schools', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schools'] }),
  });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    create.mutate(
      {
        name: f.get('name'),
        board: f.get('board'),
        academic_year_start: f.get('academic_year_start'),
        admin_name: f.get('admin_name'),
        admin_email: f.get('admin_email'),
      },
      { onSuccess: () => form.reset() },
    );
  }

  const done = create.data;
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6">
      <h2 className="text-sm font-semibold">{t('platform.create.title')}</h2>
      <p className="mt-1 text-sm text-neutral-600">
        {t('platform.create.intro')}
      </p>
      <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium sm:col-span-2">
          {t('platform.create.name')}
          <input name="name" required maxLength={200} className={input} />
        </label>
        <label className="text-sm font-medium">
          {t('platform.create.board')}
          <select name="board" required className={input} defaultValue="CBSE">
            {(boards.data ?? [{ board: 'CBSE', grades: [] }]).map((b) => (
              <option key={b.board} value={b.board}>
                {b.board}
                {b.grades.length ? ` (${t('platform.create.classCount', { grades: b.grades.join(', ') })})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          {t('platform.create.year')}
          <input name="academic_year_start" type="date" required defaultValue={`${new Date().getFullYear()}-04-01`} className={input} />
        </label>
        <label className="text-sm font-medium">
          {t('platform.create.adminName')}
          <input name="admin_name" required maxLength={200} className={input} />
        </label>
        <label className="text-sm font-medium">
          {t('platform.create.adminEmail')}
          <input name="admin_email" type="email" required className={input} />
        </label>
        <div className="sm:col-span-2">
          {create.isError && (
            <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {(create.error as Error).message}
            </p>
          )}
          {done && !create.isPending && (
            <p role="status" className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              {t('platform.create.done', { name: done.name, classes: done.classes_created === 1 ? t('platform.create.class1') : t('platform.create.classesN', { n: done.classes_created }), email: done.admin_invited })}
            </p>
          )}
          <button disabled={create.isPending} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {create.isPending ? t('platform.create.submitting') : t('platform.create.submit')}
          </button>
        </div>
      </form>
    </section>
  );
}

function SchoolsTable() {
  const router = useRouter();
  const session = useSession();
  const [opening, setOpening] = useState<number | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery<SchoolList>({
    queryKey: ['schools', q, page],
    queryFn: () => api<SchoolList>('GET', `/platform/schools?page=${page}&page_size=${PAGE_SIZE}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    placeholderData: (prev) => prev,
  });
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  async function open(id: number) {
    setOpening(id);
    setOpenError(null);
    try {
      const m = await session.switchSchool(id);
      router.replace(ROLE_HOME[m.role]);
    } catch (e) {
      setOpenError((e as Error).message);
      setOpening(null);
    }
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">{list.data ? t('platform.list.titleCount', { n: list.data.total }) : t('platform.list.title')}</h2>
        <input
          aria-label={t('platform.list.search')}
          placeholder={t('platform.list.searchHint')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="ml-auto w-56 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
        />
      </div>
      {openError && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {openError}
        </p>
      )}
      {list.isError ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {(list.error as Error).message}
        </p>
      ) : list.isLoading ? (
        <p className="mt-4 text-sm text-neutral-500">{t('common.loading')}</p>
      ) : list.data && list.data.items.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{q ? t('platform.list.noMatch') : t('platform.list.empty')}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-500">
              <tr>
                <th className="py-2 pr-4">{t('platform.col.school')}</th>
                <th className="pr-4">{t('platform.col.board')}</th>
                <th className="pr-4">{t('platform.col.year')}</th>
                <th className="pr-4">{t('platform.col.classes')}</th>
                <th className="pr-4">{t('platform.col.subjects')}</th>
                <th className="pr-4">{t('platform.col.admins')}</th>
                <th>
                  <span className="sr-only">{t('common.open')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((s) => (
                <tr key={s.id} className="border-t border-neutral-100">
                  <td className="py-2 pr-4 font-medium">{s.name}</td>
                  <td className="pr-4">{s.board}</td>
                  <td className="pr-4">{s.academic_year}</td>
                  <td className="pr-4">{s.classes}</td>
                  <td className="pr-4">{s.subjects}</td>
                  <td className="pr-4">{s.admins === 0 ? <span className="text-amber-700">{t('platform.pending')}</span> : s.admins}</td>
                  <td className="py-1 text-right">
                    <button
                      onClick={() => open(s.id)}
                      disabled={opening !== null}
                      aria-label={t('platform.openAria', { name: s.name })}
                      className="rounded-lg border border-neutral-300 px-3 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-60"
                    >
                      {opening === s.id ? t('platform.opening') : t('common.open')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-neutral-300 px-3 py-1 disabled:opacity-40">
            {t('common.previous')}
          </button>
          <span>
            {t('common.pageOf', { page, pages })}
          </span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border border-neutral-300 px-3 py-1 disabled:opacity-40">
            {t('common.next')}
          </button>
        </div>
      )}
    </section>
  );
}

type Key = Parameters<typeof t>[0];
const READY: { title: Key; desc: Key; items: (Key | string)[] }[] = [
  { title: 'platform.ready.boards.title', desc: 'platform.ready.boards.desc', items: ['platform.ready.boards.cbse', 'platform.ready.boards.icse', 'platform.ready.boards.igcse', 'platform.ready.boards.state'] },
  { title: 'platform.ready.subjects.title', desc: 'platform.ready.subjects.desc', items: ['platform.ready.subjects.en', 'platform.ready.subjects.maths', 'platform.ready.subjects.sci', 'platform.ready.subjects.ss', 'platform.ready.subjects.hi', 'platform.ready.subjects.cs'] },
  { title: 'platform.ready.roles.title', desc: 'platform.ready.roles.desc', items: ['platform.ready.roles.admin', 'platform.ready.roles.teacher', 'platform.ready.roles.student', 'platform.ready.roles.parent'] },
  { title: 'platform.ready.bulk.title', desc: 'platform.ready.bulk.desc', items: ['platform.ready.bulk.teachers', 'platform.ready.bulk.students', 'platform.ready.bulk.parents'] },
];

function ReadyForEverySchool() {
  return (
    <section>
      <h2 className="text-sm font-semibold text-[#222222]">{t('platform.ready.title')}</h2>
      <p className="mb-3 text-xs text-neutral-500">{t('platform.ready.sub')}</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {READY.map((r) => (
          <div key={r.title} className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-[#222222]">{t(r.title)}</h3>
            <p className="mt-1 text-xs text-neutral-500">{t(r.desc)}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {r.items.map((i) => (
                <span key={i} className="rounded-full bg-[var(--tc-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--theme-primary)]">{i.startsWith('platform.') ? t(i as Key) : i}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function PlatformHome() {
  return (
    <RoleShell allow={['super_admin']} title={t('platform.title')} wide>
      {() => (
        <div className="space-y-5">
          <ReadyForEverySchool />
          <CreateSchoolForm />
          <SchoolsTable />
        </div>
      )}
    </RoleShell>
  );
}
