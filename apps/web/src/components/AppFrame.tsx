'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import Icon from '@/components/Icon';

export interface NavItem { href: string; label: string; hint?: string; icon?: string; sub?: { href: string; label: string; hint?: string }[] }

/** Whether the sidebar is open on a small screen. RoleShell owns it; the header's menu button flips it. */
export const SidebarCtx = createContext<{ open: boolean; setOpen: (v: boolean) => void }>({ open: false, setOpen: () => undefined });

export function NavLinks({ items, label, children }: { items: NavItem[]; label: string; children?: React.ReactNode }) {
  const path = usePathname();
  const { setOpen } = useContext(SidebarCtx);
  // a one-segment link ("/teacher") is the section's home: it is active only on that exact page
  const active = (href: string) => (href.split('/').filter(Boolean).length <= 1 ? path === href : path.startsWith(href));
  return (
    <nav aria-label={label}>
      {items.map((n) => (n.sub && n.sub.length > 0
        ? <NavGroup key={n.href} item={n} path={path} active={active} close={() => setOpen(false)} />
        : (
          <Link key={n.href} href={n.href} title={n.hint} aria-current={active(n.href) ? 'page' : undefined} className="nav-link-btn" onClick={() => setOpen(false)}>
            <Icon name={n.icon ?? 'home'} />
            <span>{n.label}</span>
          </Link>
        )))}
      {children}
    </nav>
  );
}

/** A menu entry with a drop-down of pages under it. The label opens the section's own page; the arrow folds the list. */
function NavGroup({ item, path, active, close }: { item: NavItem; path: string; active: (href: string) => boolean; close: () => void }) {
  const inside = path === item.href || path.startsWith(item.href + '/');
  const [open, setOpen] = useState(inside);
  useEffect(() => { if (inside) setOpen(true); }, [inside]);
  return (
    <div>
      <div className="nav-link-btn nav-group-head" aria-current={path === item.href ? 'page' : undefined} data-inside={inside}>
        <Link href={item.href} title={item.hint} className="flex min-w-0 flex-1 items-center gap-2" onClick={close}>
          <Icon name={item.icon ?? 'home'} />
          <span>{item.label}</span>
        </Link>
        <button type="button" aria-label={`${open ? 'Hide' : 'Show'} ${item.label} list`} aria-expanded={open} onClick={() => setOpen(!open)} className="nav-chevron" data-open={open}>
          <Icon name="chevron" />
        </button>
      </div>
      {open && (
        <ul className="nav-sub" aria-label={item.label}>
          {item.sub!.map((c) => (
            <li key={c.href}>
              <Link href={c.href} title={c.hint} aria-current={active(c.href) ? 'page' : undefined} className="nav-sub-link" onClick={close}>{c.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Sidebar on the left, scrolling page on the right. `top` holds role-specific controls (class picker, child picker). */
export default function AppFrame({ nav, navLabel, top, bottom, ariaLabel, children }:
  { nav?: NavItem[]; navLabel?: string; top?: React.ReactNode; bottom?: React.ReactNode; ariaLabel?: string; children: React.ReactNode }) {
  const { open, setOpen } = useContext(SidebarCtx);
  const path = usePathname();
  useEffect(() => setOpen(false), [path, setOpen]);
  return (
    <div className="app-body">
      <aside className="app-sidebar" data-open={open} aria-label={ariaLabel ?? 'Menu'}>
        {top}
        {nav && <NavLinks items={nav} label={navLabel ?? 'Pages'}>{bottom}</NavLinks>}
        {!nav && bottom}
      </aside>
      <div className="app-scrim" data-open={open} onClick={() => setOpen(false)} aria-hidden="true" />
      <section className="main-content"><div className="page-inner">{children}</div></section>
    </div>
  );
}
