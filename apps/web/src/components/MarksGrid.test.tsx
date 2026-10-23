import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import MarksGrid from './MarksGrid';

afterEach(() => vi.restoreAllMocks());

const sheet = (extra: Record<string, unknown> = {}) => ({
  assessment: { id: 7, title: 'Unit test 1', subject: 'Mathematics', type: 'Unit test', grade: 10, date: '2026-07-01', max_marks: 20, sections: null, status: 'draft' },
  topics: [{ topic_id: 11, name: 'Polynomials', max_marks: 12 }, { topic_id: 12, name: 'Quadratics', max_marks: 8 }],
  students: [
    { student_id: 1, name: 'Asha', admission_no: 'A1', section: 'A', absent: false, marks: { '11': 10, '12': null } },
    { student_id: 2, name: 'Bela', admission_no: 'A2', section: 'B', absent: false, marks: { '11': null, '12': null } },
    { student_id: 3, name: 'Chitra', admission_no: 'A3', section: 'B', absent: false, marks: { '11': null, '12': null } },
  ],
  summary: { students: 3, absent: 0, cells: 6, entered: 1, complete: false },
  locked: false,
  ...extra,
});

function mockApi(data = sheet(), onPut?: (body: unknown) => Response, extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (init?.method === 'PUT') return onPut ? onPut(JSON.parse(init.body as string)) : respond(200, { saved: 1, summary: { ...data.summary, entered: 2 } });
    if (url.endsWith('/sheet')) return respond(200, data);
    return respond(200, {});
  });
}
const puts = (spy: ReturnType<typeof mockApi>) => spy.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'PUT').map((c) => JSON.parse((c[1] as RequestInit).body as string));

it('shows the grid with saved marks, totals and progress', async () => {
  mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  expect(await screen.findByLabelText('Asha, Polynomials')).toHaveValue('10');
  expect(screen.getByLabelText('Asha, Quadratics')).toHaveValue('');
  expect(screen.getByLabelText('Progress')).toHaveTextContent('1 of 6 marks entered');
  expect(screen.getByText('10 / 20')).toBeInTheDocument();
});

it('saves as soon as you leave a cell, sending only what changed, and updates the progress', async () => {
  const spy = mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  const cell = await screen.findByLabelText('Bela, Polynomials');
  await userEvent.type(cell, '7.5');
  await userEvent.tab();
  await waitFor(() => expect(puts(spy)).toHaveLength(1));
  expect(puts(spy)[0]).toEqual({ cells: [{ student_id: 2, topic_id: 11, marks: 7.5 }], absent: [] });
  expect(await screen.findByLabelText('Progress')).toHaveTextContent('2 of 6 marks entered');
  expect(screen.getByLabelText('Save status')).toHaveTextContent('All changes saved');
});

it('autosaves a moment after you stop typing: one request for the whole number, not one per keystroke', async () => {
  const spy = mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.type(await screen.findByLabelText('Bela, Polynomials'), '11.5');
  expect(puts(spy)).toHaveLength(0); // still within the pause: nothing sent yet
  await waitFor(() => expect(puts(spy)).toHaveLength(1), { timeout: 3000 });
  expect(puts(spy)[0].cells).toEqual([{ student_id: 2, topic_id: 11, marks: 11.5 }]);
});

it('never sends an impossible mark and says why', async () => {
  const spy = mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  const cell = await screen.findByLabelText('Bela, Polynomials');
  await userEvent.type(cell, '13');
  await userEvent.tab();
  expect(await screen.findByText('At most 12 for this topic.')).toBeInTheDocument();
  expect(cell).toHaveAttribute('aria-invalid', 'true');
  await userEvent.clear(cell);
  await userEvent.type(cell, '-2');
  expect(screen.getByText('Marks must be a number, 0 or more.')).toBeInTheDocument();
  await userEvent.tab();
  expect(puts(spy)).toHaveLength(0);
});

it('absent disables the student, clears the marks and saves at once', async () => {
  const spy = mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.click(await screen.findByLabelText('Absent: Asha'));
  await waitFor(() => expect(puts(spy)).toHaveLength(1));
  expect(puts(spy)[0]).toEqual({ cells: [], absent: [{ student_id: 1, absent: true }] });
  expect(screen.getByLabelText('Asha, Polynomials')).toBeDisabled();
  expect(screen.getByLabelText('Asha, Polynomials')).toHaveValue('');
});

it('Enter and the arrow keys move down a column and skip absent students', async () => {
  mockApi(sheet({ students: [
    { student_id: 1, name: 'Asha', admission_no: 'A1', section: 'A', absent: false, marks: {} },
    { student_id: 2, name: 'Bela', admission_no: 'A2', section: 'B', absent: true, marks: {} },
    { student_id: 3, name: 'Chitra', admission_no: 'A3', section: 'B', absent: false, marks: {} },
  ] }));
  renderWithClient(<MarksGrid assessmentId={7} />);
  const first = await screen.findByLabelText('Asha, Polynomials');
  first.focus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByLabelText('Chitra, Polynomials')).toHaveFocus(); // Bela is absent, so skipped
  await userEvent.keyboard('{ArrowUp}');
  expect(first).toHaveFocus();
});

