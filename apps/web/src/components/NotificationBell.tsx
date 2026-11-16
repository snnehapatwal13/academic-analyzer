'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';

interface NotifItem {
  id: number; kind: string; title: string; body: string;
  entity_type: string | null; entity_id: number | null;
  read: boolean; created_at: string;
}
interface NotifList { total: number; unread: number; items: NotifItem[] }

const KIND_ICON: Record<string, string> = {
  request: '📋',
  risk_high: '⚠️',
  reassessment: '📝',
  marks_published: '✅',
};

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  const q = useQuery<NotifList>({
    queryKey: ['notifications'],
    queryFn: () => api('GET', '/notifications?page_size=20'),
    refetchInterval: 30000,
  });

  const markRead = useMutation({
    mutationFn: (id: number) => api('PATCH', `/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAll = useMutation({
    mutationFn: () => api('POST', '/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    function mouseHandler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function keyHandler(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', mouseHandler);
    document.addEventListener('keydown', keyHandler);
    return () => {
      document.removeEventListener('mousedown', mouseHandler);
      document.removeEventListener('keydown', keyHandler);
    };
  }, []);

  const unread = q.data?.unread ?? 0;

  return (
    <div ref={ref} className="relative">
      <button
        aria-label={unread > 0 ? t('bell.titleUnread', { n: unread }) : t('bell.title')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-8 w-8 items-center justify-center rounded-lg hover:bg-neutral-100"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5 text-neutral-600">
          <path d="M10 2a6 6 0 00-6 6v2.586l-.707.707A1 1 0 004 13h12a1 1 0 00.707-1.707L16 10.586V8a6 6 0 00-6-6zM10 18a3 3 0 01-3-3h6a3 3 0 01-3 3z" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label={t('bell.title')} className="absolute right-0 top-10 z-50 w-80 rounded-2xl border border-neutral-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <h2 className="text-sm font-semibold">{t('bell.title')}</h2>
            {unread > 0 && (
              <button onClick={() => markAll.mutate()} className="text-xs text-neutral-500 hover:text-neutral-800">
                {t('bell.markAll')}
              </button>
            )}
          </div>
          <ul className="max-h-80 overflow-y-auto" aria-label={t('bell.list')}>
            {q.data?.items.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-neutral-500">{t('bell.none')}</li>
            )}
            {q.data?.items.map((n) => (
              <li key={n.id} className="border-b border-neutral-50">
                <button
                  className={`flex w-full gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-neutral-50 ${n.read ? 'opacity-60' : ''}`}
                  onClick={() => { if (!n.read) markRead.mutate(n.id); setOpen(false); }}
                  aria-label={n.read ? n.title : t('bell.itemUnread', { title: n.title })}
                >
                  <span className="mt-0.5 text-base" aria-hidden="true">{KIND_ICON[n.kind] ?? '🔔'}</span>
                  <div className="min-w-0 flex-1 text-left">
                    <p className={`truncate text-xs font-semibold ${n.read ? 'text-neutral-500' : 'text-neutral-900'}`}>{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-neutral-500">{n.body}</p>
                    <p className="mt-1 text-[10px] text-neutral-500">{new Date(n.created_at).toLocaleString()}</p>
                  </div>
                  {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
