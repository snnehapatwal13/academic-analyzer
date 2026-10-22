import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import TeacherHome from './page';

afterEach(() => vi.restoreAllMocks());

const mine = [
  { id: 1, class_id: 5, grade: 10, academic_year: '2026-27', section: 'A', subject: 'Mathematics', is_class_teacher: false },
  { id: 2, class_id: 5, grade: 10, academic_year: '2026-27', section: 'A', subject: null, is_class_teacher: true },
];

function mockApi(assignments: unknown[], extra?: (url: string) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const custom = extra?.(url);
    if (custom) return custom;
    if (url.endsWith('/auth/me')) return respond(200, me('teacher'));
    if (url.endsWith('/people/my-assignments')) return respond(200, assignments);
    if (url.endsWith('/classes/5/students')) return respond(200, [{ student_id: 1, name: 'Asha', admission_no: 'A1', predicted: 71.5, risk: 'Medium' }, { student_id: 2, name: 'Chitra', admission_no: 'A3', predicted: null, risk: null }]);
    return respond(200, {});
  });
}

it('shows only the teacher\'s own classes with what they teach', async () => {
  mockApi(mine);
  renderWithClient(<TeacherHome />);
  expect(await screen.findByText('Class 10 · 2026-27')).toBeInTheDocument();
  expect(screen.getByText(/Mathematics \(section A\), Class teacher \(section A\)/)).toBeInTheDocument();
});

it('opens a class to list its students, and says when there is no data yet', async () => {
  mockApi(mine);
  renderWithClient(<TeacherHome />);
  await userEvent.click(await screen.findByRole('button', { name: 'Students of Class 10' }));
  expect(await screen.findByText('Asha')).toBeInTheDocument();
  expect(screen.getByText('71.5%')).toBeInTheDocument();
  expect(screen.getByText('No data yet')).toBeInTheDocument();
});

it('a teacher with no assignments is told to ask the administrator', async () => {
  mockApi([]);
  renderWithClient(<TeacherHome />);
  expect(await screen.findByText(/no classes assigned yet/)).toBeInTheDocument();
});

it('shows the server message when the class cannot be opened', async () => {
  mockApi(mine, (url) => (url.endsWith('/classes/5/students') ? respond(403, { detail: 'You are not assigned to this class.' }) : undefined));
  renderWithClient(<TeacherHome />);
  await userEvent.click(await screen.findByRole('button', { name: 'Students of Class 10' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('not assigned');
});
