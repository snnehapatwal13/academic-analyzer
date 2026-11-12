import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import AcademicsPage from './page';

afterEach(() => vi.restoreAllMocks());

const years = [
  { id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_current: true, classes: 1 },
  { id: 2, label: '2027-28', start_date: '2027-04-01', end_date: '2028-03-31', is_current: false, classes: 0 },
];
const classes = { items: [{ id: 5, grade: 9, academic_year: '2026-27', sections: ['A'], subjects: 4, students: 0 }], total: 1 };

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/academics/years')) return respond(200, years);
    if (url.includes('/academics/classes?')) return respond(200, classes);
    if (url.endsWith('/sections')) return respond(200, [{ id: 9, name: 'A', students: 0 }]);
    return respond(200, {});
  });
}

it('shows years with the current one marked, and classes with their sections', async () => {
  mockApi();
  renderWithClient(<AcademicsPage />);
  expect(await screen.findByText('Current')).toBeInTheDocument();
  expect(await screen.findByText('Class 9')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Make 2027-28 current' })).toBeInTheDocument();
});

it('adds a class from the template', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' && url.endsWith('/academics/classes') ? respond(201, {}) : undefined));
  renderWithClient(<AcademicsPage />);
  await userEvent.type(await screen.findByLabelText('Class'), '10');
  await userEvent.click(screen.getByRole('button', { name: 'Add class' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ grade: 10, academic_year: '2026-27', from_template: true });
});

it('shows the server message when a class cannot be deleted', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockApi((url, init) => (init?.method === 'DELETE' ? respond(409, { detail: 'Class 9 has students enrolled, so it cannot be deleted.' }) : undefined));
  renderWithClient(<AcademicsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Class 9 2026-27' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('has students enrolled');
});

it('opens a class to manage its sections', async () => {
  mockApi();
  renderWithClient(<AcademicsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sections of Class 9 2026-27' }));
  expect(await screen.findByLabelText('New section for Class 9')).toBeInTheDocument();
  expect(screen.getByText(/Section A/)).toBeInTheDocument();
});
