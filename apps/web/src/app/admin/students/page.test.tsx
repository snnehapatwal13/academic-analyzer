import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import StudentsPage from './page';

afterEach(() => vi.restoreAllMocks());

const row = (id: number, name: string, extra = {}) => ({ enrolment_id: id, student_id: id, name, admission_no: `A${id}`, class_id: 5, grade: 10, academic_year: '2026-27', section: 'A', status: 'active', ...extra });
const report = (committed: boolean) => ({
  committed,
  counts: { new: 1, update: 0, error: 1 },
  total: 2,
  rows: [
    { line: 2, admission_no: 'S1', name: 'Asha', grade: '10', section: 'A', academic_year: '2026-27', status: 'new', errors: [] },
    { line: 3, admission_no: 'S2', name: 'Bela', grade: '10', section: 'Z', academic_year: '2026-27', status: 'error', errors: ['Section Z does not exist in Class 10.'] },
  ],
});

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined, students = [row(1, 'Asha Verma'), row(2, 'Bela Rao')]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.includes('/academics/classes?')) return respond(200, { items: [{ id: 5, grade: 10, academic_year: '2026-27' }], total: 1 });
    if (url.endsWith('/sections')) return respond(200, [{ id: 1, name: 'A', students: 0 }, { id: 2, name: 'B', students: 0 }]);
    if (url.includes('/people/students?')) return respond(200, { items: students, total: students.length });
    return respond(200, {});
  });
}

it('lists students with class, section and status', async () => {
  mockApi();
  renderWithClient(<StudentsPage />);
  expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
  expect(screen.getByText('Students (2)')).toBeInTheDocument();
  expect(screen.getAllByText('Class 10 · 2026-27').length).toBeGreaterThan(0);
});

it('adds a student and shows the server message when it is refused', async () => {
  let attempt = 0;
  const spy = mockApi((url, init) => (init?.method === 'POST' && url.endsWith('/people/students') ? (attempt++ === 0 ? respond(409, { detail: 'Admission number A1 already belongs to a student.' }) : respond(201, {})) : undefined));
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: '+ Add student' }));
  await userEvent.type(await screen.findByLabelText('Admission no.'), 'A1');
  await userEvent.type(screen.getByLabelText('Name'), 'New Kid');
  await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already belongs');
  await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Student added'));
  const post = spy.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST').pop()!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toMatchObject({ class_id: 5, admission_no: 'A1', name: 'New Kid', section: null });
});

