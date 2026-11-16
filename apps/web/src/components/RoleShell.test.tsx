import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, replace, respond } from '@/test-utils';
import RoleShell from './RoleShell';

afterEach(() => vi.restoreAllMocks());

function mockApi(profile: object) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, profile);
    if (url.endsWith('/auth/switch-school')) return respond(200, me('super_admin', { school_id: null, school: null, memberships: [] }));
    return respond(200, { items: [], unread: 0 });
  });
}

it('lets a platform owner inside a school go back to all schools', async () => {
  const spy = mockApi(me('school_admin', { acting_as_owner: true, user: { id: 1, name: 'Owner', email: 'o@x.test', is_super_admin: true } }));
  replace.mockClear();
  renderWithClient(<RoleShell allow={['school_admin']} title="Admin">{() => <p>inside</p>}</RoleShell>);
  await userEvent.click(await screen.findByRole('button', { name: 'Back to all schools' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/platform'));
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/auth/switch-school'))!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ school_id: null });
});

it('does not show that button to an ordinary school admin', async () => {
  mockApi(me('school_admin'));
  renderWithClient(<RoleShell allow={['school_admin']} title="Admin">{() => <p>inside</p>}</RoleShell>);
  expect(await screen.findByText('inside')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Back to all schools' })).not.toBeInTheDocument();
});

it('shows no notification bell to a platform owner who has not opened a school (there are no notifications at that level)', async () => {
  const spy = mockApi(me('super_admin', { school_id: null, school: null, memberships: [], user: { id: 1, name: 'Owner', email: 'o@x.test', is_super_admin: true } }));
  renderWithClient(<RoleShell allow={['super_admin']} title="Platform">{() => <p>platform</p>}</RoleShell>);
  expect(await screen.findByText('platform')).toBeInTheDocument();
  expect(spy.mock.calls.some((c) => String(c[0]).includes('/notifications'))).toBe(false);
});
