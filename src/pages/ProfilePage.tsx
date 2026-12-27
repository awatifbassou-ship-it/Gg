import { report } from '@/lib/report';
import ContentList from '../components/ContentList';
import { fetchProfile } from '../lib/profile';
import { SignedImage } from '../components/SignedMedia';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Settings, MoreHorizontal } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import Avatar from '@/components/Avatar';
import Spinner from '@/components/Spinner';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import PostCard from '@/components/PostCard';
import type { FeedPost } from './Home';
import type { Profile } from '@/lib/types';

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { t } = useI18n();
  const { session, profile: myProfile } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [postCount, setPostCount] = useState(0);
  const [followers, setFollowers] = useState<number | null>(null);
  const [following, setFollowing] = useState<number | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [requested, setRequested] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  const load = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setError(null);
    const { data: p, error: pErr } = await fetchProfile('username', username ?? '');

    if (pErr || !p) {
      setError(t('notFound'));
      setLoading(false);
      return;
    }
    setProfile(p as Profile);

    const [{ data: counts }, { count: pc }] = await Promise.all([
      supabase.rpc('follow_counts', { target: p.id }),
      supabase
        .from('posts')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', p.id),
    ]);
    const totals = (counts as { followers: number; following: number }[] | null)?.[0];
    setPostCount(pc ?? 0);
    setFollowers(totals?.followers ?? 0);
    setFollowing(totals?.following ?? 0);

    if (session && session.user.id !== p.id) {
      const { count } = await supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('follower_id', session.user.id)
        .eq('following_id', p.id);
      setIsFollowing((count ?? 0) > 0);

      const { count: rc } = await supabase
        .from('follow_requests')
        .select('*', { count: 'exact', head: true })
        .eq('requester_id', session.user.id)
        .eq('target_id', p.id);
      setRequested((rc ?? 0) > 0);

      const { count: bc } = await supabase
        .from('blocked_users')
        .select('*', { count: 'exact', head: true })
        .eq('blocker_id', session.user.id)
        .eq('blocked_id', p.id);
      setIsBlocked((bc ?? 0) > 0);
    }

    if (session) {
      const { data: postRows, error: postErr } = await supabase
        .from('posts')
        .select(
          `id, user_id, caption, location_label, created_at,
           profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
           post_media ( id, media_type, storage_path, sort_order )`
        )
        .eq('user_id', p.id)
        .order('created_at', { ascending: false })
        .limit(24);
      if (!postErr) setPosts((postRows ?? []) as unknown as FeedPost[]);
      else setError(t('errGeneric'));
    }
    setLoading(false);
  }, [username, session?.user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function loadMorePosts() {
    const last = posts[posts.length - 1];
    if (!profile || !last || actionBusy) return;
    setActionBusy(true);
    const { data, error: err } = await supabase.from('posts')
      .select(
          `id, user_id, caption, location_label, created_at,
           profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
           post_media ( id, media_type, storage_path, sort_order )`
      )
      .eq('user_id', profile.id).lt('created_at', last.created_at)
      .order('created_at', { ascending: false }).limit(24);
    if (!err) setPosts((prev) => [...prev, ...((data ?? []) as unknown as FeedPost[])]);
    else window.alert(t('errGeneric'));
    setActionBusy(false);
  }

  async function toggleFollow() {
    if (!session || !profile || actionBusy) return;
    setActionBusy(true);
    if (requested) {
      const { error: err } = await supabase.from('follow_requests').delete()
        .eq('requester_id', session.user.id).eq('target_id', profile.id);
      if (!err) setRequested(false);
      setActionBusy(false);
      return;
    }
    const wasFollowing = isFollowing;
    setIsFollowing(!wasFollowing);
    setFollowers((n) => (n === null ? n : n + (wasFollowing ? -1 : 1)));
    if (wasFollowing) {
      const { error: err } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', session.user.id)
        .eq('following_id', profile.id);
      if (err) {
        setIsFollowing(wasFollowing);
        setFollowers((n) => (n === null ? n : n + 1));
      } else await load(); // private content must disappear at once
    } else {
      const { data: status, error: err } = await supabase.rpc('follow_user', { target: profile.id });
      if (err || status === 'requested') {
        setIsFollowing(false);
        setFollowers((n) => (n === null ? n : n - 1));
        setRequested(!err);
      }
    }
    setActionBusy(false);
  }

  async function toggleBlock() {
    if (!session || !profile || actionBusy) return;
    setActionBusy(true);
    if (isBlocked) {
      const { error: err } = await supabase
        .from('blocked_users')
        .delete()
        .eq('blocker_id', session.user.id)
        .eq('blocked_id', profile.id);
      if (!err) { setIsBlocked(false); await load(); }
      else window.alert(t('errGeneric'));
    } else {
      const { error: err } = await supabase
        .from('blocked_users')
        .insert({ blocked_id: profile.id });
      if (!err) {
        setIsBlocked(true);
        setMenuOpen(false);
        await load();
      } else window.alert(t('errGeneric'));
    }
    setActionBusy(false);
  }

  async function reportUser() {
    if (!session || !profile) return;
    setMenuOpen(false);
    await report('user', profile.id, t);
  }

  async function startConversation() {
    if (!profile) return;
    const { data, error: err } = await supabase.rpc('get_or_create_conversation', {
      other_user: profile.id,
    });
    if (err || !data) return window.alert(t('cannotMessage'));
    navigate(`/messages/${data}`);
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  if (loading) return <LoadingState label={t('loading')} />;
  if (!profile)
    return <ErrorState message={error ?? t('notFound')} onRetry={load} retryLabel={t('retry')} />;

  const isMe = myProfile?.id === profile.id;

  return (
    <div className="space-y-4">
      <div className="h-32 overflow-hidden rounded-xl bg-neutral-200">
        {profile.cover_url && <SignedImage path={profile.cover_url} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="flex items-start gap-4">
        <Avatar url={profile.avatar_url} alt={profile.username} size={72} className="-mt-8 border-4 border-white" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold">{profile.username}</h1>
          {profile.full_name && <p className="truncate text-sm text-neutral-600">{profile.full_name}</p>}
        </div>
        {isMe ? (
          <div className="flex items-center gap-2">
            <Link
              to="/settings/profile"
              className="rounded border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
            >
              {t('editProfile')}
            </Link>
            <button onClick={signOut} className="rounded border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50">
              {t('signOut')}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={toggleFollow}
              disabled={actionBusy || isBlocked}
              className={`rounded px-3 py-1.5 text-sm ${
                isFollowing
                  ? 'border border-neutral-300 hover:bg-neutral-50'
                  : 'bg-neutral-900 text-white hover:bg-neutral-800'
              } disabled:opacity-50`}
            >
              {requested ? t('requested') : isFollowing ? t('unfollow') : t('follow')}
            </button>
            <button
              onClick={startConversation}
              disabled={isBlocked}
              className="rounded border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50 disabled:opacity-50"
            >
              {t('messages')}
            </button>
            <div className="relative">
              <button onClick={() => setMenuOpen((o) => !o)} aria-label="more" className="p-1.5">
                <MoreHorizontal size={20} />
              </button>
              {menuOpen && (
                <div className="absolute end-0 z-10 mt-1 w-40 rounded-lg border border-neutral-200 bg-white py-1 text-sm shadow">
                  <button onClick={toggleBlock} className="block w-full px-4 py-2 text-start hover:bg-neutral-50">
                    {isBlocked ? t('unblock') : t('block')}
                  </button>
                  <button onClick={reportUser} className="block w-full px-4 py-2 text-start text-red-600 hover:bg-neutral-50">
                    {t('report')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {profile.bio && <p className="whitespace-pre-wrap text-sm">{profile.bio}</p>}
      {profile.location && <p className="text-sm text-neutral-500">{profile.location}</p>}
      {profile.website && (
        <a href={profile.website} target="_blank" rel="noreferrer" className="text-sm text-blue-600 hover:underline">
          {profile.website}
        </a>
      )}

      <div className="flex gap-6 text-sm">
        <span>
          <strong>{postCount}</strong> {t('posts')}
        </span>
        <Link to={`/u/${profile.username}/followers`}>
          <strong>{followers ?? '–'}</strong> {t('followers')}
        </Link>
        <Link to={`/u/${profile.username}/following`}>
          <strong>{following ?? '–'}</strong> {t('following')}
        </Link>
      </div>

      {isMe && (
        <div className="flex gap-2">
          <Link to="/passport" className="rounded border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50">
            {t('myPassport')}
          </Link>
          <Link to="/saved" className="rounded border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50">
            {t('saved')}
          </Link>
        </div>
      )}

      {isBlocked && <p className="rounded bg-neutral-100 p-3 text-sm text-neutral-600">{t('blocked')}</p>}

      <div className="space-y-4 pt-2">
        <ContentList key={`reels-${profile.id}`} source={{ type: 'userReels', userId: profile.id }} />
        <ContentList key={`reposts-${profile.id}`} source={{ type: 'userReposts', userId: profile.id }} />
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
        {posts.length < postCount && (
          <button type="button" onClick={loadMorePosts} disabled={actionBusy} className="mx-auto block py-2 text-sm text-blue-600">{t('loadMore')}</button>
        )}
        {!posts.length && !loading && <EmptyState message={t('noResults')} />}
      </div>
    </div>
  );
}
