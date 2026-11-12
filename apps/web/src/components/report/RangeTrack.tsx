const COLOUR: Record<string, string> = { High: 'bg-red-500', Medium: 'bg-amber-400', Low: 'bg-green-500' };

/** A 0-100 bar with the predicted range highlighted, a tick at the best estimate and, when there is one, a marker at the student's own target. */
export default function RangeTrack({ low, high, predicted, risk, target }: { low: number; high: number; predicted: number; risk: string; target?: number | null }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return (
    <div>
      <div
        role="img"
        aria-label={`Predicted about ${predicted} out of 100, range ${low} to ${high}${target != null ? `, target ${target}` : ''}`}
        className="relative h-3 rounded-full bg-neutral-100"
      >
        <div className={`absolute top-0 h-3 rounded-full opacity-80 ${COLOUR[risk] ?? 'bg-neutral-400'}`} style={{ left: `${clamp(low)}%`, width: `${Math.max(1, clamp(high) - clamp(low))}%` }} />
        <div className="absolute -top-1 h-5 w-0.5 bg-neutral-900" style={{ left: `${clamp(predicted)}%` }} title={`Best estimate ${predicted}`} />
        {target != null && <div className="absolute -top-1 h-5 w-0.5 border-l-2 border-dashed border-blue-700" style={{ left: `${clamp(target)}%` }} title={`Own target ${target}`} />}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-neutral-500" aria-hidden="true">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
    </div>
  );
}
