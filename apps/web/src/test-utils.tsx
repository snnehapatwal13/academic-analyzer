import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { vi } from 'vitest';

export const replace = vi.fn();
export const pathname = { current: '/teacher' };
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useParams: () => ({ token: 'tok123', id: '7' }),
  usePathname: () => pathname.current,
}));

export function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}

export const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
export const me = (role: string, extra: object = {}) => ({
  user: { id: 1, name: 'Kavita Rao', email: 'k@x.test', is_super_admin: false },
  school_id: 1,
  school: 'Greenfield School',
  role,
  memberships: [{ school_id: 1, school: 'Greenfield School', role }],
  children: [],
  ...extra,
});
