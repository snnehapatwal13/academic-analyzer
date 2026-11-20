'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect } from 'react';
import Icon from '@/components/Icon';

export interface NavItem { href: string; label: string; hint?: string; icon?: string }

/** Whether the sidebar is open on a small screen. RoleShell owns it; the header's menu button flips it. */
export const SidebarCtx = createContext<{ open: boolean; setOpen: (v: boolean) => void }>({ open: false, setOpen: () => undefined });

export function NavLinks({ items, label, children }: { items: NavItem[]; label: string; children?: React.ReactNode }) {
  const path = usePathname();
  const { setOpen } = useContext(SidebarCtx);
  // a one-segment link ("/teacher") is the section's home: it is active only on that exact page
  const active = (href: string) => (href.split('/').filter(Boolean).length <= 1 ? path === href : path.startsWith(href));
  return (
    <nav aria-label={label}>
      {items.map((n) => (
        <Link key={n.href} href={n.href} title={n.hint} aria-current={active(n.href) ? 'page' : undefined} className="nav-link-btn" onClick={() => setOpen(false)}>
          <Icon name={n.icon ?? 'home'} />
          <span>{n.label}</span>
        </Link>
      ))}
      {children}
    </nav>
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
