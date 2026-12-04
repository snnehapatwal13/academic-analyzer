/** "Class 9". The academic year is not part of the name: pages work on the current year. */
export function classLabel(c: { grade: number }, _all?: unknown): string {
  return `Class ${c.grade}`;
}
