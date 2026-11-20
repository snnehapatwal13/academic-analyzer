import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import MarksCorrection, { CorrectionSheet } from './MarksCorrection';

afterEach(() => vi.restoreAllMocks());

const sheet: CorrectionSheet = {
  assessment: { id: 5, title: 'Unit Test 1' },
  topics: [{ topic_id: 1, name: 'Fractions', max_marks: 10 }, { topic_id: 2, name: 'Ratio', max_marks: 10 }],
  students: [
    { student_id: 11, name: 'Asha', admission_no: 'A1', section: 'A', absent: false, marks: { '1': 7, '2': 5 } },
    { student_id: 12, name: 'Bela', admission_no: 'A2', section: 'A', absent: false, marks: { '1': 4, '2': 6 } },
  ],
};

it('sends only the changed marks, with the reason, and says what happened', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, { changed: 1, job_id: 3 }));
  renderWithClient(<MarksCorrection sheet={sheet} onClose={() => undefined} />);
  const save = screen.getByRole('button', { name: /Save/ });
  expect(save).toBeDisabled();
  const cell = screen.getByLabelText('Asha, Fractions');
  await userEvent.clear(cell);
  await userEvent.type(cell, '9');
  expect(save).toBeDisabled();                                         // a reason is still needed
  await userEvent.type(screen.getByLabelText(/Reason for the correction/), 'Added up wrongly');
  expect(save).toBeEnabled();
  await userEvent.click(save);
  expect(await screen.findByText(/1 mark corrected/)).toBeInTheDocument();
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/marks/assessments/5/corrections'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ reason: 'Added up wrongly', cells: [{ student_id: 11, topic_id: 1, marks: 9 }], absent: [] });
});

it('refuses a mark above the topic maximum and an emptied published mark', async () => {
  renderWithClient(<MarksCorrection sheet={sheet} onClose={() => undefined} />);
  const cell = screen.getByLabelText('Bela, Ratio');
  await userEvent.clear(cell);
  expect(await screen.findByText('A published mark cannot be left empty.')).toBeInTheDocument();
  await userEvent.type(cell, '11');
  expect(screen.getByText('At most 10 for this topic.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText(/Reason for the correction/), 'typo');
  expect(screen.getByRole('button', { name: /Save/ })).toBeDisabled();
});
