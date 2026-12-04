import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import TeacherDashboard from './page';

// The trend chart is drawn by Recharts, which needs a real layout; here we only check that it is given the right points.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ data }: { data: unknown[] }) => <div data-testid="trend" data-points={data.length} />,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
}));

afterEach(() => vi.restoreAllMocks());

const dash = (extra: Record<string, unknown> = {}) => ({
  class: { id: 5, grade: 10, academic_year: '2026-27' },
  section: null,
  summary: { students: 12, high: 2, medium: 4, low: 6, predicted_average: 68.4, interventions_running: 3, reassessments_to_mark: 1, last_recompute: '2026-10-22T10:00:00' },
  risk_by_subject: [
    { subject_id: 1, subject: 'Mathematics', high: 2, medium: 4, low: 6, no_data: 0 },
    { subject_id: 2, subject: 'Science', high: 0, medium: 3, low: 5, no_data: 4 },
  ],
  needs_attention: [{ student_id: 1, name: 'Asha Verma', predicted: 58, low: 52, high: 64, risk: 'High', gap_to_target: 17, top_priority: 'Quadratic Equations' }],
  schedule: [
    { kind: 'marks_due', date: '2026-10-18', title: 'Unit test 1', detail: 'Mathematics', assessment_id: 9 },
    { kind: 'practice_due', date: '2026-10-25', title: 'Practice due', detail: 'Asha Verma · Circles', assessment_id: null },
  ],
  activity: [{ at: '2026-10-21T09:00:00', who: 'Kavita Rao', what: 'published “Unit test 1” (12 students)' }],
  trend: [
    { date: '2026-10-01', predicted_average: 64.7, students: 12 },
    { date: '2026-10-10', predicted_average: 68.4, students: 12 },
  ],
  weakest_topics: [{ topic_id: 1, topic: 'Quadratic Equations', subject: 'Mathematics', average: 41.2, students: 12, below: 5 }],
  ...extra,
});

function mockApi(data: unknown = dash(), classes = [{ class_id: 5, grade: 10, academic_year: '2026-27' }], onDashboard?: (url: string) => void) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, classes);
    if (url.endsWith('/people/my-assignments')) return respond(200, [{ class_id: 5, section: null }]);
    if (url.includes('/academics/classes/')) return respond(200, [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]);
    if (url.includes('/dashboard')) {
      onDashboard?.(url);
      return data instanceof Response ? data : respond(200, data);
    }
    return respond(200, {});
  });
}
const view = () =>
  renderWithClient(
    <WorkspaceProvider>
      <TeacherDashboard />
    </WorkspaceProvider>,
  );

it('shows the class, the cards and when predictions were last updated', async () => {
  mockApi();
  view();
  expect(await screen.findByRole('heading', { name: /Class X/ })).toBeInTheDocument();
  expect(screen.getByText(/Predictions last updated/)).toBeInTheDocument();
  const cards = screen.getByText('Students').closest('div')!.parentElement!;
  expect(cards).toHaveTextContent('12');
  expect(screen.getByText('68.4%')).toBeInTheDocument();
  expect(screen.getByText('Reassessments to mark')).toBeInTheDocument();
});

it('lists risk by subject with plain numbers behind each bar', async () => {
  mockApi();
  view();
  expect(await screen.findByText('2 High · 4 Medium · 6 Low')).toBeInTheDocument();
  expect(screen.getByText('0 High · 3 Medium · 5 Low · 4 no data')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Mathematics: 2 high, 4 medium, 6 low risk' })).toBeInTheDocument();
});

it('flags who needs attention with range, gap and focus topic', async () => {
  mockApi();
  view();
  const section = await screen.findByLabelText('Needs attention');
  expect(section).toHaveTextContent('Asha Verma');
  expect(section).toHaveTextContent('High');
  expect(section).toHaveTextContent('52–64%');
  expect(section).toHaveTextContent('17 below target');
  expect(section).toHaveTextContent('focus: Quadratic Equations');
});

it('shows the schedule with links to the sheets, the weakest topics, the activity and the trend', async () => {
  mockApi();
  view();
  const sched = await screen.findByLabelText('Schedule');
  expect(sched).toHaveTextContent('Marks due');
  expect(screen.getByRole('link', { name: 'Unit test 1' })).toHaveAttribute('href', '/teacher/assessments/9');
  expect(screen.getByLabelText('Weakest topics')).toHaveTextContent('5 of 12 students below the “needs improvement” line');
  expect(screen.getByLabelText('Recent activity')).toHaveTextContent('Kavita Rao published “Unit test 1” (12 students)');
  expect(screen.getByTestId('trend')).toHaveAttribute('data-points', '2');
});

it('says there are no results yet instead of showing empty charts', async () => {
  mockApi(dash({ trend: [], needs_attention: [], weakest_topics: [], schedule: [], activity: [], summary: { ...dash().summary, predicted_average: 0, last_recompute: null } }));
  view();
  expect(await screen.findByText(/There are no results yet/)).toBeInTheDocument();
  expect(screen.getByText('No predictions yet')).toBeInTheDocument();
  expect(screen.getByText('No topic results yet.')).toBeInTheDocument();
  expect(screen.queryByTestId('trend')).not.toBeInTheDocument();
});

it('a single recompute shows the value, not a one-point chart', async () => {
  mockApi(dash({ trend: [{ date: '2026-10-01', predicted_average: 64.7, students: 12 }] }));
  view();
  expect(await screen.findByText(/Predicted average 64.7%\. The trend appears after the next update/)).toBeInTheDocument();
});

it('an empty class or section says so', async () => {
  mockApi(dash({ summary: { ...dash().summary, students: 0 } }));
  view();
  expect(await screen.findByText(/no students to show for this class yet/)).toBeInTheDocument();
});

it('a teacher with no classes is told to ask the administrator', async () => {
  mockApi(dash(), []);
  view();
  expect(await screen.findByText(/no classes assigned yet/)).toBeInTheDocument();
});

it('shows the server message when the dashboard cannot be loaded', async () => {
  mockApi(respond(403, { detail: 'You are not assigned to this class.' }));
  view();
  expect(await screen.findByRole('alert')).toHaveTextContent('You are not assigned to this class.');
});

it('explains the risk bar colours with a legend of dots above the chart', async () => {
  mockApi();
  renderWithClient(<WorkspaceProvider><TeacherDashboard /></WorkspaceProvider>);
  const legend = await screen.findByRole('list', { name: 'Risk colours' });
  expect(legend).toHaveTextContent('High risk');
  expect(legend).toHaveTextContent('Medium risk');
  expect(legend).toHaveTextContent('Low risk');
  expect(legend.querySelectorAll('span.rounded-full')).toHaveLength(3);
});
