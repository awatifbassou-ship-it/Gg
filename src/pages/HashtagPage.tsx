import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import PostCard from '@/components/PostCard';
import type { FeedPost } from './Home';

export default function HashtagPage() {
  const { tag } = useParams<{ tag: string }>();
  const { t } = useI18n();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!tag) return;
    setLoading(true);
    setError(null);
    const { data: hashtagRow } = await supabase
      .from('hashtags')
      .select('id')
      .eq('tag', tag.toLowerCase())
      .maybeSingle();

    if (!hashtagRow) {
      setPosts([]);
      setLoading(false);
      return;
    }

    const { data: links, error: lErr } = await supabase
      .from('post_hashtags')
      .select('target_id')
      .eq('hashtag_id', hashtagRow.id)
      .eq('target_type', 'post');

    if (lErr || !links?.length) {
      if (lErr) setError(t('errGeneric'));
      setPosts([]);
      setLoading(false);
      return;
    }

    const ids = links.map((l: { target_id: string }) => l.target_id);
    const { data: postRows, error: pErr } = await supabase
      .from('posts')
      .select(
        `id, user_id, caption, location_label, created_at,
         profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
         post_media ( id, media_type, storage_path, sort_order )`
      )
      .in('id', ids)
      .order('created_at', { ascending: false });
    if (pErr) setError(t('errGeneric'));
    else setPosts((postRows ?? []) as unknown as FeedPost[]);
    setLoading(false);
  }, [tag]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">#{tag}</h1>
      {loading ? (
        <LoadingState label={t('loading')} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} retryLabel={t('retry')} />
      ) : posts.length ? (
        posts.map((p) => <PostCard key={p.id} post={p} />)
      ) : (
        <EmptyState message={t('noResults')} />
      )}
    </div>
  );
}
