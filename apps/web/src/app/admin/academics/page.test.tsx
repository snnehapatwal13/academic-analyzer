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

it('shows years with the current one marked, and the fixed classes I–XII', async () => {
  mockApi();
  renderWithClient(<AcademicsPage />);
  expect(await screen.findByText('Current')).toBeInTheDocument();
  expect(await screen.findByText('Class IX')).toBeInTheDocument();
  expect(screen.getByText('Class XII')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Make 2027-28 current' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Delete Class/ })).not.toBeInTheDocument();
  expect(screen.getAllByLabelText('Academic year')).toHaveLength(1);
});

it('sets up the classes a year is missing, from the board template', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' && url.endsWith('/academics/classes') ? respond(201, {}) : undefined));
  renderWithClient(<AcademicsPage />);
  await userEvent.click(await screen.findByRole('button', { name: /^Set up Class I, II/ }));
  await waitFor(() => expect(spy.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST' && String(c[0]).endsWith('/academics/classes')).length).toBe(11));
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ grade: 1, academic_year: '2026-27', from_template: true });
});

it('opens a class to manage its sections', async () => {
  mockApi();
  renderWithClient(<AcademicsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sections of Class IX 2026-27' }));
  expect(await screen.findByLabelText('New section for Class IX')).toBeInTheDocument();
  expect(screen.getByText(/Section A/)).toBeInTheDocument();
});

it('adds a ready-made subject from a dropdown', async () => {
  const spy = mockApi((url, init) => {
    if (url.endsWith('/curriculum/common-subjects')) return respond(200, ['Maths', 'Science']);
    if (url.endsWith('/curriculum/classes/5')) return respond(200, [{ id: 1, name: 'Maths' }]);
    if (init?.method === 'POST' && url.endsWith('/curriculum/classes/5/subjects/common')) return respond(201, { added: ['Science'], skipped: [] });
    return undefined;
  });
  renderWithClient(<AcademicsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Subjects of Class IX 2026-27' }));
  const pick = await screen.findByLabelText('Add a subject to Class IX');
  expect(screen.queryByRole('option', { name: 'Maths' })).not.toBeInTheDocument();
  await userEvent.selectOptions(pick, 'Science');
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/subjects/common') && (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
});
