import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import ClassesPage from './page';

afterEach(() => vi.restoreAllMocks());

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/academics/years')) return respond(200, [{ id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_current: true, classes: 1 }]);
    if (url.includes('/academics/classes?')) return respond(200, { items: [{ id: 5, grade: 9, academic_year: '2026-27', sections: ['A'], subjects: 4, students: 0 }], total: 1 });
    if (url.endsWith('/sections')) return respond(200, [{ id: 9, name: 'A', students: 0 }]);
    return respond(200, {});
  });
}

it('shows the fixed classes I–XII and sections, but no years form or subjects', async () => {
  mockApi();
  renderWithClient(<ClassesPage />);
  expect(await screen.findByText('Class IX')).toBeInTheDocument();
  expect(screen.getByText('Class XII')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add year' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Subjects of/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'Subjects' })).not.toBeInTheDocument();
});

it('sets up the classes a year is missing', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' && url.endsWith('/academics/classes') ? respond(201, {}) : undefined));
  renderWithClient(<ClassesPage />);
  await userEvent.click(await screen.findByRole('button', { name: /^Set up Class I, II/ }));
  await waitFor(() => expect(spy.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST').length).toBe(11));
});

it('opens a class to manage its sections', async () => {
  mockApi();
  renderWithClient(<ClassesPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sections of Class IX 2026-27' }));
  expect(await screen.findByLabelText('New section for Class IX')).toBeInTheDocument();
});
