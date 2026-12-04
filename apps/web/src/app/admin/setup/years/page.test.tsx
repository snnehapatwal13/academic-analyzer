import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import YearsPage from './page';

afterEach(() => vi.restoreAllMocks());

it('shows only academic years: no classes and no sections', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/academics/years')) return respond(200, [
      { id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_current: true, classes: 12 },
      { id: 2, label: '2027-28', start_date: '2027-04-01', end_date: '2028-03-31', is_current: false, classes: 0 }]);
    return respond(200, {});
  });
  renderWithClient(<YearsPage />);
  expect(await screen.findByText('Current')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Make 2027-28 current' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add year' })).toBeInTheDocument();
  expect(screen.queryByText(/Class IX/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Sections/)).not.toBeInTheDocument();
});
