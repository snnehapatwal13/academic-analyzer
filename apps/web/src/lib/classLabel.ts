const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** "Class IX". The academic year is not part of the name: pages work on the current year. */
export function classLabel(c: { grade: number }, _all?: unknown): string {
  return `Class ${ROMAN[c.grade - 1] ?? c.grade}`;
}
