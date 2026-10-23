'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

interface Child { id: number; name: string }
interface ChildCtx { children: Child[]; child: Child | null; setChild: (id: number) => void }

const KEY = 'parent.childId';
const read = () => { try { return window.localStorage.getItem(KEY); } catch { return null; } };
const write = (v: string) => { try { window.localStorage.setItem(KEY, v); } catch { /* blocked */ } };

const Ctx = createContext<ChildCtx | null>(null);

export function ChildProvider({ items, children }: { items: Child[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { const v = Number(read()); if (v) setPicked(v); }, []);
  const child = items.find((c) => c.id === picked) ?? items[0] ?? null;
  const setChild = useCallback((id: number) => { setPicked(id); write(String(id)); }, []);
  return <Ctx.Provider value={{ children: items, child, setChild }}>{children}</Ctx.Provider>;
}

export function useChild(): ChildCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useChild must be inside ChildProvider');
  return v;
}