it('shows the server message when a save is refused, and can retry', async () => {
  let n = 0;
  const spy = mockApi(sheet(), () => (n++ === 0 ? respond(422, { detail: 'Bela scored more than the 12 marks available for this topic.' }) : respond(200, { saved: 1, summary: sheet().summary })));
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.type(await screen.findByLabelText('Bela, Polynomials'), '5');
  await userEvent.tab();
  expect(await screen.findByLabelText('Save status')).toHaveTextContent('Not saved: Bela scored more than');
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.getByLabelText('Save status')).toHaveTextContent('All changes saved'));
  expect(puts(spy)).toHaveLength(2);
});

it('a published sheet is read-only', async () => {
  mockApi(sheet({ locked: true }));
  renderWithClient(<MarksGrid assessmentId={7} />);
  expect(await screen.findByText(/published, so its marks are locked/)).toBeInTheDocument();
  expect(screen.getByLabelText('Asha, Polynomials')).toBeDisabled();
  expect(screen.getByLabelText('Absent: Asha')).toBeDisabled();
});

it('says when there are no students on the sheet for you', async () => {
  mockApi(sheet({ students: [], summary: { students: 0, absent: 0, cells: 0, entered: 0, complete: false } }));
  renderWithClient(<MarksGrid assessmentId={7} />);
  expect(await screen.findByText(/no students on this sheet for you/)).toBeInTheDocument();
});

const complete = (extra = {}) => sheet({ summary: { students: 3, absent: 0, cells: 6, entered: 6, complete: true }, ...extra });

it('publish stays disabled until the sheet is complete', async () => {
  mockApi();
  renderWithClient(<MarksGrid assessmentId={7} />);
  expect(await screen.findByRole('button', { name: 'Publish marks' })).toBeDisabled();
  expect(screen.getByText('Enter every mark, or tick Absent, to publish.')).toBeInTheDocument();
});

it('publishing asks first, then posts, locks the grid and follows the prediction update', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  let published = false;
  let polls = 0;
  const spy = mockApi(complete(), undefined, (url, init) => {
    if (init?.method === 'POST' && url.endsWith('/publish')) { published = true; return respond(200, { job_id: 4, students: 3, scores: 6 }); }
    if (url.endsWith('/sheet') && published) return respond(200, complete({ locked: true }));
    if (url.endsWith('/jobs/4')) return respond(200, ++polls < 2 ? { status: 'running', seconds: null, error: null } : { status: 'done', seconds: 1.4, error: null });
    return undefined;
  });
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }));
  expect(await screen.findByLabelText('Publish result')).toHaveTextContent('Marks published and locked.');
  expect(await screen.findByText(/published, so its marks are locked/)).toBeInTheDocument();
  expect(screen.getByLabelText('Asha, Polynomials')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Publish marks' })).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Publish result')).toHaveTextContent('Predictions updated in 1.4 s.'), { timeout: 5000 });
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/publish'))).toBe(true);
});

it('does nothing when the confirmation is cancelled', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  const spy = mockApi(complete());
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }));
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/publish'))).toBe(false);
});

it('shows the server message when publishing is refused', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockApi(complete(), undefined, (url, init) =>
    init?.method === 'POST' && url.endsWith('/publish') ? respond(409, { detail: 'Marks are missing for 1 student: Bela (2). Enter them or mark the student absent, then publish.' }) : undefined);
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Marks are missing for 1 student: Bela (2)');
  expect(screen.getByLabelText('Asha, Polynomials')).toBeEnabled(); // still a draft
});

it('a failed prediction update is reported, not hidden', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockApi(complete(), undefined, (url, init) => {
    if (init?.method === 'POST' && url.endsWith('/publish')) return respond(200, { job_id: 9 });
    if (url.endsWith('/jobs/9')) return respond(200, { status: 'failed', seconds: 0.2, error: 'boom' });
    return undefined;
  });
  renderWithClient(<MarksGrid assessmentId={7} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Publish marks' }));
  await waitFor(() => expect(screen.getByLabelText('Publish result')).toHaveTextContent('The prediction update failed (boom)'));
});

it('a reassessment sheet says who it is for, and publishing shows the before-and-after of the practice', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const data = complete({ assessment: { ...sheet().assessment, type: 'Reassessment', title: 'Reassessment · Circles', max_marks: 15, for_student: 'Asha' } });
  mockApi(data, undefined, (url, init) =>
    init?.method === 'POST' && url.endsWith('/publish')
      ? respond(200, {
          job_id: null,
          loop: { topic: 'Circles', topic_before: 48.5, topic_after: 70, before: { predicted: 61, low: 58, high: 66, risk: 'Medium', confidence: 'Medium' }, after: { predicted: 66, low: 63, high: 70, risk: 'Low', confidence: 'Medium' } },
        })
      : undefined);
  renderWithClient(<MarksGrid assessmentId={7} />);
  expect(await screen.findByText('For Asha')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Publish marks' }));
  const result = await screen.findByLabelText('Publish result');
  expect(result).toHaveTextContent('Reassessment recorded and the practice cycle closed.');
  expect(result).toHaveTextContent('Circles: 48.5% → 70%.');
  expect(result).toHaveTextContent('Mathematics prediction 58–66 → 63–70 (Low risk).');
});
