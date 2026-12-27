import { channelName } from '@/lib/channelName';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatRelative } from '@/lib/date';
import Avatar from '@/components/Avatar';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import type { ConversationSummary } from '@/lib/types';

export default function Messages() {
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    const request = ++latest.current;
    const { data, error: err } = await supabase.rpc('inbox');
    if (request !== latest.current) return; // a newer refresh is on its way
    if (err) setError(t('errGeneric'));
    else {
      setError(null);
      const rows = data as { id: string; other_id: string; username: string; avatar_url: string | null; full_name: string | null; body: string | null; last_at: string | null; sender_id: string | null; unread: number }[];
      setConversations(rows.map((r) => ({
        id: r.id,
        other: { id: r.other_id, username: r.username, avatar_url: r.avatar_url, full_name: r.full_name },
        last_message: r.last_at && r.sender_id ? { body: r.body, created_at: r.last_at, sender_id: r.sender_id } : null,
        unread: Number(r.unread),
      })));
    }
    setLoading(false);
  }, [session?.user?.id]);

  useEffect(() => {
    const channel = supabase.channel(channelName('inbox'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => { void load(); })
      .subscribe((status) => { if (status === 'SUBSCRIBED') void load(); });
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label={t('loading')} />;
  if (error) return <ErrorState message={error} onRetry={load} retryLabel={t('retry')} />;
  if (!conversations.length) return <EmptyState message={t('noConversations')} />;

  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">{t('messages')}</h1>
      <ul className="divide-y divide-neutral-100">
        {conversations.map((c) => (
          <li key={c.id}>
            <Link to={`/messages/${c.id}`} className="flex items-center gap-3 py-3">
              <Avatar url={c.other.avatar_url} alt={c.other.username} size={48} />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm ${c.unread ? 'font-bold' : 'font-semibold'}`}>
                  {c.other.username}
                </p>
                <p className={`truncate text-xs ${c.unread ? 'text-neutral-900' : 'text-neutral-500'}`}>
                  {c.last_message ? c.last_message.body ?? '📎' : ''}
                </p>
              </div>
              {c.last_message && (
                <span className="text-[10px] text-neutral-400">
                  {formatRelative(c.last_message.created_at, lang)}
                </span>
              )}
              {c.unread > 0 && <span className="rounded-full bg-blue-600 px-1.5 text-xs text-white">{c.unread}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
