import Link from 'next/link';
import { t } from '@/lib/i18n';

/** The centred card used by every signed-out page. */
export default function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-100 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-neutral-900 text-sm font-bold text-white">m</span>
          <span className="text-lg font-bold tracking-tight">{t('app.nameLong')}</span>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-neutral-600">{footer}</div>}
      </div>
    </main>
  );
}

export function Field({ label, id, ...props }: { label: string; id: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label htmlFor={id} className="block text-sm font-medium">
      {label}
      <input id={id} name={id} {...props} className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal outline-none focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10" />
    </label>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="w-full rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
      {busy ? t('common.pleaseWait') : children}
    </button>
  );
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </p>
  ) : null;
}

export { Link };
