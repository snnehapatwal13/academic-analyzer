/**
 * M8: Users & roles page, jobs/audit page, school analytics page.
 */
import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import UsersPage from './users/page';
import JobsPage from './jobs/page';
import AnalyticsPage from './analytics/page';

afterEach(() => vi.restoreAllMocks());

const ADMIN_ME = me('school_admin');

const USERS = {
  total: 2,
  items: [
    { user_id: 1, name: 'Admin User', email: 'admin@test.com', role: 'school_admin', user_status: 'active', membership_status: 'active', membership_id: 1, locked: false, locked_until: null, last_login: '2026-10-22T10:00:00', failed_logins: 0 },
    { user_id: 2, name: 'Jane Teacher', email: 'jane@test.com', role: 'teacher', user_status: 'active', membership_status: 'disabled', membership_id: 2, locked: false, locked_until: null, last_login: null, failed_logins: 0 },
  ],
};

const LOCKED_USERS = {
  total: 1,
  items: [
    { user_id: 3, name: 'Bob Locked', email: 'bob@test.com', role: 'teacher', user_status: 'active', membership_status: 'active', membership_id: 3, locked: true, locked_until: '2026-10-22T11:00:00', last_login: null, failed_logins: 5 },
  ],
};

const JOBS = [
  { id: 1, name: 'recompute: marks published', status: 'done', queued_at: '2026-10-22T09:00:00', seconds: 60 },
  { id: 2, name: 'sync full', status: 'running', queued_at: '2026-10-22T10:00:00', seconds: null },
];

const ERP = { source: 'csv', usable: true, detail: 'CSV directory is configured' };

const AUDIT = {
  total: 2,
  items: [
    { audit_id: 1, at: '2026-10-22T09:00:00', actor: 'admin@test.com', action: 'POST /interventions', status: 201 },
    { audit_id: 2, at: '2026-10-22T08:00:00', actor: null, action: 'auth.login', status: 200 },
  ],
};

const ANALYTICS = {
  class_risk: [
    { class_id: 1, grade: 10, academic_year: '2026-27', High: 3, Medium: 12, Low: 5, total: 20 },
  ],
  weak_topics: [
    { topic_id: 101, topic: 'Quadratic Equations', subject: 'Mathematics', avg_pct: 38.5, n: 15 },
    { topic_id: 102, topic: 'Organic Chemistry', subject: 'Chemistry', avg_pct: 42.0, n: 12 },
  ],
};

function mockFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, ADMIN_ME);
    if (url.includes('/people/users')) return respond(200, USERS);
    if (url.includes('/jobs')) return respond(200, JOBS);
    if (url.includes('/erp/status')) return respond(200, ERP);
    if (url.includes('/audit-log')) return respond(200, AUDIT);
    if (url.includes('/school-analytics')) return respond(200, ANALYTICS);
    return respond(200, {});
  });
}

// ----------------------------------------------------------------- Users page
it('users page shows the user table with name, role, status', async () => {
  mockFetch();
  renderWithClient(<UsersPage />);
  expect(await screen.findByRole('heading', { name: /Users & roles/i })).toBeInTheDocument();
  expect(await screen.findByText('Jane Teacher')).toBeInTheDocument();
  expect(screen.getByText('Teacher')).toBeInTheDocument();
});

it('users page shows Disabled badge for disabled membership', async () => {
  mockFetch();
  renderWithClient(<UsersPage />);
  await screen.findByText('Jane Teacher');
  expect(screen.getAllByText('Disabled').length).toBeGreaterThanOrEqual(1);
});

it('users page shows Activate button for disabled user', async () => {
  mockFetch();
  renderWithClient(<UsersPage />);
  await screen.findByText('Jane Teacher');
  expect(screen.getAllByRole('button', { name: /Activate/i }).length).toBeGreaterThanOrEqual(1);
});

it('users page shows Unlock button for locked user', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, ADMIN_ME);
    if (url.includes('/people/users')) return respond(200, LOCKED_USERS);
    return respond(200, {});
  });
  renderWithClient(<UsersPage />);
  await screen.findByText('Bob Locked');
  expect(screen.getByRole('button', { name: /Unlock/i })).toBeInTheDocument();
  expect(screen.getByText('Locked')).toBeInTheDocument();
});

it('users page shows Reset password button for every user', async () => {
  mockFetch();
  renderWithClient(<UsersPage />);
  await screen.findByText('Jane Teacher');
  const resets = screen.getAllByRole('button', { name: /Reset password/i });
  expect(resets.length).toBeGreaterThanOrEqual(1);
});

// ----------------------------------------------------------------- Jobs page
it('jobs page shows job list', async () => {
  mockFetch();
  renderWithClient(<JobsPage />);
  expect(await screen.findByRole('heading', { name: /Jobs, sync & audit/i })).toBeInTheDocument();
  expect(await screen.findByText('recompute: marks published')).toBeInTheDocument();
  expect(screen.getByText('sync full')).toBeInTheDocument();
});

it('jobs page shows ERP status and sync button', async () => {
  mockFetch();
  renderWithClient(<JobsPage />);
  expect(await screen.findByText(/CSV directory is configured/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Sync from ERP/i })).toBeInTheDocument();
});

it('jobs page audit tab shows audit entries', async () => {
  mockFetch();
  renderWithClient(<JobsPage />);
  const auditTab = await screen.findByRole('tab', { name: /Audit log/i });
  auditTab.click();
  expect(await screen.findByText('POST /interventions')).toBeInTheDocument();
  expect(screen.getByText('admin@test.com')).toBeInTheDocument();
});

// ----------------------------------------------------------------- Analytics page
it('analytics page shows class risk chart', async () => {
  mockFetch();
  renderWithClient(<AnalyticsPage />);
  expect(await screen.findByRole('heading', { name: /School analytics/i })).toBeInTheDocument();
  expect((await screen.findAllByText(/Class X$/)).length).toBeGreaterThanOrEqual(1);
});

it('analytics page shows weakest topics table', async () => {
  mockFetch();
  renderWithClient(<AnalyticsPage />);
  expect(await screen.findByText('Quadratic Equations')).toBeInTheDocument();
  expect(screen.getByText('Organic Chemistry')).toBeInTheDocument();
  expect(screen.getAllByText('38.5%').length).toBeGreaterThanOrEqual(1);
});
