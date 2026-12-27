import ContentList from '../components/ContentList';
import { PUBLIC_PROFILE } from '../lib/profile';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search as SearchIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import Avatar from '@/components/Avatar';
import { LoadingState } from '@/components/states';
import type { Country, City, Profile, TourismCategory } from '@/lib/types';

interface SearchResults {
  users: Profile[];
  countries: Country[];
  cities: City[];
  categories: TourismCategory[];
  tags: { tag: string }[];
}

const EMPTY: SearchResults = { users: [], countries: [], cities: [], categories: [], tags: [] };

export default function Search() {
  const { t, countryName, cityName } = useI18n();
  const [contentCount, setContentCount] = useState(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>(EMPTY);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query.trim().replace(/^#/, '');
    if (q.length < 2) {
      setResults(EMPTY);
      return;
    }
    setLoading(true);
    const timeout = setTimeout(async () => {
      const like = `%${q}%`;
      const [users, countries, cities, cats, tags] = await Promise.all([
        supabase
          .from('profiles')
          .select(PUBLIC_PROFILE)
          .or(`username.ilike.${like},full_name.ilike.${like}`)
          .limit(5),
        supabase
          .from('countries')
          .select('*')
          .or(`name_en.ilike.${like},name_ar.ilike.${like},name_fr.ilike.${like},code.ilike.${like}`)
          .limit(5),
        supabase
          .from('cities')
          .select('*')
          .or(`name_en.ilike.${like},name_ar.ilike.${like},name_fr.ilike.${like}`)
          .limit(5),
        supabase
          .from('tourism_categories')
          .select('*')
          .or(`name_en.ilike.${like},name_ar.ilike.${like},name_fr.ilike.${like},slug.ilike.${like}`)
          .limit(5),
        supabase.from('hashtags').select('tag').ilike('tag', like).limit(5),
      ]);
      setResults({
        users: (users.data ?? []) as Profile[],
        countries: (countries.data ?? []) as Country[],
        cities: (cities.data ?? []) as City[],
        categories: (cats.data ?? []) as TourismCategory[],
        tags: (tags.data ?? []) as { tag: string }[],
      });
      setLoading(false);
    }, 300);
    return () => clearTimeout(timeout);
  }, [query]);

  const section = (title: string, body: React.ReactNode) =>
    body ? <div key={title}>{body}</div> : null;

  const hasResults =
    results.users.length ||
    results.countries.length ||
    results.cities.length ||
    results.categories.length ||
    results.tags.length;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-full border border-neutral-300 px-3 py-2">
        <SearchIcon size={18} className="text-neutral-400" />
        <input
          autoFocus
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="w-full bg-transparent outline-none"
        />
      </div>

      {loading && <LoadingState />}

      {!loading && query.trim().length >= 2 && !hasResults && !contentCount && (
        <p className="py-8 text-center text-neutral-500">{t('noResults')}</p>
      )}

      {!loading &&
        results.users.length > 0 &&
        section(
          t('users'),
          <ul className="divide-y divide-neutral-100">
            {results.users.map((u) => (
              <li key={u.id}>
                <Link to={`/u/${u.username}`} className="flex items-center gap-3 py-2">
                  <Avatar url={u.avatar_url} alt={u.username} size={40} />
                  <div>
                    <p className="text-sm font-semibold">{u.username}</p>
                    {u.full_name && <p className="text-xs text-neutral-500">{u.full_name}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

      {!loading &&
        results.countries.length > 0 &&
        section(
          t('countries'),
          <ul className="divide-y divide-neutral-100">
            {results.countries.map((c) => (
              <li key={c.id}>
                <Link to={`/country/${c.code}`} className="block py-2 text-sm font-semibold hover:underline">
                  {countryName(c)}
                </Link>
              </li>
            ))}
          </ul>
        )}

      {!loading &&
        results.cities.length > 0 &&
        section(
          t('cities'),
          <ul className="divide-y divide-neutral-100">
            {results.cities.map((c) => (
              <li key={c.id}>
                <Link to={`/city/${c.id}`} className="block py-2 text-sm font-semibold hover:underline">
                  {cityName(c)}
                </Link>
              </li>
            ))}
          </ul>
        )}

      {!loading &&
        results.categories.length > 0 &&
        section(
          t('category'),
          <ul className="divide-y divide-neutral-100">
            {results.categories.map((c) => (
              <li key={c.id} className="py-2 text-sm">
                <Link to={`/category/${c.id}`} className="block">{countryName(c)}</Link>
              </li>
            ))}
          </ul>
        )}

            {query.trim().length > 1 && <ContentList source={{ type: 'search', query: query.trim() }} onCount={setContentCount} />}
{!loading &&
        results.tags.length > 0 &&
        section(
          t('tags'),
          <ul className="divide-y divide-neutral-100">
            {results.tags.map((tg) => (
              <li key={tg.tag}>
                <Link
                  to={`/hashtag/${tg.tag}`}
                  className="block py-2 text-sm font-semibold text-blue-600 hover:underline"
                >
                  #{tg.tag}
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
