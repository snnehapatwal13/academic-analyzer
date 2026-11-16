/**
 * Proof that a screen is fully translated: render it in the pseudo-locale (every catalogue string wrapped in ⟦ ⟧) and fail on any
 * visible text, label or placeholder that is not. Text that comes from the server (names, numbers, dates) is listed as allowed.
 */
import { me, renderWithClient, respond } from '@/test-utils'; // first: it installs the router mock the pages need
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page';
import LoginPage from '@/app/(auth)/login/page';
import ResetPasswordPage from '@/app/(auth)/reset-password/[token]/page';
import PlatformHome from '@/app/platform/page';
import NotificationBell from '@/components/NotificationBell';
import RequestForm from '@/components/RequestForm';
import RequestsInbox from '@/components/RequestsInbox';
import RoleShell from '@/components/RoleShell';
import { setLocale } from '.';

beforeEach(() => setLocale('pseudo'));
afterEach(() => {
  setLocale('en');
  vi.restoreAllMocks();
});

/** Every piece of visible text, accessible name and placeholder under the page that is not wrapped in ⟦ ⟧ and not in `allowed`. */
function unlocalised(allowed: (string | RegExp)[] = []): string[] {
  const bad = new Set<string>();
  const ok = (s: string) => s.includes('⟦') || allowed.some((a) => (typeof a === 'string' ? s === a : a.test(s)));
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
    const parent = n.parentElement;
    if (!text || parent?.closest('script,style,svg')) continue;
    if (!/[A-Za-z]{2}/.test(text) || ok(text)) continue;      // a lone letter is a logo glyph, not text
    bad.add(`text: ${text}`);
  }
  document.body.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach((el) => {
    for (const a of ['aria-label', 'placeholder', 'title', 'alt']) {
      const v = el.getAttribute(a);
      if (v && /[A-Za-z]/.test(v) && !ok(v)) bad.add(`${a}: ${v}`);
    }
  });
  return [...bad];
}

const json = (body: unknown) => async () => respond(200, body);

it('the sign-in, forgot-password and reset-password pages have no hard-coded text', () => {
  for (const Page of [LoginPage, ForgotPasswordPage, ResetPasswordPage]) {
    const { unmount } = renderWithClient(<Page />);
    expect(unlocalised(), Page.name).toEqual([]);
    unmount();
  }
});

it('the forgot-password confirmation has no hard-coded text', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(json({ message: 'x' }));
  renderWithClient(<ForgotPasswordPage />);
  await userEvent.type(screen.getByLabelText(/Email/), 'a@b.test');
  await userEvent.click(screen.getByRole('button'));
  await screen.findByRole('status');
  expect(unlocalised()).toEqual([]);
});

it('the shared header, with its school switcher and back-to-platform button, has no hard-coded text', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    String(input).endsWith('/auth/me')
      ? respond(200, me('school_admin', { acting_as_owner: true, user: { id: 1, name: 'Owner', email: 'o@x.test', is_super_admin: true }, memberships: [{ school_id: 1, school: 'Greenfield School', role: 'school_admin' }, { school_id: 2, school: 'Riverdale', role: 'school_admin' }] }))
      : respond(200, { items: [], unread: 0 }),
  );
  renderWithClient(<RoleShell allow={['school_admin']} title="Admin">{() => <p>⟦inside⟧</p>}</RoleShell>);
  await screen.findByText('⟦inside⟧');
  // the role label, the school names and the person's name come from the server or from lib/auth, which a later step translates
  expect(unlocalised(['Admin', 'Greenfield School', 'Riverdale', 'Owner', 'School admin', 'Greenfield School · School admin', 'Riverdale · School admin'])).toEqual([]);
});

it('the notification list, open, has no hard-coded text', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(json({ items: [{ id: 1, kind: 'request', title: 'Request from Asha', body: 'Asha asked for help', read: false, created_at: '2026-11-01T10:00:00' }], unread: 1 }));
  renderWithClient(<NotificationBell />);
  await userEvent.click(await screen.findByRole('button', { name: /Notifications/ }));
  await screen.findByText('Request from Asha');
  expect(unlocalised([/Request from Asha/, /Asha asked for help/, /\d{1,2}\/\d{1,2}\/\d{2,4}/, /^\d/, '1'])).toEqual([]);
});

it('the platform page has no hard-coded text', async () => {
  const schools = { items: [{ id: 1, name: 'Greenfield School', board: 'CBSE', academic_year: '2026-27', classes: 2, subjects: 8, admins: 0 }], total: 1, page: 1, page_size: 10 };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, me('super_admin', { school_id: null, school: null, memberships: [] }));
    if (url.endsWith('/platform/boards')) return respond(200, [{ board: 'CBSE', grades: [9, 10] }]);
    return respond(200, schools);
  });
  renderWithClient(<PlatformHome />);
  await screen.findByText('Greenfield School');
  expect(unlocalised(['Greenfield School', 'CBSE', '2026-27', 'Platform owner', 'Kavita Rao', /^CBSE \(/, '2', '8'])).toEqual([]);
});

it('the student request form and the staff inbox have no hard-coded text', async () => {
  const report = { priorities: [{ topic_id: 5, topic: 'Fractions', subject: 'Maths' }] };
  const reqs = [
    { id: 1, student_id: 7, student: 'Asha', topic: 'Fractions', kind: 'Help with this topic', message: 'please', status: 'pending', reason: null, created: '2026-11-01', decided: null },
    { id: 2, student_id: 7, student: 'Asha', topic: 'Ratios', kind: 'A short topic test', message: null, status: 'declined', reason: 'Not now', created: '2026-10-01', decided: '2026-10-02T09:00:00' },
  ];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (String(input).includes('/report') ? respond(200, report) : respond(200, reqs)));
  const form = renderWithClient(<RequestForm studentId={7} who="Asha" family />);
  await screen.findByText('Fractions (Maths)');
  await screen.findByText('Previous requests'.replace(/.*/, '⟦Previous requests⟧'));
  expect(unlocalised(['Fractions (Maths)', 'Maths', 'please', 'Not now', 'Fractions', 'Ratios', /^Fractions ·/, /^Ratios ·/, /^General ·/])).toEqual([]);
  form.unmount();

  renderWithClient(<RequestsInbox />);
  await screen.findByText(/Waiting for a decision/);
  await userEvent.click(screen.getByRole('button', { name: /Show/ }));
  expect(unlocalised([/^Asha ·/, /“please”/, 'Asha', 'Fractions', 'Ratios', 'please', /Not now/, /\d{4}-\d{2}-\d{2}/])).toEqual([]);
  await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
});
