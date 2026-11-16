import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';

export type Role = 'super_admin' | 'school_admin' | 'teacher' | 'student' | 'parent';

export interface Me {
  user: { id: number; name: string; email: string; is_super_admin: boolean };
  school_id: number | null;
  school: string | null;
  role: Role;
  memberships: { school_id: number; school: string; role: Role }[];
  children: { id: number; name: string }[];
  student_id?: number | null;
  /** A platform owner who has opened a school: they see it as its admin and can go back to the platform. */
  acting_as_owner?: boolean;
}

export const ROLE_HOME: Record<Role, string> = {
  super_admin: '/platform',
  school_admin: '/admin',
  teacher: '/teacher',
  student: '/student',
  parent: '/parent',
};

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Platform owner',
  school_admin: 'School admin',
  teacher: 'Teacher',
  student: 'Student',
  parent: 'Parent',
};

/** The signed-in user, or null when nobody is signed in. A 401 is an answer, not an error. */
export function useMe() {
  return useQuery<Me | null>({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api<Me>('GET', '/auth/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useSession() {
  const qc = useQueryClient();
  return {
    async login(email: string, password: string) {
      const me = await api<Me>('POST', '/auth/login', { email, password });
      qc.setQueryData(['me'], me);
      return me;
    },
    async logout() {
      await api('POST', '/auth/logout').catch(() => undefined);
      qc.clear();
    },
    async switchSchool(schoolId: number | null) {
      const me = await api<Me>('POST', '/auth/switch-school', { school_id: schoolId });
      qc.clear();
      qc.setQueryData(['me'], me);
      return me;
    },
    setMe(me: Me) {
      qc.setQueryData(['me'], me);
    },
  };
}
