import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, replace, respond } from '@/test-utils';
import LoginPage from './(auth)/login/page';
import InvitePage from './(auth)/invite/[token]/page';
import ForgotPasswordPage from './(auth)/forgot-password/page';
import TeacherLayout from './teacher/layout';
import Home from './page';

beforeEach(() => replace.mockClear());
afterEach(() => vi.restoreAllMocks());

it('signs in and goes to the role home page', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, me('teacher')));
  renderWithClient(<LoginPage />);
  await userEvent.type(screen.getByLabelText('Email'), 'teacher@demo.school');
  await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/teacher'));
  expect(JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)).toEqual({ email: 'teacher@demo.school', password: 'a-long-password' });
});

it('shows the server message when the password is wrong and stays on the page', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(401, { detail: 'Incorrect email or password.' }));
  renderWithClient(<LoginPage />);
  await userEvent.type(screen.getByLabelText('Email'), 'a@b.test');
  await userEvent.type(screen.getByLabelText('Password'), 'nope-nope-nope');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
  expect(replace).not.toHaveBeenCalled();
});

it('forgot password always shows the same neutral message', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(202, { message: 'x' }));
  renderWithClient(<ForgotPasswordPage />);
  await userEvent.type(screen.getByLabelText('Email'), 'ghost@nowhere.test');
  await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  expect(await screen.findByRole('status')).toHaveTextContent('If that address has an account');
});

it('invitation page: asks for a matching password, then signs in as the invited role', async () => {
  const info = { email: 'n@g.test', name: 'Nisha', role: 'teacher', school: 'Greenfield School', has_account: false };
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (String(input).includes('/auth/invitation/') ? respond(200, info) : respond(200, me('teacher'))));
  renderWithClient(<InvitePage />);
  expect(await screen.findByText(/Join Greenfield School/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Choose a password'), 'a-good-long-password');
  await userEvent.type(screen.getByLabelText('Repeat the password'), 'something-different');
  await userEvent.click(screen.getByRole('button', { name: 'Create account and sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
  await userEvent.clear(screen.getByLabelText('Repeat the password'));
  await userEvent.type(screen.getByLabelText('Repeat the password'), 'a-good-long-password');
  await userEvent.click(screen.getByRole('button', { name: 'Create account and sign in' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/teacher'));
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/accept-invitation'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ token: 'tok123', password: 'a-good-long-password' });
});

it('invitation page explains a dead link', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(410, { detail: 'This invitation has expired.' }));
  renderWithClient(<InvitePage />);
  expect(await screen.findByText('This invitation has expired.')).toBeInTheDocument();
});

it('a signed-out visitor to a private page is sent to /login', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(401, { detail: 'Sign in to continue.' }));
  renderWithClient(<TeacherLayout><p>page</p></TeacherLayout>);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
});

it("a student who opens the teacher page is sent to their own home", async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, me('student')));
  renderWithClient(<TeacherLayout><p>page</p></TeacherLayout>);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/student'));
});

it('the front door routes by role', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, me('school_admin')));
  renderWithClient(<Home />);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/admin'));
});

it('the teacher frame shows the teacher, the school, sign out and the page inside it', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, []);
    if (url.endsWith('/people/my-assignments')) return respond(200, []);
    return respond(200, me('teacher'));
  });
  renderWithClient(
    <TeacherLayout>
      <p>inside the frame</p>
    </TeacherLayout>,
  );
  expect(await screen.findByText('inside the frame')).toBeInTheDocument();
  expect(screen.getByText('Kavita Rao')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  expect(await screen.findByText(/no classes assigned yet/)).toBeInTheDocument();
});
