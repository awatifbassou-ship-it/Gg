import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { SignedVideo } from './SignedMedia';

export type Source =
  | { type: 'userReels' | 'savedReels' | 'userReposts'; userId: string }
  | { type: 'search'; query: string }
  | { type: 'category'; categoryId: string };
type Reel = { id: string; storage_path: string };
type Post = { id: string; caption: string };

/** Compact links to reels and posts. RLS decides what the viewer gets back. */
export default function ContentList({ source, onCount }: { source: Source; onCount?: (n: number) => void }) {
  const { t } = useI18n();
  const [reels, setReels] = useState<Reel[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(source);

  const load = useCallback(async () => {
    const s = JSON.parse(key) as Source;
    const reelCols = 'id, storage_path';
    if (s.type === 'search') {
      const like = `%${s.query}%`;
      const [r, p] = await Promise.all([
        supabase.from('reels').select(reelCols).ilike('caption', like).limit(12),
        supabase.from('posts').select('id, caption').ilike('caption', like).limit(12),
      ]);
      return { reels: r.data, posts: p.data, error: r.error || p.error };
    }
    if (s.type === 'category') {
      const links = await supabase.from('post_categories').select('target_type, target_id')
        .eq('category_id', s.categoryId).order('created_at', { ascending: false }).limit(48);
      const ids = (type: string) => (links.data ?? []).filter((l) => l.target_type === type).map((l) => l.target_id as string);
      const [r, p] = await Promise.all([
        supabase.from('reels').select(reelCols).in('id', ids('reel')),
        supabase.from('posts').select('id, caption').in('id', ids('post')),
      ]);
      return { reels: r.data, posts: p.data, error: links.error || r.error || p.error };
    }
    if (s.type === 'userReels') {
      const r = await supabase.from('reels').select(reelCols).eq('user_id', s.userId).order('created_at', { ascending: false }).limit(24);
      return { reels: r.data, posts: [], error: r.error };
    }
    if (s.type === 'savedReels') {
      const r = await supabase.from('saved_reels').select(`reels ( ${reelCols} )`).eq('user_id', s.userId).order('created_at', { ascending: false }).limit(48);
      return { reels: (r.data as unknown as { reels: Reel | null }[] | null)?.map((x) => x.reels), posts: [], error: r.error };
    }
    const [r, p] = await Promise.all([
      supabase.from('reel_reposts').select(`reels ( ${reelCols} )`).eq('user_id', s.userId).order('created_at', { ascending: false }).limit(24),
      supabase.from('reposts').select('posts ( id, caption )').eq('user_id', s.userId).order('created_at', { ascending: false }).limit(24),
    ]);
    return {
      reels: (r.data as unknown as { reels: Reel | null }[] | null)?.map((x) => x.reels),
      posts: (p.data as unknown as { posts: Post | null }[] | null)?.map((x) => x.posts),
      error: r.error || p.error,
    };
  }, [key]);

  useEffect(() => {
    let active = true;
    void load().then((res) => {
      if (!active) return;
      setFailed(!!res.error);
      onCount?.((res.reels?.filter(Boolean).length ?? 0) + (res.posts?.filter(Boolean).length ?? 0));
      setReels((res.reels ?? []).filter((x): x is Reel => !!x));
      setPosts((res.posts ?? []).filter((x): x is Post => !!x));
    });
    return () => { active = false; };
  }, [load, onCount]);

  if (failed) return <p role="alert" className="text-sm text-red-600">{t('errGeneric')}</p>;
  if (!reels.length && !posts.length) return source.type === 'category' ? <p>{t('noResults')}</p> : null;
  return (
    <section className="space-y-2">
      {source.type === 'userReposts' && <h2 className="font-semibold">{t('repost')}</h2>}
      {!!reels.length && (
        <div className="grid grid-cols-3 gap-1">
          {reels.map((r) => (
            <Link key={r.id} to={`/reels?reel=${r.id}`} aria-label={t('reels')}>
              <SignedVideo path={r.storage_path} muted playsInline preload="metadata" className="aspect-[9/16] w-full bg-neutral-200 object-cover" />
            </Link>
          ))}
        </div>
      )}
      {posts.map((p) => (
        <Link key={p.id} to={`/post/${p.id}`} className="block truncate border-b border-neutral-100 py-2 text-sm">{p.caption || t('post')}</Link>
      ))}
    </section>
  );
}
