import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import PostCard from '@/components/PostCard';
import type { City, Country } from '@/lib/types';
import type { FeedPost } from './Home';

export default function CityPage() {
  const { id } = useParams<{ id: string }>();
  const { t, cityName, countryName } = useI18n();
  const [city, setCity] = useState<City | null>(null);
  const [country, setCountry] = useState<Country | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    const { data: c, error: cErr } = await supabase
      .from('cities')
      .select('*, countries ( * )')
      .eq('id', id)
      .maybeSingle();
    if (cErr || !c) {
      setError(t('notFound'));
      setLoading(false);
      return;
    }
    const cityRow = c as unknown as City & { countries: Country };
    setCity(cityRow);
    setCountry(cityRow.countries);

    const { data: postRows, error: pErr } = await supabase
      .from('posts')
      .select(
        `id, user_id, caption, location_label, created_at,
         profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
         post_media ( id, media_type, storage_path, sort_order )`
      )
      .eq('location_city_id', id)
      .order('created_at', { ascending: false })
      .limit(24);
    if (pErr) setError(t('errGeneric'));
    else setPosts((postRows ?? []) as unknown as FeedPost[]);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label={t('loading')} />;
  if (!city) return <ErrorState message={error ?? t('notFound')} onRetry={load} retryLabel={t('retry')} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">{cityName(city)}</h1>
        {country && <p className="text-sm text-neutral-500">{countryName(country)}</p>}
      </div>
      {posts.length ? (
        posts.map((post) => <PostCard key={post.id} post={post} />)
      ) : (
        <EmptyState message={t('noResults')} />
      )}
    </div>
  );
}
