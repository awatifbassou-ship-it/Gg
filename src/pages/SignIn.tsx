import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import Spinner from '@/components/Spinner';

export default function SignIn() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) {
      if (err.message.includes('Invalid login')) setError(t('errInvalidCredentials'));
      else setError(t('errGeneric'));
      return;
    }
    navigate('/');
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
        <h1 className="text-center text-2xl font-bold">{t('appName')}</h1>
        <p className="text-center text-sm text-neutral-500">{t('tagline')}</p>

        <input
          type="email"
          required
          placeholder={t('email')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded border border-neutral-300 px-3 py-2"
        />
        <input
          type="password"
          required
          placeholder={t('password')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded border border-neutral-300 px-3 py-2"
        />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded bg-neutral-900 py-2 text-white disabled:opacity-50"
        >
          {busy && <Spinner className="h-4 w-4 border-white/40 border-t-white" />}
          {busy ? t('signingIn') : t('signIn')}
        </button>

        <div className="flex justify-between text-sm">
          <Link to="/forgot-password" className="text-neutral-500 hover:underline">
            {t('forgotPassword')}
          </Link>
        </div>
        <p className="text-center text-sm text-neutral-600">
          {t('noAccount')}{' '}
          <Link to="/signup" className="font-semibold hover:underline">
            {t('signUp')}
          </Link>
        </p>
      </form>
    </div>
  );
}
