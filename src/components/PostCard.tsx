import { report } from '@/lib/report';
import RepostButton from './RepostButton';
import { removeUploads } from '../lib/media';
import { SignedImage, SignedVideo } from './SignedMedia';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MessageCircle, Share2, Bookmark, MoreHorizontal } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatRelative } from '@/lib/date';
import Avatar from './Avatar';
import Comments from './Comments';
import type { FeedPost } from '@/pages/Home';

interface Props {
  post: FeedPost;
}

export default function PostCard({ post }: Props) {
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState<number | null>(null);
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editFailed, setEditFailed] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const isOwner = session?.user?.id === post.user_id;

  useEffect(() => {
    if (!session) return;
    (async () => {
      const { count } = await supabase
        .from('likes')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', session.user.id)
        .eq('target_type', 'post')
        .eq('target_id', post.id);
      setLiked((count ?? 0) > 0);

      const { count: total } = await supabase
        .from('likes')
        .select('*', { count: 'exact', head: true })
        .eq('target_type', 'post')
        .eq('target_id', post.id);
      setLikeCount(total ?? 0);

      const { count: c } = await supabase
        .from('comments')
        .select('*', { count: 'exact', head: true })
        .eq('target_type', 'post')
        .eq('target_id', post.id);
      setCommentCount(c ?? 0);

      const { count: s } = await supabase
        .from('saved_posts')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', session.user.id)
        .eq('post_id', post.id);
      setSaved((s ?? 0) > 0);
    })();
  }, [post.id, session?.user?.id]);

  async function toggleLike() {
    if (!session || busy) return;
    setBusy(true);
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikeCount((n) => (n === null ? n : n + (wasLiked ? -1 : 1)));

    if (wasLiked) {
      const { error: err } = await supabase
        .from('likes')
        .delete()
        .eq('user_id', session.user.id)
        .eq('target_type', 'post')
        .eq('target_id', post.id);
      if (err) {
        setLiked(wasLiked);
        setLikeCount((n) => (n === null ? n : n + 1));
      }
    } else {
      const { error: err } = await supabase
        .from('likes')
        .insert({ target_type: 'post', target_id: post.id });
      if (err) {
        setLiked(wasLiked);
        setLikeCount((n) => (n === null ? n : n - 1));
      }
    }
    setBusy(false);
  }

  async function toggleSave() {
    if (!session || busy) return;
    setBusy(true);
    const wasSaved = saved;
    setSaved(!wasSaved);
    if (wasSaved) {
      const { error: err } = await supabase
        .from('saved_posts')
        .delete()
        .eq('user_id', session.user.id)
        .eq('post_id', post.id);
      if (err) setSaved(wasSaved);
    } else {
      const { error: err } = await supabase
        .from('saved_posts')
        .insert({ post_id: post.id });
      if (err) setSaved(wasSaved);
    }
    setBusy(false);
  }

  async function deletePost() {
    if (!isOwner || busy || !window.confirm(t('confirmDelete'))) return;
    setBusy(true);
    const { error: err } = await supabase.from('posts').delete().eq('id', post.id);
    setMenuOpen(false);
    setEditFailed(!!err);
    if (!err) {
      // Rows first, files second: a failed delete must never leave a post without its media.
      await removeUploads(post.post_media.map((m) => m.storage_path));
      window.location.reload();
    }
    setBusy(false);
  }

  async function saveEdit() {
    if (!isOwner || busy) return;
    setBusy(true);
    const { error: err } = await supabase
      .from('posts')
      .update({ caption: editCaption })
      .eq('id', post.id)
      .select('id')
      .single();
    setBusy(false);
    setEditFailed(!!err);
    if (err) return;
    setEditing(false);
    setMenuOpen(false);
  }

  async function share() {
    const url = `${window.location.origin}/post/${post.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ url, text: post.caption.slice(0, 80) });
        return;
      } catch {
        /* user cancelled */
      }
    }
    await navigator.clipboard.writeText(url);
  }

  return (
    <article className="rounded-xl border border-neutral-200 bg-white">
      {editFailed && <p role="alert" className="p-3 text-sm text-red-600">{t('errGeneric')}</p>}
      <div className="flex items-center gap-3 p-3">
        <Link to={`/u/${post.profiles.username}`}>
          <Avatar url={post.profiles.avatar_url} alt={post.profiles.username} size={40} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/u/${post.profiles.username}`} className="block truncate text-sm font-semibold hover:underline">
            {post.profiles.username}
          </Link>
          <p className="text-xs text-neutral-500">{formatRelative(post.created_at, lang)}</p>
        </div>
        {post.location_label && (
          <span className="truncate text-xs text-neutral-500">{post.location_label}</span>
        )}
        {session && (
          <div className="relative">
            <button onClick={() => setMenuOpen((o) => !o)} aria-label="more" className="p-1">
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="absolute end-0 z-10 mt-1 w-28 rounded-lg border border-neutral-200 bg-white py-1 text-sm shadow">
                {isOwner ? (
                  <>
                <button
                  onClick={() => {
                    setEditing(true);
                    setMenuOpen(false);
                  }}
                  className="block w-full px-4 py-2 text-start hover:bg-neutral-50"
                >
                  {t('edit')}
                </button>
                <button
                  onClick={deletePost}
                  className="block w-full px-4 py-2 text-start text-red-600 hover:bg-neutral-50"
                >
                  {t('delete')}
                </button>
                  </>
                ) : (
                  <button onClick={() => { setMenuOpen(false); void report('post', post.id, t); }} className="block w-full px-4 py-2 text-start text-red-600">
                    {t('report')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {editing ? (
        <div className="flex gap-2 px-3 pb-2">
          <input
            type="text"
            value={editCaption}
            onChange={(e) => setEditCaption(e.target.value)}
            className="flex-1 rounded border border-neutral-300 px-2 py-1 text-sm"
          />
          <button onClick={saveEdit} disabled={busy} className="text-sm font-semibold text-blue-600">
            {t('save')}
          </button>
          <button onClick={() => setEditing(false)} className="text-sm text-neutral-500">
            {t('cancel')}
          </button>
        </div>
      ) : (
        post.caption && <p className="whitespace-pre-wrap px-3 pb-2 text-sm">{post.caption}</p>
      )}

      {post.post_media.length > 0 && (
        <div className={`grid gap-0.5 ${post.post_media.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {post.post_media
            .slice()
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((m) =>
              m.media_type === 'image' ? (
                <SignedImage
                  key={m.id}
                  path={m.storage_path}
                  alt=""
                  loading="lazy"
                  className="max-h-[420px] w-full object-cover"
                />
              ) : (
                <SignedVideo key={m.id} path={m.storage_path} controls preload="metadata" className="max-h-[420px] w-full" />
              )
            )}
        </div>
      )}

      <div className="flex items-center gap-5 p-3">
        <button onClick={toggleLike} aria-label={t('like')} className="flex items-center gap-1">
          <Heart size={20} className={liked ? 'fill-red-500 text-red-500' : ''} />
          {likeCount !== null && <span className="text-sm">{likeCount}</span>}
        </button>
        <button onClick={() => setShowComments((s) => !s)} aria-label={t('comment')} className="flex items-center gap-1">
          <MessageCircle size={20} />
          {commentCount !== null && <span className="text-sm">{commentCount}</span>}
        </button>
        <RepostButton kind="post" id={post.id} />
        <button onClick={() => void share()} aria-label={t('share')} className="flex items-center gap-1">
          <Share2 size={20} />
        </button>
        <button onClick={toggleSave} aria-label={t('savePost')} className="ms-auto flex items-center gap-1">
          <Bookmark size={20} className={saved ? 'fill-neutral-900' : ''} />
        </button>
      </div>

      {showComments && (
        <Comments targetType="post" targetId={post.id} ownerId={post.user_id} onCountChange={(d) => setCommentCount((n) => (n === null ? n : n + d))} />
      )}
    </article>
  );
}
