import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import AssessmentsManager from './AssessmentsManager';

afterEach(() => vi.restoreAllMocks());

const classes = [{ class_id: 5, grade: 10, academic_year: '2026-27' }];
const tree = [
  { id: 7, name: 'Mathematics', domains: [{ id: 1, name: 'Algebra', topics: [{ id: 11, name: 'Polynomials', is_active: true }, { id: 12, name: 'Quadratics', is_active: true }, { id: 13, name: 'Old topic', is_active: false }] }] },
  { id: 8, name: 'Science', domains: [{ id: 2, name: 'Physics', topics: [{ id: 21, name: 'Light', is_active: true }] }] },
];
const types = [{ id: 1, name: 'Unit test', is_final: false }, { id: 2, name: 'Yearly', is_final: true }, { id: 3, name: 'Reassessment', is_final: false }];
const row = (id: number, title: string, extra = {}) => ({
  id, title, date: '2026-07-01', class_id: 5, grade: 10, academic_year: '2026-27', subject_id: 7, subject: 'Mathematics', type_id: 1, type: 'Unit test', max_marks: 20, sections: null,
  status: 'draft', source: 'school', topics: [{ topic_id: 11, name: 'Polynomials', marks: 20 }], students: 30, editable: true, ...extra,
});

function mockApi(items: unknown[], mine: unknown[] = [], extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/classes')) return respond(200, classes);
    if (url.endsWith('/people/my-assignments')) return respond(200, mine);
    if (url.includes('/curriculum/classes/5')) return respond(200, tree);
    if (url.endsWith('/sections')) return respond(200, [{ id: 1, name: 'A', students: 0 }, { id: 2, name: 'B', students: 0 }]);
    if (url.endsWith('/assessment-types')) return respond(200, types);
    if (url.includes('/marks/assessments?')) return respond(200, { items, total: items.length });
    return respond(200, {});
  });
}

it('lists assessments; published and ERP ones have no edit or delete', async () => {
  mockApi([row(1, 'Unit test 1'), row(2, 'Half yearly', { status: 'published', editable: false }), row(3, 'From ERP', { status: 'published', source: 'erp', editable: false })]);
  renderWithClient(<AssessmentsManager isAdmin />);
  expect(await screen.findByText('Unit test 1')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit Unit test 1' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit Half yearly' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete From ERP' })).not.toBeInTheDocument();
  expect(screen.getByText('from ERP')).toBeInTheDocument();
});

it('create stays disabled until the topic marks add up to the maximum, then sends them', async () => {
  const spy = mockApi([], [], (url, init) => (init?.method === 'POST' ? respond(201, row(9, 'Test')) : undefined));
  renderWithClient(<AssessmentsManager isAdmin />);
  await userEvent.click(await screen.findByRole('button', { name: 'New assessment' }));
  await userEvent.type(await screen.findByLabelText('Title'), 'Unit test 2');
  const create = screen.getByRole('button', { name: 'Create draft' });
  await screen.findByLabelText('Marks for Polynomials');
  expect(screen.queryByLabelText('Marks for Old topic')).not.toBeInTheDocument(); // archived topics cannot be tagged
  expect(create).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Marks for Polynomials'), '12');
  expect(screen.getByLabelText('Tagged total')).toHaveTextContent('Tagged 12 of 20 marks — the topic marks must add up to the maximum');
  expect(create).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Marks for Quadratics'), '8');
  expect(screen.getByLabelText('Tagged total')).toHaveTextContent('Tagged 20 of 20 marks ✓');
  expect(create).toBeEnabled();
  expect(screen.queryByRole('option', { name: 'Yearly' })).not.toBeInTheDocument(); // the final exam and reassessments are not offered
  expect(screen.queryByRole('option', { name: 'Reassessment' })).not.toBeInTheDocument();
  await userEvent.click(create);
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toMatchObject({
    class_id: 5, subject_id: 7, type_id: 1, title: 'Unit test 2', max_marks: 20, sections: [], topics: [{ topic_id: 11, marks: 12 }, { topic_id: 12, marks: 8 }],
  });
});

it('a teacher is offered only the subject and sections they teach', async () => {
  mockApi([], [{ class_id: 5, section: 'A', subject_id: 8 }]);
  renderWithClient(<AssessmentsManager isAdmin={false} />);
  await userEvent.click(await screen.findByRole('button', { name: 'New assessment' }));
  await screen.findByLabelText('Marks for Light');
  const subjects = screen.getAllByRole('option').map((o) => o.textContent);
  expect(subjects).toContain('Science');
  expect(subjects).not.toContain('Mathematics');
  expect(screen.getByLabelText('A')).toBeInTheDocument();
  expect(screen.queryByLabelText('B')).not.toBeInTheDocument();
  expect(screen.getByText('Tick the section(s) this assessment is for.')).toBeInTheDocument();
});

it('shows the server message when a draft is refused', async () => {
  mockApi([], [], (url, init) => (init?.method === 'POST' ? respond(403, { detail: 'You can only create assessments for the classes, sections and subjects you are assigned to.' }) : undefined));
  renderWithClient(<AssessmentsManager isAdmin />);
  await userEvent.click(await screen.findByRole('button', { name: 'New assessment' }));
  await userEvent.type(await screen.findByLabelText('Title'), 'X');
  await userEvent.type(await screen.findByLabelText('Marks for Polynomials'), '20');
  await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('you are assigned to');
});

it('deletes a draft after confirming', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const spy = mockApi([row(1, 'Unit test 1')], [], (url, init) => (init?.method === 'DELETE' ? respond(200, { deleted: 1 }) : undefined));
  renderWithClient(<AssessmentsManager isAdmin />);
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Unit test 1' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')).toBe(true));
  expect(String(spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')![0])).toContain('/marks/assessments/1');
});

it('editing locks the class and subject and sends a PATCH', async () => {
  const spy = mockApi([row(1, 'Unit test 1')], [], (url, init) => (init?.method === 'PATCH' ? respond(200, row(1, 'Renamed')) : undefined));
  renderWithClient(<AssessmentsManager isAdmin />);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Unit test 1' }));
  expect(screen.getByLabelText('Class')).toBeDisabled();
  expect(screen.getByLabelText('Subject')).toBeDisabled();
  const title = screen.getByLabelText('Title');
  await userEvent.clear(title);
  await userEvent.type(title, 'Renamed');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')).toBe(true));
  const patch = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')!;
  expect(String(patch[0])).toContain('/marks/assessments/1');
  expect(JSON.parse((patch[1] as RequestInit).body as string)).toMatchObject({ title: 'Renamed', max_marks: 20, topics: [{ topic_id: 11, marks: 20 }] });
});

it('after creating a draft the list shows drafts, so the new one is not lost on a later page', async () => {
  const spy = mockApi([], [], (url, init) => (init?.method === 'POST' ? respond(201, row(9, 'Test')) : undefined));
  renderWithClient(<AssessmentsManager isAdmin />);
  await userEvent.click(await screen.findByRole('button', { name: 'New assessment' }));
  await userEvent.type(await screen.findByLabelText('Title'), 'Unit test 2');
  await userEvent.type(await screen.findByLabelText('Marks for Polynomials'), '12');
  await userEvent.type(screen.getByLabelText('Marks for Quadratics'), '8');
  await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
  await waitFor(() => expect(screen.getByLabelText('Filter by status')).toHaveValue('draft'));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).includes('/marks/assessments?') && String(c[0]).includes('status=draft'))).toBe(true));
});
