import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import MarksGrid from './MarksGrid';

afterEach(() => vi.restoreAllMocks());

const sheet = (marks: Record<string, number | null> = { '11': null, '12': null }) => ({
  assessment: { id: 7, title: 'Unit test 1', subject: 'Mathematics', type: 'Unit test', grade: 10, date: '2026-07-01', max_marks: 20, sections: null, status: 'draft' },
  topics: [{ topic_id: 11, name: 'Polynomials', max_marks: 12 }, { topic_id: 12, name: 'Quadratics', max_marks: 8 }],
  students: [{ student_id: 1, name: 'Asha', admission_no: 'A1', section: 'A', absent: false, marks }],
  summary: { students: 1, absent: 0, cells: 2, entered: 0, complete: false },
  locked: false,
});
const report = (committed: boolean) => ({
  committed,
  columns: { matched: [{ header: 'Polynomials', topic_id: 11, name: 'Polynomials', max_marks: 12 }], ignored: ['Notes'], topics_without_a_column: ['Quadratics'] },
  counts: { update: 1, unchanged: 0, error: 1 },
  cells_changed: 1,
  not_in_file: 0,
  total: 2,
  rows: [
    { line: 2, admission_no: 'A1', name: 'Asha', status: 'update', errors: [], changes: 1 },
    { line: 3, admission_no: 'A9', name: '', status: 'error', errors: ['No student with admission number A9 is on this sheet.'], changes: 0 },
  ],
});

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  let applied = false;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/import/preview')) return respond(200, report(false));
    if (url.endsWith('/import/commit')) { applied = true; return respond(200, report(true)); }
    if (url.endsWith('/sheet') && init?.method === 'PUT') return respond(200, { saved: 0, summary: sheet().summary });
    if (url.endsWith('/sheet')) return respond(200, sheet(applied ? { '11': 9, '12': null } : undefined));
    return respond(200, {});
  });
}
const open = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Import from CSV' }));
  return screen.findByLabelText('Choose a CSV file');
};
const file = () => new File(['admission_no,Polynomials\nA1,9\nA9,3\n'], 'marks.csv', { type: 'text/csv' });

it('previews the mapping and each row before anything is saved', async () => {
  const spy = mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.upload(await open(), file());
  expect(await screen.findByText(/No student with admission number A9/)).toBeInTheDocument();
  expect(screen.getByText('Polynomials → Polynomials (max 12)')).toBeInTheDocument();
  expect(screen.getByText(/Ignored columns: Notes/)).toBeInTheDocument();
  expect(screen.getByText(/No column for: Quadratics/)).toBeInTheDocument();
  expect(screen.getByText(/1 row to update \(1 change\), 0 unchanged/)).toBeInTheDocument();
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/import/commit'))).toBe(false);
});

it('applies only after the button is pressed, then shows the imported marks in the grid', async () => {
  const spy = mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  expect(await screen.findByLabelText('Asha, Polynomials')).toHaveValue('');
  await userEvent.upload(await open(), file());
  await userEvent.click(await screen.findByRole('button', { name: 'Apply 1 row' }));
  expect(await screen.findByText(/applied\. Rows with errors were skipped/)).toBeInTheDocument();
  const commit = spy.mock.calls.find((c) => String(c[0]).endsWith('/import/commit'))!;
  expect(JSON.parse((commit[1] as RequestInit).body as string).csv).toContain('A1,9');
  await waitFor(() => expect(screen.getByLabelText('Asha, Polynomials')).toHaveValue('9')); // the grid reloaded the imported mark
  expect(screen.getByRole('button', { name: 'Import another file' })).toBeInTheDocument();
});

it('can show only the rows with errors', async () => {
  mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.upload(await open(), file());
  await screen.findByText(/No student with admission number A9/);
  await userEvent.click(screen.getByLabelText('Show only rows with errors'));
  expect(screen.queryByText('Asha', { selector: 'td' })).not.toBeInTheDocument();
});

it('shows the server message for a file with the wrong columns and offers no apply', async () => {
  mockApi((url) => (url.endsWith('/import/preview') ? respond(422, { detail: 'No column matches a topic of this assessment. Expected columns: Polynomials, Quadratics.' }) : undefined));
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.upload(await open(), file());
  expect(await screen.findByRole('alert')).toHaveTextContent('No column matches a topic');
  expect(screen.queryByRole('button', { name: /^Apply/ })).not.toBeInTheDocument();
});

it('links to the template and is not offered once the sheet is locked', async () => {
  mockApi();
  const { unmount } = renderWithClient(<MarksGrid assessmentId={7} />);
  await open();
  expect(screen.getByRole('link', { name: 'Download the template' })).toHaveAttribute('href', '/api/marks/assessments/7/import/template');
  unmount();
  vi.restoreAllMocks();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => respond(200, { ...sheet(), locked: true }));
  renderWithClient(<MarksGrid assessmentId={7} />);
  await screen.findByText(/published, so its marks are locked/);
  expect(screen.queryByRole('button', { name: 'Import from CSV' })).not.toBeInTheDocument();
});
