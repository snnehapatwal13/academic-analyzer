import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import MasterSetupPage from './page';
import AdminHome from '../page';

afterEach(() => vi.restoreAllMocks());

function mockApi() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.includes('/academics/classes')) return respond(200, { items: [], total: 12 });
    if (url.includes('/people/students')) return respond(200, { items: [], total: 60 });
    if (url.endsWith('/people/teachers')) return respond(200, { teachers: [{}, {}], pending: [{}] });
    return respond(200, {});
  });
}

it('master setup lists the setup steps with live counts', async () => {
  mockApi();
  renderWithClient(<MasterSetupPage />);
  expect(await screen.findByRole('heading', { name: 'Master setup' })).toBeInTheDocument();
  for (const t of ['1. Academic years', '2. Classes & sections', '3. Subjects', '4. Class subjects', '5. Subject topics']) {
    expect(screen.getByRole('heading', { name: t })).toBeInTheDocument();
  }
  expect(screen.queryByRole('heading', { name: /Teachers|Students/ })).not.toBeInTheDocument();
});

it('the sidebar has one Master setup link with no drop-down', async () => {
  mockApi();
  renderWithClient(<MasterSetupPage />);
  expect(await screen.findByRole('link', { name: 'Master setup' })).toHaveAttribute('href', '/admin/setup');
  expect(screen.queryByRole('button', { name: 'Master setup' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(5);
});

it('home shows only the overview, with no setup or manage tabs', async () => {
  mockApi();
  renderWithClient(<AdminHome />);
  expect(await screen.findByText(/Welcome,/)).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Master setup' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Manage' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
});
