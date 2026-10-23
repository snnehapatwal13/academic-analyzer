import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import NotificationBell from './NotificationBell';

afterEach(() => vi.restoreAllMocks());

const notifList = (unread = 2, items: object[] = [
  { id: 1, kind: 'request', title: 'New request from Asha', body: 'Help needed.', entity_type: 'student_request', entity_id: 5, read: false, created_at: '2026-10-01T10:00:00Z' },
  { id: 2, kind: 'marks_published', title: 'Marks published: Unit Test 1', body: '30 student(s) affected.', entity_type: 'assessment', entity_id: 3, read: false, created_at: '2026-10-01T09:00:00Z' },
]) => ({ total: items.length, unread, items });

function mockApi(list = notifList()) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/notifications/read-all')) return respond(200, { updated: list.unread });
    if (url.match(/\/notifications\/\d+\/read/)) return respond(200, { ok: true });
    if (url.includes('/notifications')) return respond(200, list);
    return respond(404, {});
  });
}

it('shows unread badge with count', async () => {
  mockApi();
  renderWithClient(<NotificationBell />);
  expect(await screen.findByText('2')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /notifications, 2 unread/i })).toBeInTheDocument();
});

it('shows no badge when all read', async () => {
  mockApi(notifList(0, [{ id: 1, kind: 'test', title: 'Old', body: 'b', entity_type: null, entity_id: null, read: true, created_at: '2026-10-01T10:00:00Z' }]));
  renderWithClient(<NotificationBell />);
  await screen.findByRole('button', { name: /^notifications$/i });
  expect(screen.queryByText('0')).not.toBeInTheDocument();
});

it('opens dropdown on click and lists notifications', async () => {
  mockApi();
  renderWithClient(<NotificationBell />);
  const btn = await screen.findByRole('button', { name: /notifications/i });
  await userEvent.click(btn);
  expect(await screen.findByText('New request from Asha')).toBeInTheDocument();
  expect(screen.getByText('Marks published: Unit Test 1')).toBeInTheDocument();
});

it('shows empty state when no notifications', async () => {
  mockApi(notifList(0, []));
  renderWithClient(<NotificationBell />);
  const btn = await screen.findByRole('button', { name: /^notifications$/i });
  await userEvent.click(btn);
  expect(await screen.findByText(/no notifications yet/i)).toBeInTheDocument();
});

it('marks single notification read on click', async () => {
  const spy = mockApi();
  renderWithClient(<NotificationBell />);
  const btn = await screen.findByRole('button', { name: /notifications/i });
  await userEvent.click(btn);
  const item = await screen.findByText('New request from Asha');
  await userEvent.click(item);
  await waitFor(() => {
    const patches = spy.mock.calls.filter((c) => String(c[0]).includes('/notifications/') && (c[1] as RequestInit)?.method === 'PATCH');
    expect(patches).toHaveLength(1);
  });
});

it('mark-all-read button calls the endpoint', async () => {
  const spy = mockApi();
  renderWithClient(<NotificationBell />);
  const btn = await screen.findByRole('button', { name: /notifications/i });
  await userEvent.click(btn);
  const markAll = await screen.findByRole('button', { name: /mark all read/i });
  await userEvent.click(markAll);
  await waitFor(() => {
    const posts = spy.mock.calls.filter((c) => String(c[0]).includes('/notifications/read-all'));
    expect(posts).toHaveLength(1);
  });
});

it('closes dropdown when clicking outside', async () => {
  mockApi();
  renderWithClient(<NotificationBell />);
  const btn = await screen.findByRole('button', { name: /notifications/i });
  await userEvent.click(btn);
  expect(await screen.findByRole('heading', { name: /notifications/i })).toBeInTheDocument();
  await userEvent.click(document.body);
  await waitFor(() => expect(screen.queryByRole('heading', { name: /notifications/i })).not.toBeInTheDocument());
});
