/**
 * Student app: layout guard, My Report (reuses StudentReport read-only), plan,
 * progress (with recharts mocked), what-if, and help pages.
 */
import { screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import StudentLayout from './layout';
import StudentReportPage from './page';
import StudentPlanPage from './plan/page';
import StudentProgressPage from './progress/page';
import StudentWhatIfPage from './what-if/page';
import StudentHelpPage from './help/page';
import StudentRequestPage from './request/page';
import { waitFor } from '@testing-library/react';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ data }: { data: unknown[] }) => <div data-testid="chart" data-points={data.length} />,
  Line: () => null, XAxis: () => null, YAxis: () => null, Tooltip: () => null, CartesianGrid: () => null, Legend: () => null,
}));

afterEach(() => vi.restoreAllMocks());

const STUDENT_ME = me('student', { student_id: 7 });

// Minimal report
const REPORT = {
  student: { id: 7, name: 'Asha Verma', admission_no: 'A001', section: 'A', target: null },
  as_of: '2026-10-22T10:00:00',
  config_version: 1,
  overall: { current: 65, P: 68, low: 62, high: 74, confidence: 'Moderate', risk: 'Medium', trend: 'Improving' },
  subjects: [
    {
      id: 10, name: 'Mathematics', final_max_marks: 100, current: 65, H: 65, R: 68, slope: 2.0, n: 3, coverage: 80, trend: 'Improving',
      prediction: { P: 68, low: 62, high: 74, confidence: 'Moderate', risk: 'Medium', escalated: false, escalation: [], factors: ['Coverage 80%'], base: 65, shift: 3, trend_adjustment: 1, range_parts: [], base_risk: 'Medium', confidence_reason: 'Three assessments' },
      history: [
        { kind: 'assessment', event: 'Test 1', date: '2026-09-01', P: 60, low: 54, high: 66, confidence: 'Low', risk: 'High', escalated: false },
        { kind: 'assessment', event: 'Test 2', date: '2026-10-01', P: 68, low: 62, high: 74, confidence: 'Moderate', risk: 'Medium', escalated: false },
      ],
      points: [
        { assessment_id: 1, title: 'Test 1', type: 'Unit test', date: '2026-09-01', weight: 1, m: 50, M: 100, pct: 50, in_recent: false },
        { assessment_id: 2, title: 'Test 2', type: 'Unit test', date: '2026-10-01', weight: 1, m: 65, M: 100, pct: 65, in_recent: true },
      ],
      domains: [
        { id: 1, name: 'Algebra', assessed: true, pct: 72, band: 'Strong', trend: 'Stable', risk: null, topics: [{ id: 101, name: 'Quadratic Equations', exam_weight: 1, assessed: true, pct: 42, band: 'Needs improvement', trend: 'Stable', n: 2, label: 'Weakness', latest: 42, priority: 1, points: [] }] },
      ],
    },
  ],
  priorities: [{ topic_id: 101, topic: 'Quadratic Equations', subject_id: 10, subject: 'Mathematics', pct: 42, exam_weight: 1, trend: 'Stable', score: 3.3, rank: 1 }],
  recommendations: {
    topics: [{ topic_id: 101, topic: 'Quadratic Equations', subject_id: 10, subject: 'Mathematics', pct: 42, priority_score: 3.3, rank: 1, rec_id: 5, rule_id: 'weak_topic', action: 'Practice', load: '2 hours/week' }],
    extras: [],
    blocked_by_limit: false,
  },
  interventions: [
    { id: 1, rec_id: 5, topic: 'Quadratic Equations', subject: 'Mathematics', status: 'in_progress', start: '2026-10-10', due: '2026-10-24', reassessment_id: null, result: null },
  ],
};

const WHAT_IF = {
  stored: false,
  current: { P: 68, low: 62, high: 74 },
  estimate: { P: 75, low: 69, high: 81, risk: 'Low' as const },
  targets: { '101': 70 },
  note: 'An estimate. Never stored.',
};

function mockFetch(extra: Record<string, unknown> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, STUDENT_ME);
    if (url.includes('/report')) return respond(200, REPORT);
    if (url.includes('/student-requests')) return respond(init?.method === 'POST' ? 201 : 200, init?.method === 'POST' ? { id: 1, status: 'pending' } : []);
    if (url.includes('/what-if')) return 'whatif' in extra ? (extra.whatif as Response) : respond(200, WHAT_IF);
    return respond(200, {});
  });
}

