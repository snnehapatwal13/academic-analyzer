import type { Report } from './types';

const card = 'rounded-2xl border border-neutral-200 bg-white p-4';
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Insight {
  summary: string[];
  cards: { label: string; value: string; note: string; hint: string; tone: 'good' | 'ok' | 'warn' | 'bad' | 'plain' }[];
}

const levelWord = (p: number) => (p >= 80 ? 'very well' : p >= 65 ? 'well' : p >= 50 ? 'reasonably' : p >= 35 ? 'below the expected level' : 'poorly');
const toneOf = (p: number): Insight['cards'][number]['tone'] => (p >= 70 ? 'good' : p >= 50 ? 'ok' : p >= 35 ? 'warn' : 'bad');

/** Turns the report into a few plain sentences and a handful of cards. Nothing here is new analysis: it only re-says what the report already holds. */
export function buildInsight(r: Report): Insight | null {
  const o = r.overall;
  if (!o) return null;
  const first = r.student.name.split(' ')[0];
  const scored = r.subjects.filter((s) => s.current != null);
  const best = scored.length > 1 ? scored.reduce((a, b) => (b.current! > a.current! ? b : a)) : null;
  const weak = scored.length > 1 ? scored.reduce((a, b) => (b.current! < a.current! ? b : a)) : null;
  const top = r.priorities[0];
  const tests = Math.max(0, ...r.subjects.map((s) => s.n));

  const summary: string[] = [`${first} is doing ${levelWord(o.current)} overall, scoring about ${r1(o.current)}% in the tests so far.`];
  if (best && weak && best.id !== weak.id) summary.push(`${best.name} is the strongest subject (${r1(best.current!)}%) and ${weak.name} needs the most help (${r1(weak.current!)}%).`);
  summary.push(o.trend === 'Declining' ? 'Marks have been going down lately, so this needs attention soon.'
    : o.trend === 'Gradually improving' ? 'Marks have been going up lately, which is a good sign.' : 'Marks have stayed fairly steady.');
  if (top) summary.push(`The first topic to work on is ${top.topic} in ${top.subject} (${r1(top.pct)}% so far).`);
  summary.push(`If things continue as they are, the final exam score is likely to land between ${o.low}% and ${o.high}%.`
    + (o.risk === 'High' ? ' There is a real chance of a poor result unless this improves.' : o.risk === 'Low' ? ' The risk of a poor result is low.' : ''));

  const cards: Insight['cards'] = [
    { label: 'Score so far', value: `${r1(o.current)}%`, note: `across ${tests} test${tests === 1 ? '' : 's'}`, hint: 'Average of all marks in the tests so far.', tone: toneOf(o.current) },
    { label: 'Final exam forecast', value: `${o.low}–${o.high}%`, note: `${o.risk} risk · ${o.confidence} confidence`, hint: 'The score the final exam is likely to give.', tone: o.risk === 'High' ? 'bad' : o.risk === 'Medium' ? 'warn' : 'good' },
    { label: 'Direction', value: o.trend === 'Declining' ? 'Going down' : o.trend === 'Gradually improving' ? 'Going up' : 'Steady', note: 'recent tests vs earlier ones', hint: 'Are recent tests better or worse than earlier ones?', tone: o.trend === 'Declining' ? 'bad' : o.trend === 'Gradually improving' ? 'good' : 'plain' },
  ];
  if (best) cards.push({ label: 'Strongest subject', value: best.name, note: `${r1(best.current!)}% so far`, hint: 'The subject with the highest score so far.', tone: 'good' });
  if (weak) cards.push({ label: 'Needs most help', value: weak.name, note: `${r1(weak.current!)}% so far`, hint: 'The subject with the lowest score so far.', tone: toneOf(weak.current!) });
  if (top) cards.push({ label: 'Work on first', value: top.topic, note: `${top.subject} · ${r1(top.pct)}% so far`, hint: 'The topic where extra practice will help the most.', tone: 'warn' });
  return { summary, cards };
}

const TONE: Record<string, string> = { good: 'border-emerald-200 bg-emerald-50', ok: 'border-amber-200 bg-amber-50', warn: 'border-orange-200 bg-orange-50', bad: 'border-red-200 bg-red-50', plain: 'border-neutral-200 bg-white' };

export default function StudentInsight({ report }: { report: Report }) {
  const ins = buildInsight(report);
  if (!ins) return null;
  return (
    <section aria-label="Student insight" className="space-y-3">
      <div className={card}>
        <h2 className="text-sm font-semibold text-[var(--theme-primary)]">Overall insight</h2>
        <p className="mt-0.5 text-xs text-neutral-500">A short summary of how this student is doing, in plain words.</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#222222] marker:text-neutral-400">
          {ins.summary.map((t) => <li key={t}>{t}</li>)}
        </ul>
        <p className="mt-2 text-xs text-neutral-500">Worked out from the marks so far. An estimate, not a guarantee.</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ins.cards.map((c) => (
          <li key={c.label} className={`rounded-2xl border p-4 ${TONE[c.tone]}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">{c.label}</p>
            <p className="mt-1 text-xl font-bold leading-snug">{c.value}</p>
            <p className="mt-0.5 text-xs text-neutral-700">{c.note}</p>
            <p className="mt-1.5 border-t border-black/5 pt-1.5 text-xs text-neutral-500">{c.hint}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
