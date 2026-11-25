import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import ReportsPage from '@/components/ReportsView';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const catalogue = [
  { id: 'perf', name: 'Class performance summary', description: 'Current %, predicted score and risk for every student.' },
  { id: 'cov', name: 'Coverage report', description: 'How much of each final paper has been assessed.' },
];
const report = (extra: Record<string, unknown> = {}) => ({
  id: 'perf', name: 'Class performance summary', description: '', generated_at: '2026-10-22T10:00:00', students: 2,
  columns: ['Student', 'Admission no', 'Predicted %', 'Risk'], rows: [['Asha Verma', 'A1', 52, 'High'], ['Bela Rao', '', 78, 'Low']], ...extra,
});

function mockApi(data: unknown = report(), onReport?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, [{ class_id: 5, grade: 10, academic_year: '2026-27' }]);
    if (url.endsWith('/people/my-assignments')) return respond(200, [{ class_id: 5, section: null }]);
    if (url.includes('/academics/classes/')) return respond(200, [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
    if (url.includes('/curriculum/classes/')) return respond(200, []);
    if (url.endsWith('/workspace/reports')) return respond(200, catalogue);
    if (url.includes('/reports/')) return onReport?.(url) ?? respond(200, data);
    return respond(200, {});
  });
}
const view = () => renderWithClient(<WorkspaceProvider><ReportsPage /></WorkspaceProvider>);

it('lists the reports with what each one shows', async () => {
  mockApi();
  view();
  const list = await screen.findByLabelText('Reports');
  expect(within(list).getAllByRole('button')).toHaveLength(2);
  expect(list).toHaveTextContent('Coverage report');
  expect(list).toHaveTextContent('How much of each final paper has been assessed.');
});

it('opens a report as a table, with a row count and a download link', async () => {
  mockApi();
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Class performance summary/ }));
  const preview = await screen.findByLabelText('Report preview');
  expect(within(preview).getByRole('columnheader', { name: 'Predicted %' })).toBeInTheDocument();
  expect(preview).toHaveTextContent('Asha Verma');
  expect(preview).toHaveTextContent('2 rows · 2 students');
  expect(within(preview).getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', '/api/workspace/classes/5/reports/perf/pdf');
  expect(within(preview).getByRole('link', { name: 'Download Word' })).toHaveAttribute('href', '/api/workspace/classes/5/reports/perf/docx');
  expect(screen.getByRole('button', { name: /Class performance summary/ })).toHaveAttribute('aria-pressed', 'true');
});

it('shows an empty cell as a dash, not as nothing', async () => {
  mockApi();
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Class performance summary/ }));
  const bela = (await screen.findByText('Bela Rao')).closest('tr')!;
  expect(within(bela).getByText('—')).toBeInTheDocument();
});

it('asks for the chosen section and puts it in the download link too', async () => {
  window.localStorage.setItem('workspace.section', 'B');            // the sidebar remembers the choice; the page reads it from the workspace
  const spy = mockApi();
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Coverage report/ }));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).includes('/reports/cov?section=B'))).toBe(true));
  await waitFor(() => expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', '/api/workspace/classes/5/reports/cov/pdf?section=B'));
});

it('previews only the first fifty rows and says the file has them all', async () => {
  mockApi(report({ rows: Array.from({ length: 73 }, (_, i) => [`Student ${i}`, `A${i}`, 50, 'Medium']), students: 73 }));
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Class performance summary/ }));
  await screen.findByText('Student 0');
  expect(screen.getAllByRole('row')).toHaveLength(51);
  expect(screen.getByText('Showing the first 50 of 73 rows. The PDF and Word files have all of them.')).toBeInTheDocument();
});

it('says when a report has nothing in it yet', async () => {
  mockApi(report({ rows: [], students: 0 }));
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Class performance summary/ }));
  expect(await screen.findByText(/nothing to show in this report yet/)).toBeInTheDocument();
});

it('shows the server message when a report cannot be made', async () => {
  mockApi(report(), () => respond(403, { detail: 'You are not assigned to this class.' }));
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Class performance summary/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('You are not assigned to this class.');
});
