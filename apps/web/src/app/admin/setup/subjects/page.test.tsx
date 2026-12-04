import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import SubjectsPage from './page';

afterEach(() => vi.restoreAllMocks());

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/curriculum/subject-list')) return respond(200, [{ name: 'English', custom: false, id: null }, { name: 'Robotics', custom: true, id: 4 }]);
    return respond(200, {});
  });
}

it('lists the subjects; only the school\'s own can be removed', async () => {
  mockApi();
  renderWithClient(<SubjectsPage />);
  expect(await screen.findByText('English')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove Robotics' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove English' })).not.toBeInTheDocument();
});

it('adds a subject to the list', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' ? respond(201, { id: 5, name: 'Music', custom: true }) : undefined));
  renderWithClient(<SubjectsPage />);
  await userEvent.type(await screen.findByLabelText('New subject name'), 'Music');
  await userEvent.click(screen.getByRole('button', { name: 'Add subject' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(String(post[0])).toContain('/curriculum/subject-list');
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ name: 'Music' });
});
