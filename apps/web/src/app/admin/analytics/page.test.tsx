import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import AnalyticsPage from './page';

afterEach(() => vi.restoreAllMocks());

const data = {
  class_risk: [
    { class_id: 2, grade: 10, academic_year: '2026-27', High: 3, Medium: 4, Low: 5, total: 12 },
    { class_id: 1, grade: 9, academic_year: '2026-27', High: 1, Medium: 3, Low: 4, total: 8 },
    { class_id: 3, grade: 3, academic_year: '2026-27', High: 0, Medium: 0, Low: 0, total: 0 },
  ],
  weak_topics: [
    { topic_id: 1, topic: 'Circles', subject: 'Mathematics', avg_pct: 38, n: 9 },
    { topic_id: 2, topic: 'Electricity', subject: 'Science', avg_pct: 52, n: 7 },
  ],
};

function mockApi(body: unknown = data) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.endsWith('/school-analytics')) return respond(200, body);
    return respond(200, {});
  });
}

it('summarises the school at the top and lists classes in order with roman numerals', async () => {
  mockApi();
  renderWithClient(<AnalyticsPage />);
  expect(await screen.findByText('Students with a prediction')).toBeInTheDocument();
  expect(screen.getByText('20')).toBeInTheDocument(); // 12 + 8
  expect(screen.getByText('20%')).toBeInTheDocument(); // 4 of 20 at high risk
  const rows = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
  expect(rows.map((r) => r.match(/^Class (III|IX|X)/)?.[0])).toEqual(['Class III', 'Class IX', 'Class X']);
  expect(screen.getByText('3 of 12 at high risk')).toBeInTheDocument();
});

it('filters the weakest topics by subject', async () => {
  mockApi();
  renderWithClient(<AnalyticsPage />);
  await screen.findByText('Electricity');
  await userEvent.selectOptions(screen.getByLabelText('Subject'), 'Science');
  expect(screen.queryByText('Circles', { selector: 'td' })).not.toBeInTheDocument();
  expect(screen.getByText('Electricity')).toBeInTheDocument();
});

it('says so plainly when there is no data, and has no accuracy placeholder', async () => {
  mockApi({ class_risk: [], weak_topics: [] });
  renderWithClient(<AnalyticsPage />);
  expect(await screen.findByText('No classes with students yet.')).toBeInTheDocument();
  expect(screen.getByText(/A topic needs marks for at least 3 students/)).toBeInTheDocument();
  expect(screen.queryByText('Prediction accuracy')).not.toBeInTheDocument();
});
