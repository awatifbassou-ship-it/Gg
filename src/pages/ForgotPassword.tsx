import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import Spinner from '@/components/Spinner';

export default function ForgotPassword() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (err) setError(t('errGeneric'));
    else setSent(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
        <h1 className="text-center text-2xl font-bold">{t('resetPassword')}</h1>
        {sent ? (
          <p className="text-center text-sm text-green-700">{t('resetLinkSent')}</p>
        ) : (
          <>
            <input
              type="email"
              required
              placeholder={t('email')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded border border-neutral-300 px-3 py-2"
            />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded bg-neutral-900 py-2 text-white disabled:opacity-50"
            >
              {busy && <Spinner className="h-4 w-4 border-white/40 border-t-white" />}
              {t('sendResetLink')}
            </button>
          </>
        )}
        <p className="text-center text-sm">
          <Link to="/signin" className="hover:underline">
            {t('signIn')}
          </Link>
        </p>
      </form>
    </div>
  );
}
