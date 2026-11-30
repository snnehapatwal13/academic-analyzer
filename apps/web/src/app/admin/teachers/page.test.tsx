import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import TeachersPage from './page';

afterEach(() => vi.restoreAllMocks());

const teachers = {
  teachers: [
    { user_id: 7, name: 'Kavita Rao', email: 'rao@x.test', status: 'active', assignments: 1, last_login: null },
    { user_id: 8, name: 'Ira Iyer', email: 'iyer@x.test', status: 'active', assignments: 0, last_login: '2026-10-20T10:00:00' },
  ],
  pending: [{ email: 'new@x.test', name: 'Newt', expires_at: '2026-10-29T10:00:00' }],
};
const assignment = { id: 3, user_id: 7, teacher: 'Kavita Rao', class_id: 5, grade: 10, academic_year: '2026-27', section_id: 1, section: 'A', subject_id: 2, subject: 'Mathematics', is_class_teacher: false };

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined, teacherData = teachers) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/people/teachers')) return respond(200, teacherData);
    if (url.includes('/academics/classes?')) return respond(200, { items: [{ id: 5, grade: 10, academic_year: '2026-27' }], total: 1 });
    if (url.endsWith('/sections')) return respond(200, [{ id: 1, name: 'A', students: 0 }, { id: 2, name: 'B', students: 0 }]);
    if (url.includes('/curriculum/classes/5')) return respond(200, [{ id: 2, name: 'Mathematics' }, { id: 3, name: 'Science' }]);
    if (url.includes('/people/assignments')) return respond(200, { items: [assignment], total: 1 });
    return respond(200, {});
  });
}

it('lists teachers, flags one with no assignments, and shows pending invitations', async () => {
  mockApi();
  renderWithClient(<TeachersPage />);
  expect(await screen.findByRole('cell', { name: 'Ira Iyer' })).toBeInTheDocument();
  expect(screen.getByText('None yet')).toBeInTheDocument();
  expect(screen.getByText(/Newt · new@x.test/)).toBeInTheDocument();
  expect(await screen.findByText('Assigned teachers (1)')).toBeInTheDocument();
});

it('invites a teacher with the teacher role', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' && url.endsWith('/auth/invite') ? respond(201, {}) : undefined));
  renderWithClient(<TeachersPage />);
  await userEvent.click(await screen.findByRole('button', { name: '+ Add teacher' }));
  await userEvent.type(await screen.findByLabelText(/Teacher.s name/), 'Mina');
  await userEvent.type(screen.getByLabelText('Email'), 'mina@x.test');
  await userEvent.click(screen.getByRole('button', { name: 'Invite teacher' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Invitation sent');
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/auth/invite'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ name: 'Mina', email: 'mina@x.test', role: 'teacher', student_id: null });
});

it('assigns a teacher to a class, section and subject', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' && url.endsWith('/people/assignments') ? respond(201, assignment) : undefined));
  renderWithClient(<TeachersPage />);
  await screen.findByText('Assign a teacher');
  await waitFor(() => expect(screen.getByRole('option', { name: 'B' })).toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('option', { name: 'Science' })).toBeInTheDocument());
  await userEvent.selectOptions(screen.getByLabelText('Section'), 'B');
  await userEvent.selectOptions(screen.getByLabelText('Subject'), 'Science');
  await userEvent.click(screen.getByRole('button', { name: 'Assign' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Assigned'));
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/people/assignments') && (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ user_id: 7, class_id: 5, section_id: 2, subject_id: 3, is_class_teacher: false });
});

it('class teacher disables the subject and sends no subject; a refusal shows the server message', async () => {
  const spy = mockApi((url, init) =>
    init?.method === 'POST' && url.endsWith('/people/assignments') ? respond(409, { detail: 'Kavita Rao is already the class teacher of Class 10. Remove that assignment first.' }) : undefined);
  renderWithClient(<TeachersPage />);
  await screen.findByText('Assign a teacher');
  await userEvent.selectOptions(await screen.findByLabelText('Subject'), 'All subjects');
  await userEvent.selectOptions(screen.getByLabelText('Role'), 'Class teacher');
  expect(screen.getByLabelText('Subject')).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Assign' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already the class teacher');
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toMatchObject({ subject_id: null, is_class_teacher: true });
});

it('removes an assignment after confirming', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const spy = mockApi((url, init) => (init?.method === 'DELETE' ? respond(200, { deleted: 3 }) : undefined));
  renderWithClient(<TeachersPage />);
  await userEvent.click(await screen.findByRole('button', { name: /Remove Kavita Rao from Class 10 A Mathematics/ }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')).toBe(true));
  expect(String(spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')![0])).toContain('/people/assignments/3');
});

it('with no teachers it asks the admin to invite one first', async () => {
  mockApi(undefined, { teachers: [], pending: [] });
  renderWithClient(<TeachersPage />);
  expect(await screen.findByText(/Invite a teacher first/)).toBeInTheDocument();
});
