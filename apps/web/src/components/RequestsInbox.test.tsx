import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import RequestsInbox, { type StudentRequest } from './RequestsInbox';

afterEach(() => vi.restoreAllMocks());

const REQS: StudentRequest[] = [
  { id: 1, student_id: 7, student: 'Asha Verma', topic: 'Quadratic Equations', kind: 'Help with this topic', message: 'Please help', status: 'pending', reason: null, created: '2026-10-30', decided: null },
  { id: 2, student_id: 8, student: 'Raj Verma', topic: 'Algebra', kind: 'A short topic test', message: null, status: 'declined', reason: 'Try next term', created: '2026-10-20', decided: '2026-10-21T10:00:00' },
];

function mockFetch(patch = () => respond(200, { id: 1, status: 'approved' })) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (init?.method === 'PATCH') return patch();
    return respond(200, REQS);
  });
}

const patchCall = (spy: ReturnType<typeof mockFetch>) => spy.mock.calls.find(([, i]) => i?.method === 'PATCH')!;

it('lists waiting requests and hides decided ones until asked', async () => {
  mockFetch();
  renderWithClient(<RequestsInbox />);
  expect(await screen.findByText(/Asha Verma · Quadratic Equations/)).toBeInTheDocument();
  expect(screen.getByText('“Please help”')).toBeInTheDocument();
  expect(screen.queryByText(/Raj Verma/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show' }));
  expect(screen.getByText(/Raj Verma · Algebra/)).toBeInTheDocument();
  expect(screen.getByText('Reason: Try next term')).toBeInTheDocument();
});

it('approving sends the approve action', async () => {
  const spy = mockFetch();
  renderWithClient(<RequestsInbox />);
  fireEvent.click(await screen.findByRole('button', { name: 'Approve request from Asha Verma' }));
  await waitFor(() => expect(patchCall(spy)).toBeTruthy());
  const [url, init] = patchCall(spy);
  expect(String(url)).toContain('/student-requests/1');
  expect(JSON.parse(String(init!.body))).toEqual({ action: 'approve' });
});

it('declining needs a reason before it can be sent', async () => {
  const spy = mockFetch();
  renderWithClient(<RequestsInbox />);
  fireEvent.click(await screen.findByRole('button', { name: 'Decline request from Asha Verma' }));
  const send = screen.getByRole('button', { name: 'Send decline' });
  expect(send).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Not this week' } });
  expect(send).toBeEnabled();
  fireEvent.click(send);
  await waitFor(() => expect(patchCall(spy)).toBeTruthy());
  expect(JSON.parse(String(patchCall(spy)[1]!.body))).toEqual({ action: 'decline', reason: 'Not this week' });
});

it('shows the server message when a decision is refused', async () => {
  mockFetch(() => respond(409, { detail: 'This topic is already being practised' }));
  renderWithClient(<RequestsInbox />);
  fireEvent.click(await screen.findByRole('button', { name: 'Approve request from Asha Verma' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already being practised');
});
