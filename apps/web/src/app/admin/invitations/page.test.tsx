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

const people = { items: [{ student_id: 1, name: 'Asha', admission_no: 'A1', grade: 9, section: 'A' }], total: 1 };

function mockApi(extra?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const custom = extra?.(url);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.includes('/people/students?')) return respond(200, people);
    if (url.endsWith('/import/preview')) return respond(200, report(false));
    if (url.endsWith('/import/send')) return respond(200, report(true));
    return respond(200, {});
  });
}

/** Types one parent in the form and clicks Review. */
async function fill() {
  await screen.findByRole('option', { name: 'Asha · A1' });
  await userEvent.selectOptions(screen.getByLabelText('Student for line 1'), 'A1');
  await userEvent.type(screen.getByLabelText('Name for line 1'), 'Rita');
  await userEvent.type(screen.getByLabelText('Email for line 1'), 'rita@p.test');
  await userEvent.click(screen.getByRole('button', { name: /^Review 1 person/ }));
}

it('has no file upload, and does not enable Review until a line is complete', async () => {
  mockApi();
  renderWithClient(<InvitationsPage />);
  expect(await screen.findByLabelText('Student for line 1')).toBeInTheDocument();
  expect(document.querySelector('input[type=file]')).toBeNull();
  expect(screen.getByRole('button', { name: /^Review/ })).toBeDisabled();
});

it('previews first and says nothing has been sent', async () => {
  const spy = mockApi();
  renderWithClient(<InvitationsPage />);
  await fill();
  expect(await screen.findByText(/No student has admission number A9/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('1 invitation, 1 linked without email');
  expect(screen.getByRole('status')).toHaveTextContent('Nothing has been sent yet');
  expect(screen.getByText('link now')).toBeInTheDocument();
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/import/send'))).toBe(false);
  const pre = spy.mock.calls.find((c) => String(c[0]).endsWith('/import/preview'))!;
  expect(JSON.parse((pre[1] as RequestInit).body as string).csv).toBe('admission_no,role,name,email,relationship\nA1,parent,Rita,rita@p.test,mother\n');
});

it('sends only after the admin confirms, with the same details', async () => {
  const spy = mockApi();
  renderWithClient(<InvitationsPage />);
  await fill();
  await userEvent.click(await screen.findByRole('button', { name: 'Send 1 invitation and link 1' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('done. Rows with errors were skipped'));
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/import/send'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string).csv).toContain('A1,parent,Rita');
  expect(screen.getByRole('button', { name: 'Invite more people' })).toBeInTheDocument();
});

it('shows the server message when the details are rejected', async () => {
  mockApi((url) => (url.endsWith('/import/preview') ? respond(422, { detail: 'Add at least one person.' }) : undefined));
  renderWithClient(<InvitationsPage />);
  await fill();
  expect(await screen.findByRole('alert')).toHaveTextContent('Add at least one person');
});
