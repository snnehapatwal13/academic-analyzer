import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import RangeTrack from './RangeTrack';

it('describes the prediction in words for screen readers and places the range on the bar', () => {
  const { container } = render(<RangeTrack low={68} high={76} predicted={72.4} risk="Medium" target={85} />);
  expect(screen.getByRole('img')).toHaveAccessibleName('Predicted about 72.4 out of 100, range 68 to 76, target 85');
  const bars = container.querySelectorAll<HTMLElement>('[style]');
  expect(bars[0].style.left).toBe('68%');
  expect(bars[0].style.width).toBe('8%');
  expect(bars[0]).toHaveClass('bg-amber-400');
  expect(bars[1].style.left).toBe('72.4%');
  expect(bars[2].style.left).toBe('85%');
});

it('keeps an out-of-range or zero-width range visible and inside the bar', () => {
  const { container } = render(<RangeTrack low={-5} high={120} predicted={130} risk="Low" />);
  const bars = container.querySelectorAll<HTMLElement>('[style]');
  expect(bars[0].style.left).toBe('0%');
  expect(bars[0].style.width).toBe('100%');
  expect(bars[1].style.left).toBe('100%');
  const narrow = render(<RangeTrack low={60} high={60} predicted={60} risk="High" />);
  expect(narrow.container.querySelectorAll<HTMLElement>('[style]')[0].style.width).toBe('1%');
  expect(screen.getAllByRole('img')[0]).not.toHaveAccessibleName(/target/);
});
