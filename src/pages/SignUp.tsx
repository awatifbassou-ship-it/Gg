import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import Spinner from '@/components/Spinner';

export default function SignUp() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [checkEmail, setCheckEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError(t('errWeakPassword'));
      return;
    }
    if (!/^[a-z0-9_.]{3,30}$/.test(username)) {
      setError(t('errUsernameTaken'));
      return;
    }
    setBusy(true);
    const { data, error: err } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username, full_name: fullName } },
    });
    setBusy(false);
    if (err) {
      if (err.message.includes('already registered')) setError(t('errEmailInUse'));
      else if (err.message.includes('duplicate key')) setError(t('errUsernameTaken'));
      else setError(t('errGeneric'));
      return;
    }
    // With email confirmation on, there is no session until the link is opened.
    if (!data.session) {
      setCheckEmail(true);
      return;
    }
    navigate('/');
  }

  if (checkEmail) return <p role="status" className="p-8 text-center">{t('checkEmail')}</p>;

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4">
        <h1 className="text-center text-2xl font-bold">{t('signUp')}</h1>

        <input
          type="text"
          required
          placeholder={t('username')}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          className="w-full rounded border border-neutral-300 px-3 py-2"
        />
        <input
          type="text"
          placeholder={t('fullName')}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="w-full rounded border border-neutral-300 px-3 py-2"
        />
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
          {busy ? t('creatingAccount') : t('signUp')}
        </button>

        <p className="text-center text-sm text-neutral-600">
          {t('haveAccount')}{' '}
          <Link to="/signin" className="font-semibold hover:underline">
            {t('signIn')}
          </Link>
        </p>
      </form>
    </div>
  );
}
