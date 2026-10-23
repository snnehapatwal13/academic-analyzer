import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import HeatmapPage from './page';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const cell = (pct: number, band: string, provisional = false, n = 3) => ({ pct, band, provisional, n });
const map = (extra: Record<string, unknown> = {}) => ({
  subject_id: 7,
  topics: [
    { id: 1, name: 'Polynomials', domain: 'Algebra', exam_weight: 0.1 },
    { id: 2, name: 'Quadratic Equations', domain: 'Algebra', exam_weight: 0.1 },
    { id: 3, name: 'Circles', domain: 'Geometry', exam_weight: 0.15 },
  ],
  students: [
    { student_id: 1, name: 'Asha Verma', admission_no: 'A1', cells: [cell(85, 'Strong'), cell(35, 'Weak'), null] },
    { student_id: 2, name: 'Bela Rao', admission_no: 'A2', cells: [cell(65, 'Average', true, 1), cell(45, 'Needs improvement'), cell(55, 'Needs improvement')] },
  ],
  ...extra,
});

function mockApi(data: unknown = map(), onMap?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, [{ class_id: 5, grade: 10, academic_year: '2026-27' }]);
    if (url.endsWith('/people/my-assignments')) return respond(200, [{ class_id: 5, section: null }]);
    if (url.includes('/academics/classes/')) return respond(200, [{ id: 1, name: 'A' }]);
    if (url.includes('/curriculum/classes/')) return respond(200, [{ id: 7, name: 'Mathematics' }, { id: 8, name: 'Science' }]);
    if (url.includes('/topic-heatmap')) return onMap?.(url) ?? respond(200, data);
    return respond(200, {});
  });
}
const view = () => renderWithClient(<WorkspaceProvider><HeatmapPage /></WorkspaceProvider>);

it('draws a cell for every student and topic, coloured by band', async () => {
  mockApi();
  view();
  const weak = await screen.findByLabelText('Asha Verma, Quadratic Equations: 35%, Weak');
  expect(weak).toHaveClass('bg-red-200');
  expect(screen.getByLabelText('Asha Verma, Polynomials: 85%, Strong')).toHaveClass('bg-green-200');
  expect(screen.getByLabelText('Bela Rao, Circles: 55%, Needs improvement')).toHaveClass('bg-amber-200');
  expect(screen.getByLabelText('Asha Verma, Circles: no result')).toHaveTextContent('–');
});

it('outlines provisional results and says what the outline means', async () => {
  mockApi();
  view();
  const prov = await screen.findByLabelText('Bela Rao, Polynomials: 65%, Average, provisional');
  expect(prov).toHaveClass('outline-dashed');
  expect(prov).toHaveAttribute('title', expect.stringContaining('1 assessment (provisional)'));
  expect(screen.getByLabelText('Asha Verma, Polynomials: 85%, Strong')).not.toHaveClass('outline-dashed');
  expect(screen.getByLabelText('Legend')).toHaveTextContent('Dashed outline: provisional');
});

it('groups topics under their domain and shows the class average of each topic', async () => {
  mockApi();
  view();
  await screen.findByText('Asha Verma');
  const algebra = screen.getByRole('columnheader', { name: 'Algebra' });
  expect(algebra).toHaveAttribute('colspan', '2');
  expect(screen.getByRole('columnheader', { name: 'Geometry' })).toHaveAttribute('colspan', '1');
  const avg = screen.getByText('Class average').closest('tr')!;
  expect(avg).toHaveTextContent('75');       // Polynomials (85 + 65) / 2
  expect(avg).toHaveTextContent('40');       // Quadratic (35 + 45) / 2
  expect(avg).toHaveTextContent('55');       // Circles: only Bela has a result
});

it('searches students and switches subject', async () => {
  const spy = mockApi();
  view();
  await screen.findByText('Asha Verma');
  await userEvent.type(screen.getByLabelText('Search students'), 'bela');
  expect(screen.queryByText('Asha Verma')).not.toBeInTheDocument();
  expect(screen.getByText('Bela Rao')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Subject'), '8');
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).includes('subject_id=8'))).toBe(true));
});

it('says when there are no students', async () => {
  mockApi(map({ students: [] }));
  view();
  expect(await screen.findByText(/no students to show for this class yet/)).toBeInTheDocument();
});

it('shows the server message when the heatmap cannot be loaded', async () => {
  mockApi(map(), () => respond(404, { detail: 'Subject not found' }));
  view();
  expect(await screen.findByRole('alert')).toHaveTextContent('Subject not found');
});
