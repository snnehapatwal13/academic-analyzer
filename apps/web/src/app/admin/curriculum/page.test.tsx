import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import CurriculumPage from './page';

afterEach(() => vi.restoreAllMocks());

const topic = (id: number, name: string, w: number, extra = {}) => ({ id, name, exam_weight: w, is_active: true, has_marks: false, ...extra });
const maths = (topics = [topic(1, 'Algebra basics', 0.6, { has_marks: true }), topic(2, 'Circles', 0.4)]) => ({
  id: 7, name: 'Mathematics', final_max_marks: 100, topics: topics.length, weight_total: 1, weights_ok: true, problem: null,
  domains: [{ id: 3, name: 'Core', topics }],
});

function mockApi(subjects: unknown[], extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.includes('/academics/classes')) return respond(200, { items: [{ id: 5, grade: 9, academic_year: '2026-27' }], total: 1 });
    if (url.includes('/curriculum/classes/5')) return respond(200, subjects);
    return respond(200, {});
  });
}

it('shows the subject with a balanced total and a disabled Save', async () => {
  mockApi([maths()]);
  renderWithClient(<CurriculumPage />);
  expect(await screen.findByLabelText('Mathematics weights total')).toHaveTextContent('100% ✓');
  expect(screen.getByRole('button', { name: 'Save weights' })).toBeDisabled();
});

it('a topic with marks offers Archive but no Delete', async () => {
  mockApi([maths()]);
  renderWithClient(<CurriculumPage />);
  await screen.findByText('Algebra basics');
  expect(screen.getByText('has marks')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete topic Algebra basics' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Archive Algebra basics' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete topic Circles' })).toBeInTheDocument();
});

it('keeps Save disabled until the weights total 100%, then saves fractions', async () => {
  const spy = mockApi([maths()], (url, init) => (init?.method === 'PUT' ? respond(200, { changed: 2 }) : undefined));
  renderWithClient(<CurriculumPage />);
  const a = await screen.findByLabelText('Weight of Algebra basics');
  const save = screen.getByRole('button', { name: 'Save weights' });
  await userEvent.clear(a);
  await userEvent.type(a, '50');
  expect(screen.getByLabelText('Mathematics weights total')).toHaveTextContent('90% — must be 100%');
  expect(save).toBeDisabled();
  await userEvent.clear(screen.getByLabelText('Weight of Circles'));
  await userEvent.type(screen.getByLabelText('Weight of Circles'), '50');
  expect(save).toBeEnabled();
  await userEvent.click(save);
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')).toBe(true));
  const put = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')!;
  expect(String(put[0])).toContain('/curriculum/subjects/7/weights');
  expect(JSON.parse((put[1] as RequestInit).body as string)).toEqual({ weights: { '1': 0.5, '2': 0.5 } });
});

it('shows the server message when a save is refused', async () => {
  mockApi([maths()], (url, init) => (init?.method === 'PUT' ? respond(422, { detail: 'The weights add up to 99.0%. They must add up to exactly 100%.' }) : undefined));
  renderWithClient(<CurriculumPage />);
  const a = await screen.findByLabelText('Weight of Algebra basics');
  await userEvent.clear(a);
  await userEvent.type(a, '59.96');
  await userEvent.clear(screen.getByLabelText('Weight of Circles'));
  await userEvent.type(screen.getByLabelText('Weight of Circles'), '40');
  await userEvent.click(screen.getByRole('button', { name: 'Save weights' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('exactly 100%');
});

it('flags a subject whose weights are out and explains why', async () => {
  const s = { ...maths([topic(1, 'A', 0.5), topic(2, 'B', 0.4)]), weight_total: 0.9, weights_ok: false, problem: 'Topic weights add up to 90.0%, not 100%.' };
  mockApi([s]);
  renderWithClient(<CurriculumPage />);
  const badge = await screen.findByLabelText('Mathematics weights total');
  expect(badge).toHaveTextContent('90% — must be 100%');
  expect(within(screen.getByLabelText('Mathematics')).getByText(/add up to 90.0%/)).toBeInTheDocument();
});

it('opens the first subject, folds the rest, and has a single class picker', async () => {
  const geo = { ...maths(), id: 8, name: 'Science', domains: [{ id: 4, name: 'Core', topics: [topic(9, 'Light', 1)] }] };
  mockApi([maths(), geo]);
  renderWithClient(<CurriculumPage />);
  await screen.findByText('Algebra basics');
  expect(screen.queryByText('Light')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Show topics of Science' }));
  expect(await screen.findByText('Light')).toBeInTheDocument();
  expect(screen.getAllByRole('group', { name: 'Class' })).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Class IX' })).toHaveAttribute('aria-pressed', 'true');
});
