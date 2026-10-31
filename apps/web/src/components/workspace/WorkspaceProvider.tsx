'use client';

import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';

export interface ClassRow {
  class_id: number;
  grade: number;
  academic_year: string;
}
interface Mine {
  class_id: number;
  section: string | null;
}
interface Workspace {
  classes: ClassRow[];
  loading: boolean;
  cls: ClassRow | null;
  classId: number | null;
  section: string; // '' = every section I may see
  sections: string[];
  subjects: { id: number; name: string }[];
  setClassId: (id: number) => void;
  setSection: (s: string) => void;
}

const Ctx = createContext<Workspace | null>(null);
const KEY_CLASS = 'workspace.class';
const KEY_SECTION = 'workspace.section';

const read = (k: string): string | null => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* private window or blocked storage: the choice just is not remembered */
  }
};

/** Which class and section the teacher is looking at, remembered between visits. A teacher is offered only what they teach. */
export function WorkspaceProvider({ children, restrictToMine = true }: { children: React.ReactNode; restrictToMine?: boolean }) {
  const classesQ = useQuery<ClassRow[]>({ queryKey: ['workspace', 'classes'], queryFn: () => api('GET', '/classes') });
  const mineQ = useQuery<Mine[]>({ queryKey: ['workspace', 'mine'], queryFn: () => api('GET', '/people/my-assignments'), enabled: restrictToMine });
  const classes = useMemo(() => classesQ.data ?? [], [classesQ.data]);
  const [picked, setPicked] = useState<number | null>(null);
  const [section, setSectionState] = useState('');

  useEffect(() => {
    const c = Number(read(KEY_CLASS));
    if (c) setPicked(c);
    setSectionState(read(KEY_SECTION) ?? '');
  }, []);

  // With no remembered choice, start on the class closest to the final exam (the highest grade) among those the teacher teaches:
  // that is where predictions matter most. Classes come back lowest grade first, so the first one is rarely the right default.
  const fallback = useMemo(() => {
    const taught = restrictToMine ? classes.filter((c) => (mineQ.data ?? []).some((m) => m.class_id === c.class_id)) : classes;
    return [...(taught.length ? taught : classes)].sort((a, b) => b.grade - a.grade)[0]?.class_id ?? null;
  }, [classes, mineQ.data, restrictToMine]);
  const classId = classes.find((c) => c.class_id === picked)?.class_id ?? fallback;
  const secsQ = useQuery<{ id: number; name: string }[]>({
    queryKey: ['workspace', 'sections', classId],
    queryFn: () => api('GET', `/academics/classes/${classId}/sections`),
    enabled: classId !== null,
  });
  const subjectsQ = useQuery<{ id: number; name: string }[]>({
    queryKey: ['workspace', 'subjects', classId],
    queryFn: async () => {
      const tree = await api<{ id: number; name: string }[]>('GET', `/curriculum/classes/${classId}`);
      return Array.isArray(tree) ? tree.map((t) => ({ id: t.id, name: t.name })) : [];
    },
    enabled: classId !== null,
  });
  const sections = useMemo(() => {
    const all = (secsQ.data ?? []).map((s) => s.name);
    if (!restrictToMine) return all;
    const mine = (mineQ.data ?? []).filter((m) => m.class_id === classId);
    return mine.some((m) => m.section === null) ? all : all.filter((n) => mine.some((m) => m.section === n));
  }, [secsQ.data, mineQ.data, classId, restrictToMine]);

  const setClassId = useCallback((id: number) => {
    setPicked(id);
    setSectionState('');
    write(KEY_CLASS, String(id));
    write(KEY_SECTION, '');
  }, []);
  const setSection = useCallback((s: string) => {
    setSectionState(s);
    write(KEY_SECTION, s);
  }, []);

  const value: Workspace = {
    classes,
    loading: classesQ.isLoading || (restrictToMine && mineQ.isLoading),
    cls: classes.find((c) => c.class_id === classId) ?? null,
    classId,
    section: sections.includes(section) ? section : '',
    sections,
    subjects: subjectsQ.data ?? [],
    setClassId,
    setSection,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkspace must be used inside a WorkspaceProvider');
  return v;
}