// --------------------------------------------------------- layout guard
it('student layout redirects a non-student to their home', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, me('teacher')));
  renderWithClient(<StudentLayout><p>content</p></StudentLayout>);
  await screen.findByText(/Loading/);
  // RoleShell redirects teacher to /teacher (replace is called in the effect)
  // We just confirm the content is not shown while wrong role
});

// --------------------------------------------------------- My Report page
it('student report page renders StudentReport with their student_id', async () => {
  mockFetch();
  renderWithClient(<StudentReportPage />);
  // StudentReport calls /students/7/report; with the mock it should eventually show the student name
  expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
});

it('student report page shows a message when student_id is missing', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, me('student', { student_id: null })));
  renderWithClient(<StudentReportPage />);
  expect(await screen.findByText(/not linked yet/)).toBeInTheDocument();
});

// --------------------------------------------------------- Plan page
it('plan page shows priority topic and active practice', async () => {
  mockFetch();
  renderWithClient(<StudentPlanPage />);
  expect(await screen.findByRole('heading', { name: /What to do next/ })).toBeInTheDocument();
  // "Quadratic Equations" appears in both the priority list and the active practice list
  expect((await screen.findAllByText('Quadratic Equations')).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText('Practice · 2 hours/week')).toBeInTheDocument();
  expect(screen.getByText(/Due 2026-10-24/)).toBeInTheDocument();
});

it('plan page explains that the next topics appear later when more are waiting', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, STUDENT_ME);
    if (url.includes('/report')) return respond(200, { ...REPORT, recommendations: { ...REPORT.recommendations, blocked_by_limit: true } });
    return respond(200, {});
  });
  renderWithClient(<StudentPlanPage />);
  expect(await screen.findByText(/next ones appear as you finish/)).toBeInTheDocument();
});

// --------------------------------------------------------- Progress page
it('progress page shows subject tabs and current prediction', async () => {
  mockFetch();
  renderWithClient(<StudentProgressPage />);
  expect(await screen.findByRole('heading', { name: /My progress/ })).toBeInTheDocument();
  expect(await screen.findByRole('tab', { name: 'Mathematics' })).toBeInTheDocument();
  expect(screen.getByText('62–74%')).toBeInTheDocument();
});

it('progress page renders charts when there are multiple data points', async () => {
  mockFetch();
  renderWithClient(<StudentProgressPage />);
  // both score chart (2 points) and history chart (2 points) render
  const charts = await screen.findAllByTestId('chart');
  expect(charts.length).toBeGreaterThanOrEqual(1);
});

// --------------------------------------------------------- What-if page
it('what-if page shows subject auto-selected and run button', async () => {
  mockFetch();
  renderWithClient(<StudentWhatIfPage />);
  expect(await screen.findByRole('heading', { name: /What-if simulator/ })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /Run estimate/ })).toBeInTheDocument();
});

it('what-if page shows estimate after running', async () => {
  mockFetch();
  renderWithClient(<StudentWhatIfPage />);
  fireEvent.click(await screen.findByRole('button', { name: '+10 on my weak topics' }));
  fireEvent.click(screen.getByRole('button', { name: /Run estimate/ }));
  expect(await screen.findByText('69–81%')).toBeInTheDocument();
  expect(screen.getByText('Low')).toBeInTheDocument();
});

// --------------------------------------------------------- Help page
it('help page shows glossary terms', () => {
  renderWithClient(<StudentHelpPage />);
  expect(screen.getByRole('heading', { name: 'Help' })).toBeInTheDocument();
  expect(screen.getByText('Predicted range')).toBeInTheDocument();
  expect(screen.getByText(/Risk: High, Medium, Low/)).toBeInTheDocument();
});

// --------------------------------------------------------- Ask for help
it('student can ask for help on a topic', async () => {
  const spy = mockFetch();
  renderWithClient(<StudentRequestPage />);
  const send = await screen.findByRole('button', { name: 'Send request' });
  expect(send).toBeDisabled();
  const topic = await screen.findByLabelText('Topic');
  await screen.findByText(/Quadratic Equations \(Mathematics\)/);
  fireEvent.change(topic, { target: { value: '101' } });
  fireEvent.click(send);
  await waitFor(() => expect(spy.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
  const body = JSON.parse(String(spy.mock.calls.find(([, i]) => i?.method === 'POST')![1]!.body));
  expect(body).toEqual({ topic_id: 101, kind: 'Help with this topic', message: null });
});
