'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/api';
import { RISK_BADGE } from './risk';

export interface Pred {
  predicted: number;
  low: number;
  high: number;
  risk: string;
}
export interface PracticeResult {
  topic_before: number | null;
  topic_after: number | null;
  before: Pred | null;
  after: Pred | null;
  shift?: number;
}
export interface PracticeLike {
  id: number;
  status: string;
  reassessment_id: number | null;
}

export const STAGES = [
  ['assigned', 'Assigned'],
  ['in_progress', 'In progress'],
  ['completed', 'To reassess'],
  ['reassessed', 'Reassessed'],
] as const;
const small = 'rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40';

/** Where a practice cycle is: four steps, the current one filled in. */
export function Stage({ status }: { status: string }) {
  const at = Math.max(0, STAGES.findIndex(([k]) => k === status));
  return (
    <div aria-label={`Stage: ${STAGES[at][1]} (${at + 1} of 4)`} role="img" className="flex items-center gap-1">
      {STAGES.map(([k, label], i) => (
        <span key={k} title={label} className={`h-2 w-6 rounded-full ${i < at ? 'bg-neutral-900' : i === at ? 'bg-blue-600' : 'bg-neutral-200'}`} />
      ))}
      <span className="ml-2 text-xs font-medium text-neutral-700">{STAGES[at][1]}</span>
    </div>
  );
}

const range = (p: Pred | null) => (p ? `${p.low}–${p.high}%` : '—');

/** Before and after a reassessment: the topic, and the subject prediction. */
export function ResultSummary({ result, subject }: { result: PracticeResult | null | undefined; subject?: string | null }) {
  if (!result) return null;
  return (
    <div className="text-xs">
      <p><span className="font-medium">Topic</span> {result.topic_before ?? '—'}% → <strong>{result.topic_after ?? '—'}%</strong></p>
      {result.before && result.after && (
        <p>
          <span className="font-medium">{subject ?? 'Subject'}</span> {range(result.before)} <span className={`rounded px-1 ${RISK_BADGE[result.before.risk] ?? ''}`}>{result.before.risk}</span> → <strong>{range(result.after)}</strong>{' '}
          <span className={`rounded px-1 ${RISK_BADGE[result.after.risk] ?? ''}`}>{result.after.risk}</span>
        </p>
      )}
    </div>
  );
}

/** The next step for a practice cycle: start it, mark it completed (which creates the reassessment sheet), or enter the reassessment marks. */
export function PracticeActions({ practice, onChanged }: { practice: PracticeLike; onChanged?: () => void }) {
  const qc = useQueryClient();
  const step = useMutation({
    mutationFn: (action: 'start' | 'complete') => api<{ reassessment_id?: number }>('PATCH', `/interventions/${practice.id}`, { action }),
    onSuccess: () => {
      for (const k of ['report', 'interventions', 'dashboard', 'assessments']) qc.invalidateQueries({ queryKey: [k] });
      onChanged?.();
    },
  });
  const sheet = step.data?.reassessment_id ?? practice.reassessment_id;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {practice.status === 'assigned' && <button className={small} disabled={step.isPending} onClick={() => step.mutate('start')}>Start practice</button>}
      {practice.status === 'in_progress' && <button className={small} disabled={step.isPending} onClick={() => step.mutate('complete')}>Mark practice completed</button>}
      {(practice.status === 'completed' || (step.data && sheet)) && sheet && <Link className={small} href={`/teacher/assessments/${sheet}`}>Enter reassessment marks</Link>}
      {step.isError && <span role="alert" className="text-xs text-red-700">{(step.error as Error).message}</span>}
    </div>
  );
}
