/** Colours for the three risk levels, shared by every workspace screen. */
export const RISK_BADGE: Record<string, string> = {
  High: 'bg-red-100 text-red-800',
  Medium: 'bg-amber-100 text-amber-800',
  Low: 'bg-green-100 text-green-800',
};

/** Colours for the four performance bands. */
export const BAND_STYLE: Record<string, string> = {
  Strong: 'bg-green-200 text-green-900',
  Average: 'bg-lime-100 text-lime-900',
  'Needs improvement': 'bg-amber-200 text-amber-900',
  Weak: 'bg-red-200 text-red-900',
};
