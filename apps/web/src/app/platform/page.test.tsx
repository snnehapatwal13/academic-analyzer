import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import PlatformHome from './page';

afterEach(() => vi.restoreAllMocks());

const owner = me('super_admin', { school_id: null, school: null, memberships: [] });
const schools = { items: [{ id: 1, name: 'Greenfield School', board: 'CBSE', academic_year: '2026-27', classes: 2, subjects: 8, admins: 0 }], total: 1, page: 1, page_size: 10 };

function mockApi(onCreate?: (body: unknown) => Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, owner);
    if (url.endsWith('/platform/boards')) return respond(200, [{ board: 'CBSE', grades: [9, 10] }, { board: 'ICSE', grades: [10] }]);
    if (url.includes('/platform/schools') && init?.method === 'POST') return onCreate!(JSON.parse(init.body as string));
    return respond(200, schools);
  });
}

it('lists schools and flags a pending admin invitation', async () => {
  mockApi();
  renderWithClient(<PlatformHome />);
  expect(await screen.findByText('Greenfield School')).toBeInTheDocument();
  expect(screen.getByText('Invitation pending')).toBeInTheDocument();
});

it('creates a school and shows what happened', async () => {
  const spy = mockApi(() => respond(201, { name: 'Riverdale', classes_created: 2, admin_invited: 'm@r.test' }));
  renderWithClient(<PlatformHome />);
  await userEvent.type(await screen.findByLabelText('School name'), 'Riverdale');
  await userEvent.type(screen.getByLabelText(/First admin.s name/), 'Meera');
  await userEvent.type(screen.getByLabelText(/First admin.s email/), 'm@r.test');
  await userEvent.click(screen.getByRole('button', { name: 'Create school' }));
  expect(await screen.findByRole('status')).toHaveTextContent('An invitation was sent to m@r.test');
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toMatchObject({ name: 'Riverdale', board: 'CBSE', admin_email: 'm@r.test' });
});

it('shows the server message when creation is refused', async () => {
  mockApi(() => respond(409, { detail: 'A school called Riverdale already exists.' }));
  renderWithClient(<PlatformHome />);
  await userEvent.type(await screen.findByLabelText('School name'), 'Riverdale');
  await userEvent.type(screen.getByLabelText(/First admin.s name/), 'Meera');
  await userEvent.type(screen.getByLabelText(/First admin.s email/), 'm@r.test');
  await userEvent.click(screen.getByRole('button', { name: 'Create school' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('already exists'));
});
