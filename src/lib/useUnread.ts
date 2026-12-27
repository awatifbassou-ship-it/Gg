import { channelName } from './channelName';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

const CHANGED = 'unread-changed';
/** Lets a screen update the badge at once, without waiting for Realtime. */
export const announceUnreadChange = () => window.dispatchEvent(new Event(CHANGED));

/** Live unread notification count. Also marks incoming messages as delivered while the app is open. */
export function useUnread(): number {
  const { session } = useAuth();
  const me = session?.user.id;
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!me) return;
    const { count: n, error } = await supabase.from('notifications')
      .select('*', { count: 'exact', head: true }).eq('recipient_id', me).eq('is_read', false);
    if (!error) setCount(n ?? 0);
  }, [me]);

  useEffect(() => {
    if (!me) return;
    const deliver = () => void supabase.rpc('mark_delivered').then(({ error }) => { if (error) console.error(error.message); });
    deliver();
    void refresh();
    // Events missed while offline or in the background are picked up here.
    const resync = () => { if (document.visibilityState === 'visible') { deliver(); void refresh(); } };
    const changed = () => void refresh();
    document.addEventListener('visibilitychange', resync);
    window.addEventListener(CHANGED, changed);
    const channel = supabase.channel(channelName('unread'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` },
        () => { deliver(); void refresh(); })
      // Delete events cannot be filtered by recipient; refresh() is scoped to this user.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications' }, () => void refresh())
      .subscribe((status) => { if (status === 'SUBSCRIBED') resync(); });
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener(CHANGED, changed);
      void supabase.removeChannel(channel);
    };
  }, [me, refresh]);

  return count;
}
