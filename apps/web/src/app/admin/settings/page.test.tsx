import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import SettingsPage from './page';

afterEach(() => vi.restoreAllMocks());

const thresholds = {
  version: 1,
  values: { 'bands.strong': 80, 'bands.average': 60, 'bands.needs_improvement': 40, 'priority.target': 75, 'risk.low_min': 75, 'risk.medium_min': 55, 'risk.pass_mark': 33,
    'recommendation.max_active_topics': 3, 'recommendation.cycle_days': 14, 'recommendation.exit_pct': 60, 'recommendation.coverage_trigger': 70 },
  labels: { 'bands.strong': 'Strong from (%)', 'bands.average': 'Average from (%)', 'bands.needs_improvement': 'Weak below (%)', 'priority.target': 'School target (%)', 'risk.low_min': 'Low risk from (%)',
    'risk.medium_min': 'Medium risk from (%)', 'risk.pass_mark': 'Pass mark (%)', 'recommendation.max_active_topics': 'Most topics at once', 'recommendation.cycle_days': 'Days per cycle',
    'recommendation.exit_pct': 'Topic leaves at (%)', 'recommendation.coverage_trigger': 'Coverage warning (%)' },
  defaults: {} as Record<string, number>,
};
thresholds.defaults = { ...thresholds.values };

function mockApi(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/settings/thresholds')) return respond(200, thresholds);
    if (url.includes('/settings/history')) {
      return respond(200, { total: 2, items: [
        { version: 2, saved: '2026-10-21T10:00:00', by: 'Priya', note: 'x', changes: [{ label: 'Weak below (%)', old: 40, new: 45 }] },
        { version: 1, saved: '2026-10-01T10:00:00', by: 'system', note: 'Initial settings', changes: [] },
      ] });
    }
    if (url.endsWith('/assessment-types')) return respond(200, [{ id: 1, name: 'Unit test', weight: 1.5, is_final: false, used: false }, { id: 2, name: 'Yearly', weight: 0, is_final: true, used: true }]);
    return respond(200, {});
  });
}

it('saves only what changed and shows the server message when refused', async () => {
  const spy = mockApi((url, init) => (init?.method === 'PUT' ? respond(422, { detail: 'Bands must go Strong > Average > Needs improvement.' }) : undefined));
  renderWithClient(<SettingsPage />);
  const save = await screen.findByRole('button', { name: 'Save thresholds' });
  expect(save).toBeDisabled();
  const weak = screen.getByLabelText('Weak below (%)');
  await userEvent.clear(weak);
  await userEvent.type(weak, '65');
  await userEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Strong > Average');
  const put = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')!;
  expect(JSON.parse((put[1] as RequestInit).body as string)).toEqual({ bands_needs_improvement: 65 });
});

it('history shows who changed what from the old value to the new one', async () => {
  mockApi();
  renderWithClient(<SettingsPage />);
  await userEvent.click(await screen.findByRole('tab', { name: 'History' }));
  expect((await screen.findByText(/Version 2/)).closest('li')).toHaveTextContent('Priya');
  expect(screen.getByText(/Weak below/)).toHaveTextContent('40 → 45');
  expect(screen.getByText('Initial settings')).toBeInTheDocument();
});

it('the final exam type has no weight field and no delete button', async () => {
  mockApi();
  renderWithClient(<SettingsPage />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Assessment types' }));
  expect(await screen.findByLabelText('Weight of Unit test')).toBeInTheDocument();
  expect(screen.queryByLabelText('Weight of Yearly')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Delete Yearly' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete Unit test' })).toBeInTheDocument();
});

it('adds an assessment type', async () => {
  const spy = mockApi((url, init) => (init?.method === 'POST' ? respond(201, {}) : undefined));
  renderWithClient(<SettingsPage />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Assessment types' }));
  await userEvent.type(await screen.findByLabelText('New type name'), 'Lab test');
  await userEvent.click(screen.getByRole('button', { name: 'Add type' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
  const post = spy.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')!;
  expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ name: 'Lab test', weight: 1 });
});

it('offers Reset on a changed threshold and puts the default back', async () => {
  mockApi();
  renderWithClient(<SettingsPage />);
  const weak = await screen.findByLabelText('Weak below (%)');
  await userEvent.clear(weak);
  await userEvent.type(weak, '65');
  await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(screen.getByLabelText('Weak below (%)')).toHaveValue(40);
  expect(screen.getByRole('button', { name: 'Save thresholds' })).toBeDisabled();
});

it('student targets use the same class pills as the curriculum page', async () => {
  mockApi((url) => {
    if (url.includes('/academics/classes')) return respond(200, { items: [{ id: 5, grade: 9, academic_year: '2026-27' }, { id: 6, grade: 10, academic_year: '2026-27' }], total: 2 });
    if (url.includes('/settings/targets')) return respond(200, { school_target: 75, total: 1, items: [{ student_id: 1, name: 'Asha', admission_no: 'A1', target: null }] });
    return undefined;
  });
  renderWithClient(<SettingsPage />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Student targets' }));
  expect(await screen.findByRole('button', { name: 'Class IX' })).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByLabelText('Target for Asha')).toBeInTheDocument();
});
