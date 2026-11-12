import { HELP } from '@/components/workspace/helpContent';

export default function StudentHelpPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Help</h1>
        <p className="text-sm text-neutral-500">What the words on this app mean.</p>
      </div>
      <dl className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5">
        {HELP.map((h) => (
          <div key={h.term}>
            <dt className="font-semibold text-sm">{h.term}</dt>
            <dd className="mt-0.5 text-sm text-neutral-600">{h.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
