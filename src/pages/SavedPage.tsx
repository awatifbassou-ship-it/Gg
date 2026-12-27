import ContentList from '../components/ContentList';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import PostCard from '@/components/PostCard';
import type { FeedPost } from './Home';

export default function SavedPage() {
  const { t } = useI18n();
  const { session } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    const { data: savedRows, error: sErr } = await supabase
      .from('saved_posts')
      .select('post_id, created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });

    if (sErr || !savedRows?.length) {
      if (sErr) setError(t('errGeneric'));
      setPosts([]);
      setLoading(false);
      return;
    }

    const ids = savedRows.map((s: { post_id: string }) => s.post_id);
    const { data: postRows, error: pErr } = await supabase
      .from('posts')
      .select(
        `id, user_id, caption, location_label, created_at,
         profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
         post_media ( id, media_type, storage_path, sort_order )`
      )
      .in('id', ids);
    if (pErr) setError(t('errGeneric'));
    else setPosts((postRows ?? []) as unknown as FeedPost[]);
    setLoading(false);
  }, [session?.user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('saved')}</h1>
      {session && <ContentList source={{ type: 'savedReels', userId: session.user.id }} />}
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
