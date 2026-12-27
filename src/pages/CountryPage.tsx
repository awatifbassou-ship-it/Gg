import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import type { City, Country } from '@/lib/types';

export default function CountryPage() {
  const { code } = useParams<{ code: string }>();
  const { t, countryName, cityName } = useI18n();
  const [country, setCountry] = useState<Country | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!code) return;
    setLoading(true);
    setError(null);
    const { data: c, error: cErr } = await supabase
      .from('countries')
      .select('*')
      .eq('code', code)
      .maybeSingle();
    if (cErr || !c) {
      setError(t('notFound'));
      setLoading(false);
      return;
    }
    setCountry(c as Country);
    const { data: cityRows } = await supabase
      .from('cities')
      .select('*')
      .eq('country_id', (c as Country).id)
      .order('name_en');
    setCities((cityRows ?? []) as City[]);
    setLoading(false);
  }, [code]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label={t('loading')} />;
  if (!country)
    return <ErrorState message={error ?? t('notFound')} onRetry={load} retryLabel={t('retry')} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{countryName(country)}</h1>
      {cities.length ? (
        <ul className="grid grid-cols-2 gap-2">
          {cities.map((c) => (
            <li key={c.id}>
              <Link
                to={`/city/${c.id}`}
                className="block rounded-lg border border-neutral-200 px-3 py-2 text-sm font-semibold hover:bg-neutral-50"
              >
                {cityName(c)}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState message={t('noResults')} />
      )}
    </div>
  );
}
