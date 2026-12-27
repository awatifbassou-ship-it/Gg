import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** Whether the other participant is typing, and a throttled function to announce that we are. */
export function useTyping(conversationId: string | undefined, me: string | undefined) {
  const [typing, setTyping] = useState(false);
  const channel = useRef<RealtimeChannel | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!conversationId || !me) return;
    let timer: number | undefined;
    const ch = supabase
      .channel(`typing:${conversationId}`, { config: { private: true } })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload.user === me) return;
        setTyping(true);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setTyping(false), 3000);
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') setTyping(false);
      });
    channel.current = ch;
    return () => {
      window.clearTimeout(timer);
      setTyping(false);
      channel.current = null;
      void supabase.removeChannel(ch);
    };
  }, [conversationId, me]);

  const announce = useCallback(() => {
    if (!channel.current || Date.now() - lastSent.current < 2000) return;
    lastSent.current = Date.now();
    void channel.current.send({ type: 'broadcast', event: 'typing', payload: { user: me } }).catch((error: unknown) => {
      console.error('Typing indicator could not be sent:', error);
    });
  }, [me]);

  return { typing, announce };
}
