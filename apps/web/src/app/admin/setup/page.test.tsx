import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  for (const t of ['Academic years & classes', 'Subjects & topics', 'Students', 'Teachers', 'Assessments', 'Prediction settings']) {
    expect(screen.getByRole('heading', { name: t })).toBeInTheDocument();
  }
  expect(await screen.findByText('60')).toBeInTheDocument();
});

it('the sidebar has a Master setup group that starts with Overview', async () => {
  mockApi();
  renderWithClient(<MasterSetupPage />);
  const group = await screen.findByRole('button', { name: 'Master setup' });
  if (group.getAttribute('aria-expanded') !== 'true') await userEvent.click(group);
  expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/admin/setup');
  expect(screen.getByRole('link', { name: 'Academics' })).toBeInTheDocument();
});

it('home shows only the overview, with no setup or manage tabs', async () => {
  mockApi();
  renderWithClient(<AdminHome />);
  expect(await screen.findByText(/Welcome,/)).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Master setup' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Manage' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
});
