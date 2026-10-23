import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import InterventionsPage from './page';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const row = (id: number, student: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, rec_id: id, student_id: id, student, topic: 'Circles', subject: 'Mathematics', status, start_date: day(-10), due_date: day(5), completed_at: null, reassessment_id: null, result: null, ...extra,
});
const rows = [
  row(1, 'Asha Verma', 'reassessed', { result: { topic_before: 48.5, topic_after: 70, before: { predicted: 61, low: 58, high: 66, risk: 'Medium' }, after: { predicted: 66, low: 63, high: 70, risk: 'Low' } } }),
  row(2, 'Bela Rao', 'assigned'),
  row(3, 'Chitra Nair', 'in_progress', { due_date: day(-3) }),
  row(4, 'Dev Singh', 'completed', { reassessment_id: 40 }),
  row(5, 'Esha Roy', 'in_progress'),
];

function mockApi(list: unknown[] = rows, extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/classes')) return respond(200, [{ class_id: 5, grade: 10, academic_year: '2026-27' }]);
    if (url.endsWith('/people/my-assignments')) return respond(200, [{ class_id: 5, section: null }]);
    if (url.includes('/academics/classes/')) return respond(200, [{ id: 1, name: 'A' }]);
    if (url.includes('/curriculum/classes/')) return respond(200, []);
    if (url.includes('/interventions')) return init?.method === 'PATCH' ? respond(200, { id: 2, status: 'in_progress' }) : respond(200, list);
    return respond(200, {});
  });
}
const view = () => renderWithClient(<WorkspaceProvider><InterventionsPage /></WorkspaceProvider>);
const order = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].querySelector('a')!.textContent);

it('puts what needs the teacher first: reassessments to mark, then overdue practice, then the rest, finished last', async () => {
  mockApi();
  view();
  await screen.findByText('Asha Verma');
  expect(order()).toEqual(['Dev Singh', 'Chitra Nair', 'Esha Roy', 'Bela Rao', 'Asha Verma']);
});

it('shows each cycle’s stage, dates and overdue flag', async () => {
  mockApi();
  view();
  const chitra = (await screen.findByText('Chitra Nair')).closest('tr')!;
  expect(within(chitra).getByLabelText('Stage: In progress (2 of 4)')).toBeInTheDocument();
  expect(chitra).toHaveTextContent('overdue');
  expect(screen.getByText('Esha Roy').closest('tr')).not.toHaveTextContent('overdue');
  expect(screen.getByText('Bela Rao').closest('tr')).toHaveTextContent('Circles · Mathematics');
});

it('shows the before and after of a finished cycle', async () => {
  mockApi();
  view();
  const asha = (await screen.findByText('Asha Verma')).closest('tr')!;
  expect(asha).toHaveTextContent('Topic 48.5% → 70%');
  expect(asha).toHaveTextContent('Mathematics 58–66% Medium → 63–70% Low');
  expect(within(asha).queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getByText('Bela Rao').closest('tr')).toHaveTextContent('after the reassessment');
});

it('filters by stage with counts and searches by student or topic', async () => {
  mockApi();
  view();
  await screen.findByText('Asha Verma');
  expect(screen.getByRole('button', { name: 'All (5)' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'In progress (2)' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'In progress (2)' }));
  expect(order()).toEqual(['Chitra Nair', 'Esha Roy']);
  await userEvent.click(screen.getByRole('button', { name: 'All (5)' }));
  await userEvent.type(screen.getByLabelText('Search practice'), 'bela');
  expect(order()).toEqual(['Bela Rao']);
  await userEvent.clear(screen.getByLabelText('Search practice'));
  await userEvent.type(screen.getByLabelText('Search practice'), 'nobody');
  expect(screen.getByText('Nothing matches.')).toBeInTheDocument();
});

it('offers the next step for each stage, and sends it', async () => {
  const spy = mockApi();
  view();
  const bela = (await screen.findByText('Bela Rao')).closest('tr')!;
  await userEvent.click(within(bela).getByRole('button', { name: 'Start practice' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')).toBe(true));
  const patch = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')!;
  expect(String(patch[0])).toContain('/interventions/2');
  expect(JSON.parse((patch[1] as RequestInit).body as string)).toEqual({ action: 'start' });
  expect(within(screen.getByText('Esha Roy').closest('tr')!).getByRole('button', { name: 'Mark practice completed' })).toBeInTheDocument();
  expect(within(screen.getByText('Dev Singh').closest('tr')!).getByRole('link', { name: 'Enter reassessment marks' })).toHaveAttribute('href', '/teacher/assessments/40');
});

it('links students to their report', async () => {
  mockApi();
  view();
  expect(await screen.findByRole('link', { name: 'Bela Rao' })).toHaveAttribute('href', '/teacher/students/2');
});

it('pages through a long list', async () => {
  mockApi(Array.from({ length: 23 }, (_, i) => row(i + 1, `Student ${String(i + 1).padStart(2, '0')}`, 'assigned')));
  view();
  await screen.findByText('Student 01');
  expect(order()).toHaveLength(10);
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
});

it('explains an empty tracker and where to start', async () => {
  mockApi([]);
  view();
  expect(await screen.findByText(/No practice has been assigned yet/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'risk queue' })).toHaveAttribute('href', '/teacher/risk-queue');
});

it('shows the server message when the tracker cannot be loaded', async () => {
  mockApi([], (url) => (url.includes('/interventions') ? respond(403, { detail: 'You are not assigned to this class.' }) : undefined));
  view();
  expect(await screen.findByRole('alert')).toHaveTextContent('You are not assigned to this class.');
});
