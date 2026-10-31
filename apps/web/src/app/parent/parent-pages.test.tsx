/**
 * Parent app: layout with child switcher, child's report (read-only),
 * plan, progress and the "send a request" page.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import ParentLayout from './layout';
import ParentReportPage from './page';
import ParentPlanPage from './plan/page';
import ParentProgressPage from './progress/page';
import ParentRequestPage from './request/page';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ data }: { data: unknown[] }) => <div data-testid="chart" data-points={data.length} />,
  Line: () => null, XAxis: () => null, YAxis: () => null, Tooltip: () => null, CartesianGrid: () => null, Legend: () => null,
}));

afterEach(() => vi.restoreAllMocks());

const PARENT_ME = me('parent', {
  children: [
    { id: 7, name: 'Asha Verma' },
    { id: 8, name: 'Raj Verma' },
  ],
});

const REPORT = {
  student: { id: 7, name: 'Asha Verma', admission_no: 'A001', section: 'A', target: null },
  as_of: '2026-10-22T10:00:00',
  config_version: 1,
  overall: { current: 65, P: 68, low: 62, high: 74, confidence: 'Moderate', risk: 'Medium', trend: 'Improving' },
  subjects: [
    {
      id: 10, name: 'Mathematics', final_max_marks: 100, current: 65, H: 65, R: 68, slope: 2.0, n: 3, coverage: 80, trend: 'Improving',
      prediction: { P: 68, low: 62, high: 74, confidence: 'Moderate', risk: 'Medium', escalated: false, escalation: [], factors: [], base: 65, shift: 3, trend_adjustment: 1, range_parts: [], base_risk: 'Medium', confidence_reason: '' },
      history: [
        { kind: 'assessment', event: 'Test 1', date: '2026-09-01', P: 60, low: 54, high: 66, confidence: 'Low', risk: 'High', escalated: false },
        { kind: 'assessment', event: 'Test 2', date: '2026-10-01', P: 68, low: 62, high: 74, confidence: 'Moderate', risk: 'Medium', escalated: false },
      ],
      points: [],
      domains: [
        { id: 1, name: 'Algebra', assessed: true, pct: 72, band: 'Strong', trend: 'Stable', risk: null, topics: [
          { id: 101, name: 'Quadratic Equations', exam_weight: 1, assessed: true, pct: 42, band: 'Needs improvement', trend: 'Stable', n: 2, label: 'Weakness', latest: 42, priority: 1, points: [] }
        ] },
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

function mockFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, PARENT_ME);
    if (url.includes('/report')) return respond(200, REPORT);
    if (url.includes('/student-requests')) return respond(200, []);
    return respond(200, {});
  });
}

function wrap(child: React.ReactNode) {
  return renderWithClient(<ParentLayout>{child}</ParentLayout>);
}

// --------------------------------------------------------- layout
it('parent layout shows the child switcher with both children', async () => {
  mockFetch();
  wrap(<p>page content</p>);
  expect(await screen.findByRole('combobox', { name: 'Select child' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Asha Verma' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Raj Verma' })).toBeInTheDocument();
});

it('parent layout shows a message when there are no children linked', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(respond(200, me('parent', { children: [] })));
  wrap(<p>page content</p>);
  expect(await screen.findByText(/No students linked/)).toBeInTheDocument();
});

// --------------------------------------------------------- Report
it("parent report page shows the child's report read-only", async () => {
  mockFetch();
  wrap(<ParentReportPage />);
  expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
});

// --------------------------------------------------------- Plan
it("parent plan page shows child's priority topic and active practice", async () => {
  mockFetch();
  wrap(<ParentPlanPage />);
  expect(await screen.findByRole('heading', { name: /What Asha Verma should work on/ })).toBeInTheDocument();
  // "Quadratic Equations" appears in both priority list and active practice
  expect((await screen.findAllByText('Quadratic Equations')).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText(/Due 2026-10-24/)).toBeInTheDocument();
});

// --------------------------------------------------------- Progress
it("parent progress page shows subject tab and prediction range", async () => {
  mockFetch();
  wrap(<ParentProgressPage />);
  expect(await screen.findByRole('heading', { name: /Asha Verma's progress/ })).toBeInTheDocument();
  expect(await screen.findByRole('tab', { name: 'Mathematics' })).toBeInTheDocument();
  expect(screen.getByText('62–74%')).toBeInTheDocument();
});

it('parent progress page renders chart when history has multiple points', async () => {
  mockFetch();
  wrap(<ParentProgressPage />);
  expect(await screen.findByTestId('chart')).toBeInTheDocument();
});

// --------------------------------------------------------- Request
it('parent request page shows the topic dropdown and send button', async () => {
  mockFetch();
  wrap(<ParentRequestPage />);
  expect(await screen.findByRole('heading', { name: /Send a request/ })).toBeInTheDocument();
  expect(await screen.findByLabelText('Topic')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument();
});

it('parent request page populates the topic dropdown from report priorities', async () => {
  mockFetch();
  wrap(<ParentRequestPage />);
  await screen.findByRole('heading', { name: /Send a request/ });
  // After the report loads, priority topics appear as options
  expect(await screen.findByText(/Quadratic Equations \(Mathematics\)/)).toBeInTheDocument();
});

it('parent request page sends a topic and a kind the API accepts', async () => {
  const spy = mockFetch();
  wrap(<ParentRequestPage />);
  const send = await screen.findByRole('button', { name: 'Send request' });
  expect(send).toBeDisabled(); // a topic is required
  const topic = await screen.findByLabelText('Topic');
  await screen.findByText(/Quadratic Equations \(Mathematics\)/);
  fireEvent.change(topic, { target: { value: (topic as HTMLSelectElement).options[1].value } });
  fireEvent.click(send);
  await waitFor(() => expect(spy.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
  const body = JSON.parse(String(spy.mock.calls.find(([, i]) => i?.method === 'POST')![1]!.body));
  expect(typeof body.topic_id).toBe('number');
  expect(body.kind).toBe('Help with this topic');
});
