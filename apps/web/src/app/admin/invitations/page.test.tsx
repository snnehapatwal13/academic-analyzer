import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import InvitationsPage from './page';

afterEach(() => vi.restoreAllMocks());

const report = (sent: boolean) => ({
  sent,
  counts: { invite: 1, link: 1, error: 1 },
  total: 3,
  rows: [
    { line: 2, admission_no: 'A1', role: 'parent', name: 'Rita', email: 'rita@p.test', relationship: 'mother', status: 'invite', student: 'Asha', errors: [] },
    { line: 3, admission_no: 'A2', role: 'parent', name: 'Old', email: 'old@p.test', relationship: 'father', status: 'link', student: 'Bela', errors: [] },
    { line: 4, admission_no: 'A9', role: 'parent', name: 'X', email: 'x@p.test', relationship: '', status: 'error', errors: ['No student has admission number A9.'] },
  ],
});

function mockApi(extra?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const custom = extra?.(url);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/import/preview')) return respond(200, report(false));
    if (url.endsWith('/import/send')) return respond(200, report(true));
    return respond(200, {});
  });
}

const upload = async () => userEvent.upload(await screen.findByLabelText('Choose a CSV file'), new File(['admission_no,role,name,email\nA1,parent,Rita,rita@p.test\n'], 'p.csv', { type: 'text/csv' }));

it('previews first and says nothing has been sent', async () => {
  const spy = mockApi();
  renderWithClient(<InvitationsPage />);
  await upload();
  expect(await screen.findByText(/No student has admission number A9/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('1 invitation, 1 linked without email');
  expect(screen.getByRole('status')).toHaveTextContent('Nothing has been sent yet');
  expect(screen.getByText('link now')).toBeInTheDocument();
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/import/send'))).toBe(false);
});

it('sends only after the admin confirms, with the same file', async () => {
  const spy = mockApi();
  renderWithClient(<InvitationsPage />);
  await upload();
  await userEvent.click(await screen.findByRole('button', { name: 'Send 1 invitation and link 1' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('done. Rows with errors were skipped'));
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/import/send'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string).csv).toContain('A1,parent,Rita');
  expect(screen.getByRole('button', { name: 'Use another file' })).toBeInTheDocument();
});

it('shows the server message for a file with the wrong columns', async () => {
  mockApi((url) => (url.endsWith('/import/preview') ? respond(422, { detail: 'The file needs these columns: admission_no, role, name, email.' }) : undefined));
  renderWithClient(<InvitationsPage />);
  await upload();
  expect(await screen.findByRole('alert')).toHaveTextContent('needs these columns');
  expect(screen.queryByRole('button', { name: /^Send/ })).not.toBeInTheDocument();
});
