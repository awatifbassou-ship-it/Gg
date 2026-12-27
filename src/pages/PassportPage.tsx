import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import type { Country, City } from '@/lib/types';

interface VisitRow {
  id: string;
  city_id: string | null;
  country_id: string | null;
  status: 'declared' | 'verified';
  cities: City | null;
}

export default function PassportPage() {
  const { t, countryName, cityName } = useI18n();
  const [countries, setCountries] = useState<Country[]>([]);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [selectedCountry, setSelectedCountry] = useState('');
  const [cities, setCities] = useState<City[]>([]);
  const [selectedCity, setSelectedCity] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [{ data: visitRows, error: vErr }, { data: countryRows }] = await Promise.all([
      supabase
        .from('visited_destinations')
        .select('id, city_id, country_id, status, cities ( id, name_en, name_ar, name_fr, country_id )')
        .order('created_at', { ascending: false }),
      supabase.from('countries').select('*').order('name_en'),
    ]);
    if (vErr) setError(t('errGeneric'));
    setVisits((visitRows ?? []) as unknown as VisitRow[]);
    setCountries((countryRows ?? []) as Country[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!selectedCountry) {
      setCities([]);
      return;
    }
    supabase
      .from('cities')
      .select('*')
      .eq('country_id', selectedCountry)
      .order('name_en')
      .then(({ data }) => setCities((data ?? []) as City[]));
  }, [selectedCountry]);

  async function addVisit() {
    if (selectedCity) {
      const { error: err } = await supabase
        .from('visited_destinations')
        .insert({ city_id: selectedCity, country_id: selectedCountry, status: 'declared' });
      if (err) {
        setError(t('errGeneric'));
        return;
      }
    } else if (selectedCountry) {
      const { error: err } = await supabase
        .from('visited_destinations')
        .insert({ country_id: selectedCountry, status: 'declared' });
      if (err) {
        setError(t('errGeneric'));
        return;
      }
    }
    setSelectedCity('');
    setSelectedCountry('');
    load();
  }

  async function removeVisit(id: string) {
    const { error: err } = await supabase.from('visited_destinations').delete().eq('id', id);
    if (!err) setVisits((prev) => prev.filter((v) => v.id !== id));
  }

  if (loading) return <LoadingState label={t('loading')} />;
  if (error) return <ErrorState message={error} onRetry={load} retryLabel={t('retry')} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('myPassport')}</h1>

      <div className="space-y-2 rounded-xl border border-neutral-200 p-3">
        <select
          value={selectedCountry}
          onChange={(e) => {
            setSelectedCountry(e.target.value);
            setSelectedCity('');
          }}
          className="w-full rounded border border-neutral-300 px-2 py-2 text-sm"
        >
          <option value="">{t('selectCountry')}</option>
          {countries.map((c) => (
            <option key={c.id} value={c.id}>
              {countryName(c)}
            </option>
          ))}
        </select>
        <select
          value={selectedCity}
          onChange={(e) => setSelectedCity(e.target.value)}
          disabled={!selectedCountry}
          className="w-full rounded border border-neutral-300 px-2 py-2 text-sm disabled:opacity-50"
        >
          <option value="">{t('selectCity')}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {cityName(c)}
            </option>
          ))}
        </select>
        <button
          onClick={addVisit}
          disabled={!selectedCountry}
          className="w-full rounded bg-neutral-900 py-2 text-sm text-white disabled:opacity-50"
        >
          + {t('myPassport')}
        </button>
      </div>

      {visits.length ? (
        <ul className="divide-y divide-neutral-100">
          {visits.map((v) => (
            <li key={v.id} className="flex items-center justify-between py-2 text-sm">
              <span>
                {v.cities
                  ? cityName(v.cities)
                  : v.country_id
                  ? countryName(countries.find((c) => c.id === v.country_id)!)
                  : ''}
                {v.status === 'verified' && <span className="ms-2 text-xs text-green-600">✓</span>}
              </span>
              <button onClick={() => removeVisit(v.id)} className="text-xs text-red-600 hover:underline">
                {t('delete')}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState message={t('noResults')} />
      )}
    </div>
  );
}
