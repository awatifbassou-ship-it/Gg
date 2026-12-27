import { Link } from 'react-router-dom';
import { Search, MessageCircle } from 'lucide-react';
import { useI18n, LANGS } from '@/lib/i18n';

export default function TopBar() {
  const { t, lang, setLang } = useI18n();

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-2 md:max-w-3xl">
        <Link to="/" className="text-lg font-bold">
          {t('appName')}
        </Link>
        <div className="flex items-center gap-3">
          <select
            aria-label={t('language')}
            value={lang}
            onChange={(e) => setLang(e.target.value as typeof lang)}
            className="rounded border border-neutral-200 bg-white px-2 py-1 text-sm"
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <Link to="/search" aria-label={t('search')} className="p-1.5 hover:text-neutral-600">
            <Search size={20} />
          </Link>
          <Link to="/messages" aria-label={t('messages')} className="p-1.5 hover:text-neutral-600">
            <MessageCircle size={20} />
          </Link>
        </div>
      </div>
    </header>
  );
}
