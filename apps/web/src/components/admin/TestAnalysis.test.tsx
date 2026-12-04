import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import TestAnalysis, { type TestRow } from './TestAnalysis';

const row = (id: number, extra: Partial<TestRow> = {}): TestRow => ({ assessment_id: id, title: `Test ${id}`, date: '2026-11-0' + id, grade: 9, subject: 'Mathematics', type: 'Unit test', students: 10, average: 70, highest: 95, lowest: 40, passed: 9, weak: 1, ...extra });

it('summarises the tests and points to the lowest average', () => {
  render(<TestAnalysis rows={[row(1), row(2, { title: 'Science Unit 1', subject: 'Science', average: 35, passed: 4, weak: 5 })]} />);
  expect(screen.getByRole('region', { name: 'Tests and exams' })).toBeInTheDocument();
  expect(screen.getByText(/Lowest average/)).toHaveTextContent('Science Unit 1');
  expect(screen.getByText('52.5%')).toBeInTheDocument();          // (70 + 35) / 2, weighted by 10 students each
  expect(screen.getByText('65%')).toBeInTheDocument();            // 13 of 20 passed
});

it('filters by subject and pages ten at a time', async () => {
  const rows = Array.from({ length: 12 }, (_, i) => row(i + 1));
  render(<TestAnalysis rows={[...rows, row(13, { subject: 'Hindi', title: 'Hindi Test' })]} />);
  expect(screen.getByText('1–10 of 13')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Filter tests by subject'), 'Hindi');
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(2);       // header and the one Hindi test
});

it('says so when no test has been published', () => {
  render(<TestAnalysis rows={[]} />);
  expect(screen.getByText(/No published tests yet/)).toBeInTheDocument();
});
