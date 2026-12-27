import { Link } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import PostCard from '@/components/PostCard';
import { SignedVideo } from '@/components/SignedMedia';
import { useInfiniteScroll } from '@/lib/useInfiniteScroll';

const PAGE = 10;

interface FeedProfile {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
}

export interface FeedPost {
  id: string;
  user_id: string;
  caption: string;
  location_label: string | null;
  created_at: string;
  profiles: FeedProfile;
  post_media: { id: string; media_type: string; storage_path: string; sort_order: number }[];
}

type FeedReel = { id: string; storage_path: string; caption: string; profiles: { username: string } };
type Item = { kind: 'post' | 'reel'; item_id: string; activity_at: string; reposter: string | null };

export default function Home() {
  const { t } = useI18n();
  const { session } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [reels, setReels] = useState<FeedReel[]>([]);
  const [page, setPage] = useState(0);
  const busy = useRef(false);
  const generation = useRef(0);
  // The last row the server returned. The de-duplicated list can end on a different item.
  const cursor = useRef<Item | null>(null);

  const load = useCallback(
    async (reset: boolean) => {
      if (!reset && busy.current) return;
      if (reset) {
        generation.current += 1;
        cursor.current = null;
      }
      const current = generation.current;
      busy.current = true;
      setLoading(true);
      setError(null);
      const after = cursor.current;
      const feed = await supabase.rpc('home_feed', { before_at: after?.activity_at ?? null, before_id: after?.item_id ?? null, lim: PAGE });
      const rows = (feed.data ?? []) as Item[];
      const idsOf = (kind: Item['kind']) => rows.filter((r) => r.kind === kind).map((r) => r.item_id);
      const [details, videos] = await Promise.all([
        supabase
          .from('posts')
          .select(
            `id, user_id, caption, location_label, created_at,
             profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
             post_media ( id, media_type, storage_path, sort_order )`
          )
          .in('id', idsOf('post')),
        supabase
          .from('reels')
          .select('id, storage_path, caption, profiles!reels_user_id_fkey ( username )')
          .in('id', idsOf('reel')),
      ]);
      if (current !== generation.current) return;
      busy.current = false;
      setLoading(false);
      if (feed.error || details.error || videos.error) {
        setError(t('errGeneric'));
        return;
      }
      const found = (details.data ?? []) as unknown as FeedPost[];
      const foundReels = (videos.data ?? []) as unknown as FeedReel[];
      cursor.current = rows[rows.length - 1] ?? cursor.current;
      setPosts((prev) => (reset ? found : [...prev, ...found]));
      setReels((prev) => (reset ? foundReels : [...prev, ...foundReels]));
      setItems((prev) => {
        const all = reset ? rows : [...prev, ...rows];
        return [...new Map(all.map((r) => [r.kind + r.item_id, r])).values()];
      });
      setHasMore(rows.length === PAGE);
      setPage((n) => n + 1);
    },
    [t]
  );

  useEffect(() => {
    if (session) void load(true);
  }, [session?.user?.id]);

  // After an error, only the retry button asks again, so a failing request cannot loop.
  const sentinel = useInfiniteScroll(() => void load(false), hasMore && !loading && !error, page);

  if (!items.length && loading) return <LoadingState label={t('loading')} />;
  if (error && !items.length)
    return <ErrorState message={error} onRetry={() => load(true)} retryLabel={t('retry')} />;
  if (!items.length && !loading) return <EmptyState message={t('homeFeedEmpty')} />;

  return (
    <div className="space-y-4">
      {items.map((item) => {
        const post = item.kind === 'post' ? posts.find((p) => p.id === item.item_id) : undefined;
        const reel = item.kind === 'reel' ? reels.find((r) => r.id === item.item_id) : undefined;
        return (
          <div key={item.kind + item.item_id}>
            {item.reposter && (
              <p className="pb-1 text-xs text-neutral-500">
                <Link to={`/u/${item.reposter}`}>{item.reposter}</Link> · {t('repost')}
              </p>
            )}
            {post && <PostCard post={post} />}
            {item.kind === 'reel' && (
              <Link to={`/reels?reel=${item.item_id}`} className="block overflow-hidden rounded-xl border border-neutral-200 bg-white text-sm">
                {reel && <SignedVideo path={reel.storage_path} muted playsInline preload="metadata" className="max-h-[420px] w-full bg-neutral-900 object-contain" />}
                <span className="block truncate p-3">
                  {reel && <strong className="me-2">{reel.profiles.username}</strong>}
                  {reel?.caption || `${t('reels')} →`}
                </span>
              </Link>
            )}
          </div>
        );
      })}
      <div ref={sentinel} aria-hidden="true" />
      {loading && <p role="status" className="py-2 text-center text-sm">{t('loading')}</p>}
      {error && <ErrorState message={error} onRetry={() => load(false)} retryLabel={t('retry')} />}
      {!hasMore && !loading && !error && <EmptyState message="· · ·" />}
    </div>
  );
}
