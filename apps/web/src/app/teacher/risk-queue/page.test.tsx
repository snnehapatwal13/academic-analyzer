import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import RiskQueuePage from './page';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const row = (id: number, name: string, risk: 'High' | 'Medium' | 'Low', gap: number, extra = {}) => ({
  student_id: id, name, admission_no: `A${id}`, predicted: 70 - gap, low: 64 - gap, high: 76 - gap, confidence: 'Medium', risk, trend: 'Declining', gap_to_target: gap, target: null,
  escalation: risk === 'High' ? ['low end 52 is below the pass mark 55'] : [], top_priority: 'Circles', subject: 'Overall', ...extra,
});
const queue = [row(1, 'Asha Verma', 'High', 20), row(2, 'Bela Rao', 'High', 12), row(3, 'Chitra Nair', 'Medium', 15), row(4, 'Dev Singh', 'Low', -3, { target: 85 })];

function mockApi(rows: unknown[] = queue, onQueue?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, [{ class_id: 5, grade: 10, academic_year: '2026-27' }]);
    if (url.endsWith('/people/my-assignments')) return respond(200, [{ class_id: 5, section: null }]);
    if (url.includes('/academics/classes/')) return respond(200, [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
    if (url.includes('/curriculum/classes/')) return respond(200, [{ id: 7, name: 'Mathematics' }, { id: 8, name: 'Science' }]);
    if (url.includes('/risk-queue')) return onQueue?.(url) ?? respond(200, { queue: rows });
    return respond(200, {});
  });
}
const view = () => renderWithClient(<WorkspaceProvider><RiskQueuePage /></WorkspaceProvider>);
const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].querySelector('.font-medium')!.textContent);

it('lists students highest risk first with range, trend, gap and focus topic', async () => {
  mockApi();
  view();
  expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
  expect(names()).toEqual(['Asha Verma', 'Bela Rao', 'Chitra Nair', 'Dev Singh']);
  const asha = screen.getByText('Asha Verma').closest('tr')!;
  expect(asha).toHaveTextContent('44–56%');
  expect(asha).toHaveTextContent('Medium confidence');
  expect(asha).toHaveTextContent('20 below');
  expect(asha).toHaveTextContent('Circles');
  expect(screen.getByText('Dev Singh').closest('tr')).toHaveTextContent('on target');
  expect(screen.getByText('Dev Singh').closest('tr')).toHaveTextContent('own target 85%');
});

it('shows why a student is at risk', async () => {
  mockApi();
  view();
  const asha = (await screen.findByText('Asha Verma')).closest('tr')!;
  await userEvent.click(within(asha).getByText('Why'));
  expect(within(asha).getByText('low end 52 is below the pass mark 55')).toBeInTheDocument();
  expect(within(screen.getByText('Dev Singh').closest('tr')!).queryByText('Why')).not.toBeInTheDocument();
});

it('filters by risk and shows the counts on the buttons', async () => {
  mockApi();
  view();
  await screen.findByText('Asha Verma');
  expect(screen.getByRole('button', { name: 'High (2)' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Low (1)' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'High (2)' }));
  expect(names()).toEqual(['Asha Verma', 'Bela Rao']);
  expect(screen.getByRole('button', { name: 'High (2)' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'All (4)' }));
  expect(names()).toHaveLength(4);
});

it('searches by name or admission number', async () => {
  mockApi();
  view();
  await screen.findByText('Asha Verma');
  await userEvent.type(screen.getByLabelText('Search students'), 'chitra');
  expect(names()).toEqual(['Chitra Nair']);
  await userEvent.clear(screen.getByLabelText('Search students'));
  await userEvent.type(screen.getByLabelText('Search students'), 'A2');
  expect(names()).toEqual(['Bela Rao']);
  await userEvent.clear(screen.getByLabelText('Search students'));
  await userEvent.type(screen.getByLabelText('Search students'), 'nobody');
  expect(screen.getByText('No student matches.')).toBeInTheDocument();
});

it('sorts by gap, by lowest predicted score and by name', async () => {
  mockApi();
  view();
  await screen.findByText('Asha Verma');
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'gap');
  expect(names()).toEqual(['Asha Verma', 'Chitra Nair', 'Bela Rao', 'Dev Singh']);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'predicted');
  expect(names()).toEqual(['Asha Verma', 'Chitra Nair', 'Bela Rao', 'Dev Singh']);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'name');
  expect(names()).toEqual(['Asha Verma', 'Bela Rao', 'Chitra Nair', 'Dev Singh']);
});

it('pages through a long list ten at a time', async () => {
  mockApi(Array.from({ length: 23 }, (_, i) => row(i + 1, `Student ${String(i + 1).padStart(2, '0')}`, 'Medium', 30 - i)));
  view();
  await screen.findByText('Student 01');
  expect(screen.getByLabelText('Showing')).toHaveTextContent('Showing 1–10 of 23');
  expect(names()).toHaveLength(10);
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByLabelText('Showing')).toHaveTextContent('Showing 11–20 of 23');
  expect(screen.getByText('Student 11')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByLabelText('Showing')).toHaveTextContent('Showing 21–23 of 23');
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Search students'), '05');
  expect(screen.getByLabelText('Showing')).toHaveTextContent('Showing 1–1 of 1');       // a new search goes back to page 1
});

it('asks the server for one subject or one section', async () => {
  const spy = mockApi();
  view();
  await screen.findByText('Asha Verma');
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Subject' }), '7');
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).includes('subject_id=7'))).toBe(true));
});

it('says there are no predictions yet', async () => {
  mockApi([]);
  view();
  expect(await screen.findByText(/No predictions yet/)).toBeInTheDocument();
});

it('shows the server message when the queue cannot be loaded', async () => {
  mockApi([], () => respond(403, { detail: 'You are not assigned to this class.' }));
  view();
  expect(await screen.findByRole('alert')).toHaveTextContent('You are not assigned to this class.');
});
