import { channelName } from '@/lib/channelName';
import FollowRequests from '../components/FollowRequests';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatRelative } from '@/lib/date';
import Avatar from '@/components/Avatar';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import type { Notification } from '@/lib/types';
import { announceUnreadChange } from '@/lib/useUnread';

const KIND_KEY: Record<
  Notification['kind'],
  'newFollow' | 'likedYourPost' | 'commentedOnYourPost' | 'repliedToComment' | 'repostedYourPost' | 'sentYouMessage' | 'requestedFollow' | 'acceptedFollow'
> = {
  follow: 'newFollow',
  like: 'likedYourPost',
  comment: 'commentedOnYourPost',
  reply: 'repliedToComment',
  repost: 'repostedYourPost',
  message: 'sentYouMessage',
  follow_request: 'requestedFollow',
  follow_accept: 'acceptedFollow',
};

const REEL_KEY = { like: 'likedYourReel', comment: 'commentedOnYourReel', repost: 'repostedYourReel' } as const;

export default function Activity() {
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hasMore, setHasMore] = useState(false);
  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('notifications')
      .select(
        `id, recipient_id, actor_id, kind, target_type, target_id, is_read, created_at,
         actor:profiles!notifications_actor_id_fkey ( id, username, avatar_url )`
      )
      .eq('recipient_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (err) setError(t('errGeneric'));
    else {
      setItems((data ?? []) as unknown as Notification[]);
      setHasMore(data?.length === 50);
    }
    setLoading(false);
  }, [session?.user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!session) return;
    const channel = supabase
      .channel(channelName(`notif-${session.user.id}`))
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${session.user.id}`,
        },
        (payload) => {
          const row = payload.new as Notification;
          setItems((prev) =>
            prev.some((n) => n.id === row.id) ? prev : [{ ...row, actor: undefined }, ...prev]
          );
          supabase
            .from('profiles')
            .select('id, username, avatar_url')
            .eq('id', row.actor_id)
            .maybeSingle()
            .then(({ data: actor }) => {
              if (actor) {
                setItems((prev) =>
                  prev.map((n) => (n.id === row.id ? { ...n, actor: actor as Notification['actor'] } : n))
                );
              }
            });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${session.user.id}` },
        (payload) => {
          const row = payload.new as Notification;
          setItems((prev) => prev.map((n) => (n.id === row.id ? { ...n, is_read: row.is_read } : n)));
        }
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications' }, (payload) => {
        setItems((prev) => prev.filter((n) => n.id !== (payload.old as { id?: string }).id));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  async function loadMore() {
    const last = items[items.length - 1];
    if (!session || !last) return;
    const { data, error: err } = await supabase.from('notifications')
      .select(
        `id, recipient_id, actor_id, kind, target_type, target_id, is_read, created_at,
         actor:profiles!notifications_actor_id_fkey ( id, username, avatar_url )`
      )
      .eq('recipient_id', session.user.id).lt('created_at', last.created_at)
      .order('created_at', { ascending: false }).limit(50);
    if (err) return;
    setItems((prev) => [...prev, ...((data ?? []) as unknown as Notification[])]);
    setHasMore(data?.length === 50);
  }

  async function markRead(id: string) {
    const { error: err } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    if (err) return;
    announceUnreadChange();
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  async function markAllRead() {
    if (!session) return;
    const { error: err } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', session.user.id)
      .eq('is_read', false);
    if (err) {
      setError(t('errGeneric'));
      return;
    }
    announceUnreadChange();
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }

  function href(n: Notification): string {
    if (!n.actor) return '/activity';
    switch (n.kind) {
      case 'follow':
      case 'follow_accept':
        return `/u/${n.actor.username}`;
      case 'follow_request':
        return '/activity';
      case 'message':
        return `/messages/${n.target_id}`;
      case 'like':
      case 'comment':
      case 'reply':
      case 'repost':
        return n.target_type === 'reel' ? `/reels?reel=${n.target_id}` : `/post/${n.target_id}`;
      default:
        return '/activity';
    }
  }

  const unread = items.some((n) => !n.is_read);

  // Follow requests have their own query and stay on screen whatever the list is doing.
  return (
    <div className="space-y-2">
      <FollowRequests />
      {loading ? (
        <LoadingState label={t('loading')} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} retryLabel={t('retry')} />
      ) : !items.length ? (
        <EmptyState message={t('noNotifications')} />
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">{t('activity')}</h1>
            {unread && (
              <button onClick={markAllRead} className="text-sm text-blue-600 hover:underline">
                {t('markAllRead')}
              </button>
            )}
          </div>
          <ul className="divide-y divide-neutral-100">
            {items.map((n) => (
              <li key={n.id} className={n.is_read ? '' : 'bg-blue-50/60'}>
                <Link to={href(n)} onClick={() => markRead(n.id)} className="flex items-center gap-3 px-2 py-3">
                  {n.actor && <Avatar url={n.actor.avatar_url} alt={n.actor.username} size={40} />}
                  <div className="min-w-0 flex-1 text-sm">
                    <span className="font-semibold">{n.actor?.username ?? ''}</span>{' '}
                    <span className="text-neutral-600">{t(n.target_type === 'reel' && n.kind in REEL_KEY ? REEL_KEY[n.kind as keyof typeof REEL_KEY] : KIND_KEY[n.kind])}</span>
                    <p className="text-xs text-neutral-400">{formatRelative(n.created_at, lang)}</p>
                  </div>
                  {!n.is_read && <span className="h-2 w-2 rounded-full bg-blue-500" />}
                </Link>
              </li>
            ))}
          </ul>
          {hasMore && (
            <button type="button" onClick={loadMore} className="mx-auto block py-2 text-sm text-blue-600">{t('loadMore')}</button>
          )}
        </>
      )}
    </div>
  );
}
