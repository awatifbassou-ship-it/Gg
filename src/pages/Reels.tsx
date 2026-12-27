import { report } from '@/lib/report';
import RepostButton from '../components/RepostButton';
import { SignedVideo } from '../components/SignedMedia';
import Comments from '../components/Comments';
import { useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MessageCircle, Share2, Bookmark, Volume2, VolumeX } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { removeUploads } from '@/lib/media';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import Avatar from '@/components/Avatar';
import { ErrorState, EmptyState, LoadingState } from '@/components/states';

const PAGE = 5;
/** Videos kept mounted on each side of the active reel; the rest are placeholders. */
const WINDOW = 2;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ReelRow {
  id: string;
  user_id: string;
  caption: string;
  storage_path: string;
  view_count: number;
  created_at: string;
  location_label: string | null;
  profiles: { id: string; username: string; avatar_url: string | null };
}

export default function Reels() {
  const { t } = useI18n();
  const { session } = useAuth();
  const [reels, setReels] = useState<ReelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const busy = useRef(false);
  const done = useRef(false);
  const generation = useRef(0);
  const cursor = useRef<{ id: string; created_at: string } | null>(null);
  const [missing, setMissing] = useState(false);
  const [buffering, setBuffering] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef(new Set<string>());
  const [muted, setMuted] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [failedVideos, setFailedVideos] = useState<Record<string, boolean>>({});
  const [videoRetry, setVideoRetry] = useState<Record<string, number>>({});
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [params] = useSearchParams();
  const focusId = params.get('reel');
  const [commentsFor, setCommentsFor] = useState<ReelRow | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fetchedFlags = useRef(new Set<string>());
  const activeIndex = Math.max(0, reels.findIndex((r) => r.id === activeId));

  const load = useCallback(async (reset: boolean) => {
    if (!reset && (busy.current || done.current)) return;
    if (reset) {
      generation.current += 1;
      cursor.current = null;
      done.current = false;
      fetchedFlags.current.clear();
      setLiked({});
      setSaved({});
      setFailedVideos({});
      setReels([]);
      setActiveId(null);
      setMissing(false);
    }
    const current = generation.current;
    busy.current = true;
    setLoading(true);
    setFailed(false);
    const columns = `id, user_id, caption, storage_path, view_count, created_at, location_label,
      profiles!reels_user_id_fkey ( id, username, avatar_url )`;
    // Keyset paging: new uploads cannot shift rows into or out of later pages.
    let query = supabase.from('reels').select(columns)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE);
    const after = cursor.current;
    if (after) query = query.or(`created_at.lt."${after.created_at}",and(created_at.eq."${after.created_at}",id.lt.${after.id})`);
    const [page, linked] = await Promise.all([
      query,
      reset && focusId && UUID.test(focusId) ? supabase.from('reels').select(columns).eq('id', focusId) : null,
    ]);
    if (current !== generation.current) return;
    busy.current = false;
    setLoading(false);
    if (page.error || linked?.error) {
      setFailed(true);
      return;
    }
    const rows = (page.data ?? []) as unknown as ReelRow[];
    const first = (linked?.data ?? []) as unknown as ReelRow[];
    if (reset && focusId && !first.length) setMissing(true);
    cursor.current = rows[rows.length - 1] ?? cursor.current;
    done.current = rows.length < PAGE;
    setReels((prev) => {
      const unique = new Map([...prev, ...first, ...rows].map((r) => [r.id, r]));
      return [...unique.values()];
    });
  }, [focusId]);

  useEffect(() => {
    void load(true);
  }, [load]);

  // Fetch the next page while two reels are still ahead.
  useEffect(() => {
    if (!reels.length) return;
    const index = reels.findIndex((r) => r.id === activeId);
    if (reels.length < 3 || index >= reels.length - 3) void load(false);
  }, [activeId, reels, load]);

  // Like/save state is fetched once per reel, so requests stay small as the feed grows,
  // and a later page never overwrites something the viewer has just tapped.
  useEffect(() => {
    if (!session) return;
    const ids = reels.map((r) => r.id).filter((id) => !fetchedFlags.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => fetchedFlags.current.add(id));
    const current = generation.current;
    (async () => {
      const [likes, saves] = await Promise.all([
        supabase.from('likes').select('target_id').eq('user_id', session.user.id).eq('target_type', 'reel').in('target_id', ids),
        supabase.from('saved_reels').select('reel_id').eq('user_id', session.user.id).in('reel_id', ids),
      ]);
      if (current !== generation.current) return;
      if (likes.error || saves.error) {
        ids.forEach((id) => fetchedFlags.current.delete(id));
        return;
      }
      const likedIds = new Set((likes.data ?? []).map((r: { target_id: string }) => r.target_id));
      const savedIds = new Set((saves.data ?? []).map((r: { reel_id: string }) => r.reel_id));
      setLiked((m) => ({ ...Object.fromEntries(ids.map((id) => [id, likedIds.has(id)])), ...m }));
      setSaved((m) => ({ ...Object.fromEntries(ids.map((id) => [id, savedIds.has(id)])), ...m }));
    })();
  }, [reels, session?.user?.id]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !reels.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveId((entry.target as HTMLElement).dataset.reelId ?? null);
          }
        });
      },
      { root: container, threshold: 0.6 }
    );
    container.querySelectorAll('div[data-reel-id]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [reels]);

  useEffect(() => {
    if (!activeId) return;
    const videos = containerRef.current?.querySelectorAll('video');
    videos?.forEach((v) => {
      if (v.dataset.reelId === activeId) startPlayback(v);
      else v.pause();
    });
    const viewedKey = `watan-viewed-${activeId}`;
    if (!sessionStorage.getItem(viewedKey)) {
      sessionStorage.setItem(viewedKey, '1');
      void supabase.rpc('increment_reel_views', { reel_id: activeId });
    }
  }, [activeId]);

  // Browsers may refuse to start with sound; fall back to muted playback.
  function startPlayback(video: HTMLVideoElement) {
    video.play().catch((e: unknown) => {
      if ((e as Error)?.name !== 'NotAllowedError' || video.muted) return;
      video.muted = true;
      setMuted(true);
      void video.play().catch(() => {});
    });
  }

  async function toggleLike(id: string) {
    if (!session || pending.current.has('l' + id)) return;
    pending.current.add('l' + id);
    const wasLiked = liked[id];
    setLiked((m) => ({ ...m, [id]: !wasLiked }));
    if (wasLiked) {
      const { error } = await supabase
        .from('likes')
        .delete()
        .eq('user_id', session.user.id)
        .eq('target_type', 'reel')
        .eq('target_id', id);
      if (error) setLiked((m) => ({ ...m, [id]: wasLiked }));
    } else {
      const { error } = await supabase.from('likes').insert({ target_type: 'reel', target_id: id });
      if (error) setLiked((m) => ({ ...m, [id]: wasLiked }));
    }
    pending.current.delete('l' + id);
  }

  async function editReel(reel: ReelRow) {
    const caption = window.prompt(t('edit'), reel.caption);
    if (caption === null) return;
    const { error } = await supabase.from('reels').update({ caption }).eq('id', reel.id).select('id').single();
    if (error) return window.alert(t('errGeneric'));
    setReels((prev) => prev.map((r) => (r.id === reel.id ? { ...r, caption } : r)));
  }

  async function deleteReel(reel: ReelRow) {
    if (!window.confirm(t('confirmDelete'))) return;
    const { error } = await supabase.from('reels').delete().eq('id', reel.id).select('id').single();
    if (error) return window.alert(t('errGeneric'));
    await removeUploads([reel.storage_path]);
    setReels((prev) => prev.filter((r) => r.id !== reel.id));
  }

  async function toggleSave(id: string) {
    if (!session || pending.current.has('s' + id)) return;
    pending.current.add('s' + id);
    const wasSaved = saved[id];
    setSaved((m) => ({ ...m, [id]: !wasSaved }));
    if (wasSaved) {
      const { error } = await supabase
        .from('saved_reels')
        .delete()
        .eq('user_id', session.user.id)
        .eq('reel_id', id);
      if (error) setSaved((m) => ({ ...m, [id]: wasSaved }));
    } else {
      const { error } = await supabase.from('saved_reels').insert({ reel_id: id });
      if (error) setSaved((m) => ({ ...m, [id]: wasSaved }));
    }
    pending.current.delete('s' + id);
  }

  if (loading && !reels.length) return <LoadingState label={t('loading')} />;
  if (!reels.length && failed) return <ErrorState message={t('errGeneric')} onRetry={() => load(true)} retryLabel={t('retry')} />;
  if (!reels.length) return <EmptyState message={missing ? t('unavailable') : t('reelsEmpty')} />;

  return (
    <div className="relative">
      <button
        onClick={() => setMuted((m) => !m)}
        className="fixed top-20 end-4 z-20 rounded-full bg-black/60 p-2 text-white"
        aria-label={muted ? 'unmute' : 'mute'}
      >
        {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
      </button>
      {missing && <p role="alert" className="text-center text-sm">{t('unavailable')}</p>}
      {commentsFor && (
        <div role="dialog" aria-label={t('comment')} className="fixed inset-x-0 bottom-0 z-30 max-h-[65vh] overflow-y-auto border-t bg-white p-3">
          <button onClick={() => setCommentsFor(null)} aria-label="close" className="ms-auto block px-2">✕</button>
          <Comments key={commentsFor.id} targetType="reel" targetId={commentsFor.id} ownerId={commentsFor.user_id} />
        </div>
      )}
      <div
        ref={containerRef}
        className="no-scrollbar h-[calc(100vh-8rem)] snap-y snap-mandatory overflow-y-scroll"
      >
        {reels.map((reel, index) => (
          <div
            key={reel.id}
            data-reel-id={reel.id}
            className="relative mb-2 flex h-full snap-start items-center justify-center"
          >
            {Math.abs(index - activeIndex) <= WINDOW && (
              <SignedVideo
                key={`${reel.id}-${videoRetry[reel.id] ?? 0}`}
                data-reel-id={reel.id}
                path={reel.storage_path}
                onError={() => setFailedVideos((prev) => ({ ...prev, [reel.id]: true }))}
                onUnavailable={() => setFailedVideos((prev) => ({ ...prev, [reel.id]: true }))}
                onLoadedData={() => setFailedVideos((prev) => ({ ...prev, [reel.id]: false }))}
                onWaiting={() => setBuffering(reel.id)}
                onPlaying={() => setBuffering(null)}
                onCanPlay={(e) => {
                  setBuffering(null);
                  setFailedVideos((prev) => ({ ...prev, [reel.id]: false }));
                  if (activeId === reel.id && e.currentTarget.paused) startPlayback(e.currentTarget);
                }}
                // The source arrives after signing, so the element must start itself when active.
                autoPlay={activeId === reel.id}
                loop
                muted={muted}
                playsInline
                preload={Math.abs(index - activeIndex) <= 1 ? 'auto' : 'metadata'}
                className="h-full max-h-full w-auto rounded-lg object-cover"
              />
            )}
            {buffering === reel.id && !failedVideos[reel.id] && (
              <p role="status" className="pointer-events-none absolute top-1/2 rounded bg-black/60 px-3 py-1 text-sm text-white">{t('loading')}</p>
            )}
            {failedVideos[reel.id] && (
              <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/80 p-4 text-center text-sm text-white">
                <p>{t('errGeneric')}</p>
                <button
                  type="button"
                  className="rounded-full bg-white px-4 py-2 font-medium text-neutral-900"
                  onClick={() => {
                    setFailedVideos((prev) => ({ ...prev, [reel.id]: false }));
                    setVideoRetry((prev) => ({ ...prev, [reel.id]: (prev[reel.id] ?? 0) + 1 }));
                  }}
                >
                  {t('retry')}
                </button>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/70 to-transparent p-3">
              <div className="pointer-events-auto min-w-0">
                <div className="flex items-center gap-2">
                  <Avatar url={reel.profiles.avatar_url} alt={reel.profiles.username} size={32} />
                  <Link
                    to={`/u/${reel.profiles.username}`}
                    className="text-sm font-semibold text-white hover:underline"
                  >
                    {reel.profiles.username}
                  </Link>
                </div>
                {reel.caption && <p className="mt-1 line-clamp-2 text-xs text-white">{reel.caption}</p>}
                {reel.location_label && <p className="text-[10px] text-white/70">{reel.location_label}</p>}
                <p className="text-[10px] text-white/70">
                  {reel.view_count} {t('views')}
                </p>
                {session && session.user.id !== reel.user_id && (
                  <button type="button" className="py-1 text-xs text-white underline" onClick={() => void report('reel', reel.id, t)}>{t('report')}</button>
                )}
                {session?.user.id === reel.user_id && (
                  <div className="flex gap-4 text-xs text-white underline">
                    <button type="button" className="py-1" onClick={() => editReel(reel)}>{t('edit')}</button>
                    <button type="button" className="py-1" onClick={() => deleteReel(reel)}>{t('delete')}</button>
                  </div>
                )}
              </div>
              <div className="pointer-events-auto flex flex-col gap-3">
                <button onClick={() => toggleLike(reel.id)} aria-label={t('like')}>
                  <Heart size={22} className={liked[reel.id] ? 'fill-red-500 text-red-500' : 'text-white'} />
                </button>
                <RepostButton kind="reel" id={reel.id} className="flex-col text-white" />
                <button onClick={() => setCommentsFor(reel)} aria-label={t('comment')}>
                  <MessageCircle size={22} className="text-white" />
                </button>
                <button
                  onClick={() => {
                    const url = `${window.location.origin}/reels?reel=${reel.id}`;
                    const done = navigator.share ? navigator.share({ url }) : navigator.clipboard.writeText(url);
                    void done.catch((e: unknown) => console.warn(e));
                  }}
                  aria-label={t('share')}
                >
                  <Share2 size={22} className="text-white" />
                </button>
                <button onClick={() => toggleSave(reel.id)} aria-label={t('savePost')}>
                  <Bookmark size={22} className={saved[reel.id] ? 'fill-white text-white' : 'text-white'} />
                </button>
              </div>
            </div>
          </div>
        ))}
        {failed && (
          <button onClick={() => load(false)} className="mx-auto block snap-end rounded-full bg-neutral-200 px-4 py-1.5 text-sm">
            {t('retry')}
          </button>
        )}
        {loading && <p role="status" className="snap-end py-2 text-center text-sm">{t('loading')}</p>}
      </div>
    </div>
  );
}
