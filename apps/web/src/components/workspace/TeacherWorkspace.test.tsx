import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pathname, renderWithClient, respond } from '@/test-utils';
import TeacherWorkspace from './TeacherWorkspace';
import { WorkspaceProvider, useWorkspace } from './WorkspaceProvider';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  pathname.current = '/teacher';
});
beforeEach(() => window.localStorage.clear());

const classes = [
  { class_id: 5, grade: 10, academic_year: '2026-27' },
  { class_id: 6, grade: 9, academic_year: '2026-27' },
];

function mockApi(mine: unknown[], sections = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, classes);
    if (url.endsWith('/people/my-assignments')) return respond(200, mine);
    if (url.includes('/academics/classes/')) return respond(200, sections);
    return respond(200, {});
  });
}
function Probe() {
  const ws = useWorkspace();
  return <p data-testid="probe">{`${ws.classId}|${ws.section}`}</p>;
}
const view = () =>
  renderWithClient(
    <WorkspaceProvider>
      <TeacherWorkspace>
        <Probe />
      </TeacherWorkspace>
    </WorkspaceProvider>,
  );

it('offers the teacher their classes and picks the first', async () => {
  mockApi([{ class_id: 5, section: null }, { class_id: 6, section: null }]);
  view();
  expect(await screen.findByRole('option', { name: 'Class 9 · 2026-27' })).toBeInTheDocument();
  expect(screen.getByLabelText('Class')).toHaveValue('5');
  expect(screen.getByTestId('probe')).toHaveTextContent('5|');
});

it('a whole-class teacher can pick any section; a section teacher is offered only theirs', async () => {
  mockApi([{ class_id: 5, section: null }]);
  const first = view();
  expect(await screen.findByRole('option', { name: 'Section B' })).toBeInTheDocument();
  first.unmount();
  vi.restoreAllMocks();
  mockApi([{ class_id: 5, section: 'A' }]);
  view();
  expect(await screen.findByRole('option', { name: 'Section A' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Section B' })).not.toBeInTheDocument();
});

it('remembers the choice for next time and resets the section when the class changes', async () => {
  mockApi([{ class_id: 5, section: null }, { class_id: 6, section: null }]);
  const first = view();
  await userEvent.selectOptions(await screen.findByLabelText('Section'), 'B');
  expect(screen.getByTestId('probe')).toHaveTextContent('5|B');
  await userEvent.selectOptions(screen.getByLabelText('Class'), '6');
  expect(screen.getByTestId('probe')).toHaveTextContent('6|');
  first.unmount();
  view();
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('6|'));
});

it('works when the browser blocks storage', async () => {
  mockApi([{ class_id: 5, section: null }]);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  view();
  await userEvent.selectOptions(await screen.findByLabelText('Section'), 'A');
  expect(screen.getByTestId('probe')).toHaveTextContent('5|A');
});

it('marks the current page in the menu', async () => {
  mockApi([{ class_id: 5, section: null }]);
  pathname.current = '/teacher/assessments/9';
  view();
  expect(await screen.findByRole('link', { name: /Assessments/ })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: /Dashboard/ })).not.toHaveAttribute('aria-current');
});

it('the help drawer explains the words and closes with Escape', async () => {
  mockApi([{ class_id: 5, section: null }]);
  view();
  await userEvent.click(await screen.findByRole('button', { name: /Glossary/ }));
  const drawer = screen.getByRole('dialog', { name: 'Help' });
  expect(drawer).toHaveTextContent('Predicted range');
  expect(drawer).toHaveTextContent('Practice cycle');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Help' })).not.toBeInTheDocument();
});

it('a teacher with no classes is told to ask the administrator', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (String(input).endsWith('/classes') ? respond(200, []) : respond(200, [])));
  view();
  expect(await screen.findByText(/no classes assigned yet/)).toBeInTheDocument();
});

// The API lists classes lowest grade first; the first visit should not land on the lowest one.
function mockLowestFirst(mine: unknown[]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/classes')) return respond(200, [...classes].reverse());
    if (url.endsWith('/people/my-assignments')) return respond(200, mine);
    if (url.includes('/academics/classes/')) return respond(200, []);
    return respond(200, {});
  });
}

it('starts on the highest grade the teacher teaches, not the first class in the list', async () => {
  mockLowestFirst([{ class_id: 6, section: null }, { class_id: 5, section: null }]);
  view();
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('5|'));      // Class 10
});

it('starts on a lower grade when that is the only one the teacher teaches', async () => {
  mockLowestFirst([{ class_id: 6, section: null }]);
  view();
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('6|'));      // Class 9
});

it('a remembered choice beats the default', async () => {
  window.localStorage.setItem('workspace.class', '6');
  mockLowestFirst([{ class_id: 6, section: null }, { class_id: 5, section: null }]);
  view();
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('6|'));
});
