import { screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import WhatIfPage from './page';

afterEach(() => vi.restoreAllMocks());

const STUDENTS = [
  { student_id: 1, name: 'Asha Verma', admission_no: 'A001', risk: 'High' as const },
  { student_id: 2, name: 'Raj Sharma', admission_no: 'A002', risk: 'Low' as const },
];
const SUBJECTS = [{ id: 10, name: 'Mathematics' }, { id: 11, name: 'Science' }];
const REPORT = {
  subjects: [
    {
      name: 'Mathematics',
      domains: [
        {
          name: 'Algebra',
          topics: [
            { id: 101, name: 'Quadratic Equations', pct: 42, band: 'Needs improvement' },
            { id: 102, name: 'Polynomials', pct: 76, band: 'Strong' },
          ],
        },
      ],
    },
  ],
};
const WHAT_IF_RESULT = {
  stored: false,
  current: { P: 55.0, low: 50, high: 60 },
  estimate: { P: 62.0, low: 57, high: 67, risk: 'Medium' as const },
  targets: { '101': 60.0 },
  rho: 0.5,
  weighted_sum: 4.5,
  note: 'An estimate. Never stored as the official prediction.',
};

function mockApi(whatIfResult: unknown = WHAT_IF_RESULT) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, [{ class_id: 5, grade: 10, academic_year: '2026-27' }]);
    if (url.endsWith('/people/my-assignments')) return respond(200, [{ class_id: 5, section: null }]);
    if (url.includes('/academics/classes/')) return respond(200, []);
    if (url.includes('/curriculum/classes/')) return respond(200, SUBJECTS);
    if (url.endsWith('/students')) return respond(200, STUDENTS);
    if (url.includes('/report')) return respond(200, REPORT);
    if (url.includes('/what-if')) return whatIfResult instanceof Response ? whatIfResult : respond(200, whatIfResult);
    return respond(200, {});
  });
}

const view = () =>
  renderWithClient(
    <WorkspaceProvider>
      <WhatIfPage />
    </WorkspaceProvider>,
  );

it('shows the page heading and student list', async () => {
  mockApi();
  view();
  expect(await screen.findByRole('heading', { name: /What-if simulator/ })).toBeInTheDocument();
  expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
  expect(screen.getByText('Raj Sharma')).toBeInTheDocument();
});

it('shows subject buttons after selecting a student', async () => {
  mockApi();
  view();
  const asha = await screen.findByRole('button', { name: /Asha Verma/ });
  fireEvent.click(asha);
  expect(await screen.findByRole('button', { name: 'Mathematics' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Science' })).toBeInTheDocument();
});

it('shows topic table with current % after choosing a subject', async () => {
  mockApi();
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  expect(await screen.findByText('Quadratic Equations')).toBeInTheDocument();
  expect(screen.getByText('Polynomials')).toBeInTheDocument();
  expect(screen.getAllByText('42%').length).toBeGreaterThan(0);
});

it('gives every topic row its own key and its own input, from the report\'s topic ids', async () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mockApi();
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  await screen.findByText('Quadratic Equations');
  expect(err.mock.calls.some((c) => String(c[0]).includes('unique "key"'))).toBe(false);
  const boxes = screen.getAllByRole('spinbutton');
  expect(boxes.map((b) => (b as HTMLInputElement).value)).toEqual(['42', '76']);      // each row keeps its own value
});

it('shows the three scenario buttons', async () => {
  mockApi();
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  await screen.findByText('Quadratic Equations');
  expect(screen.getByRole('button', { name: 'Custom topics' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '+10 on weak topics' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'After recommended practice' })).toBeInTheDocument();
});

it('shows the estimate after running the scenario', async () => {
  mockApi();
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  await screen.findByText('Quadratic Equations');

  fireEvent.click(screen.getByRole('button', { name: '+10 on weak topics' }));
  fireEvent.click(screen.getByRole('button', { name: 'Run estimate' }));

  expect(await screen.findByText('50–60%')).toBeInTheDocument();   // current
  expect(screen.getByText('57–67%')).toBeInTheDocument();           // estimate
  expect(screen.getByText('Medium')).toBeInTheDocument();
  expect(screen.getByText(/An estimate\. Never stored/)).toBeInTheDocument();
});

it('shows delta between current and estimate', async () => {
  mockApi();
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  await screen.findByText('Quadratic Equations');
  fireEvent.click(screen.getByRole('button', { name: '+10 on weak topics' }));
  fireEvent.click(screen.getByRole('button', { name: 'Run estimate' }));
  // delta = 62 - 55 = +7
  expect(await screen.findByText('+7 pts')).toBeInTheDocument();
});

it('lists topics that were modelled in the result', async () => {
  mockApi();
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  await screen.findByText('Quadratic Equations');
  fireEvent.click(screen.getByRole('button', { name: '+10 on weak topics' }));
  fireEvent.click(screen.getByRole('button', { name: 'Run estimate' }));
  // topic 101 = Quadratic Equations went from 42% to 60%
  expect(await screen.findByText(/Quadratic Equations: 42% → 60%/)).toBeInTheDocument();
});

it('shows error alert when the API returns an error', async () => {
  mockApi(respond(409, { detail: 'No assessments in this subject yet' }));
  view();
  fireEvent.click(await screen.findByRole('button', { name: /Asha Verma/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Mathematics' }));
  await screen.findByText('Quadratic Equations');
  fireEvent.click(screen.getByRole('button', { name: '+10 on weak topics' }));
  fireEvent.click(screen.getByRole('button', { name: 'Run estimate' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
});

it('shows "What-if" in the NAV', async () => {
  const { NAV } = await import('@/components/workspace/TeacherWorkspace');
  expect(NAV.some((n) => n.href === '/teacher/what-if')).toBe(true);
});
