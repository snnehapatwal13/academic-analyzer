import Link from 'next/link';
import { t } from '@/lib/i18n';

/** The centred card used by every signed-out page. */
export default function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="auth-wrap">
      <div className="auth-card">
        <div className="auth-left">
          <div className="mb-8 flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-neutral-900 text-sm font-bold text-white">A</span>
            <span className="text-lg font-bold tracking-tight">{t('app.nameLong')}</span>
          </div>
          <h1 className="text-base font-bold text-[#292929]">{title}</h1>
          {subtitle && <p className="mt-1 text-xs text-neutral-500">{subtitle}</p>}
          <div className="mt-5">{children}</div>
          {footer && <div className="mt-5 text-sm text-neutral-600">{footer}</div>}
        </div>
        <div className="auth-right" aria-hidden="true">
          <div className="auth-right-inner">
            <p className="text-2xl font-bold leading-snug">{t('auth.tagline')}</p>
            <ul className="mt-5 space-y-2 text-sm text-neutral-700">
              <li>• {t('auth.point1')}</li>
              <li>• {t('auth.point2')}</li>
              <li>• {t('auth.point3')}</li>
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}

export function Field({ label, id, ...props }: { label: string; id: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label htmlFor={id} className="block text-sm font-medium">
      {label}
      <input id={id} name={id} {...props} className="mt-1 block w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px] font-normal" />
    </label>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="w-full rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60">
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