it('import wizard: preview shows row errors, then imports only the valid rows', async () => {
  const spy = mockApi((url) => {
    if (url.endsWith('/import/preview')) return respond(200, report(false));
    if (url.endsWith('/import/commit')) return respond(200, report(true));
    return undefined;
  });
  renderWithClient(<StudentsPage />);
  const file = new File(['admission_no,name,class,section\nS1,Asha,10,A\nS2,Bela,10,Z\n'], 'kids.csv', { type: 'text/csv' });
  await userEvent.click(await screen.findByRole('button', { name: 'Import file' }));
  await userEvent.upload(await screen.findByLabelText('Choose a CSV file'), file);
  expect(await screen.findByText(/Section Z does not exist in Class 10/)).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('1 new, 0 to update, 1 with errors');
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/import/commit'))).toBe(false); // nothing saved yet
  await userEvent.click(screen.getByRole('button', { name: 'Import 1 student' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('saved. Rows with errors were skipped'));
  const commit = spy.mock.calls.find((c) => String(c[0]).endsWith('/import/commit'))!;
  expect(JSON.parse((commit[1] as RequestInit).body as string).csv).toContain('S1,Asha,10,A');
  expect(screen.getByRole('button', { name: 'Import another file' })).toBeInTheDocument();
});

it('import wizard: can show only the rows with errors', async () => {
  mockApi((url) => (url.endsWith('/import/preview') ? respond(200, report(false)) : undefined));
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Import file' }));
  await userEvent.upload(await screen.findByLabelText('Choose a CSV file'), new File(['x'], 'k.csv', { type: 'text/csv' }));
  await screen.findByText(/Section Z does not exist/);
  await userEvent.click(screen.getByLabelText('Show only rows with errors'));
  expect(screen.queryByText('Asha')).not.toBeInTheDocument();
  expect(screen.getByText('Bela')).toBeInTheDocument();
});

it('import wizard: a file with the wrong columns shows the server message and nothing to import', async () => {
  mockApi((url) => (url.endsWith('/import/preview') ? respond(422, { detail: 'The file needs these columns: admission_no, name, class.' }) : undefined));
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Import file' }));
  await userEvent.upload(await screen.findByLabelText('Choose a CSV file'), new File(['id,x\n1,2\n'], 'bad.csv', { type: 'text/csv' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('needs these columns');
  expect(screen.queryByRole('button', { name: /^Import \d/ })).not.toBeInTheDocument();
});

it('withdraws a student after confirming, and shows why a delete is refused', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const spy = mockApi((url, init) => {
    if (init?.method === 'DELETE') return respond(409, { detail: 'Asha Verma has marks, so cannot be deleted. Withdraw them instead; their history stays.' });
    if (init?.method === 'PATCH') return respond(200, {});
    return undefined;
  });
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Withdraw Asha Verma' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')).toBe(true));
  const patch = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')!;
  expect(String(patch[0])).toContain('/people/enrolments/1');
  expect(JSON.parse((patch[1] as RequestInit).body as string)).toEqual({ status: 'withdrawn' });
  await userEvent.click(screen.getByRole('button', { name: 'Delete Asha Verma' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('has marks');
});

it('edits a student inline', async () => {
  const spy = mockApi((url, init) => (init?.method === 'PATCH' && url ? respond(200, {}) : undefined));
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Asha Verma' }));
  const name = screen.getByLabelText('Name', { selector: 'tr input' });
  await userEvent.clear(name);
  await userEvent.type(name, 'Asha V');
  await userEvent.click(within(name.closest('form') as HTMLElement).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/people/students/1'))).toBe(true));
  const patch = spy.mock.calls.find((c) => String(c[0]).endsWith('/people/students/1'))!;
  expect(JSON.parse((patch[1] as RequestInit).body as string)).toEqual({ name: 'Asha V', admission_no: 'A1' });
});

const access = (extra = {}) => ({
  student: { student_id: 1, name: 'Asha Verma', admission_no: 'A1' },
  student_login: { status: 'none', name: null, email: null },
  student_invitation_id: null,
  guardians: [{ guardian_id: 4, name: 'Rita Verma', email: 'rita@p.test', relationship: 'mother' }],
  pending_parents: [{ invitation_id: 9, name: 'Sam', email: 'sam@p.test', relationship: 'father', expires_at: '2026-10-30T10:00:00' }],
  ...extra,
});

it('access panel: shows parents and waiting invitations, links a parent and says when no email was needed', async () => {
  const spy = mockApi((url, init) => {
    if (url.endsWith('/students/1/access')) return respond(200, access());
    if (init?.method === 'POST' && url.endsWith('/students/1/guardians')) return respond(201, { invited: false, linked: true, email: 'rita@p.test' });
    return undefined;
  });
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Access for Asha Verma' }));
  expect(await screen.findByText(/Rita Verma/)).toBeInTheDocument();
  expect(screen.getByText(/invitation waiting/)).toHaveTextContent('Sam');
  await userEvent.type(screen.getByLabelText('Parent email for Asha Verma'), 'new@p.test');
  await userEvent.type(screen.getByLabelText('Parent name for Asha Verma'), 'New Parent');
  await userEvent.click(screen.getByRole('button', { name: 'Add parent' }));
  expect(await screen.findByRole('status')).toHaveTextContent('no email was needed');
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/students/1/guardians'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ email: 'new@p.test', name: 'New Parent', relationship: 'mother' });
});

it('access panel: invites a student login, and unlinks a parent after confirming', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const spy = mockApi((url, init) => {
    if (url.endsWith('/students/1/access')) return respond(200, access());
    if (init?.method === 'POST' && url.endsWith('/students/1/login')) return respond(201, {});
    if (init?.method === 'DELETE') return respond(200, {});
    return undefined;
  });
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Access for Asha Verma' }));
  await userEvent.type(await screen.findByLabelText('Student login email for Asha Verma'), 'asha@k.test');
  await userEvent.click(screen.getByRole('button', { name: 'Invite' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/students/1/login'))).toBe(true));
  await userEvent.click(screen.getByRole('button', { name: 'Unlink Rita Verma' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).includes('/people/guardians/4'))).toBe(true));
});

it('access panel: shows the server message when a student already has a login', async () => {
  mockApi((url, init) => {
    if (url.endsWith('/students/1/access')) return respond(200, access({ student_login: { status: 'active', name: 'Asha', email: 'asha@k.test' } }));
    if (init?.method === 'DELETE') return respond(404, { detail: 'No waiting invitation found.' });
    return undefined;
  });
  renderWithClient(<StudentsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Access for Asha Verma' }));
  expect(await screen.findByText('Has a login')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cancel invitation for Sam' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No waiting invitation');
});
