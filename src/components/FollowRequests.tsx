import { channelName } from '../lib/channelName';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { announceUnreadChange } from '../lib/useUnread';

type Request = { requester_id: string; profiles: { username: string } };

export default function FollowRequests() {
  const { session } = useAuth();
  const { t } = useI18n();
  const me = session?.user.id;
  const [items, setItems] = useState<Request[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!me) return;
    const { data, error } = await supabase
      .from('follow_requests')
      .select('requester_id, profiles!follow_requests_requester_id_fkey ( username )')
      .eq('target_id', me);
    setFailed(!!error);
    setItems((data ?? []) as unknown as Request[]);
  }, [me]);

  useEffect(() => {
    void load();
    if (!me) return;
    const channel = supabase.channel(channelName('follow-requests'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, () => { void load(); })
      // A cancelled request removes its notification; delete events cannot be filtered.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'notifications' }, () => { void load(); })
      .subscribe((status) => { if (status === 'SUBSCRIBED') void load(); });
    return () => { void supabase.removeChannel(channel); };
  }, [load, me]);

  async function respond(requester: string, accept: boolean) {
    const { error } = await supabase.rpc('respond_follow_request', { requester, accept });
    if (error) setFailed(true);
    else {
      await load();
      announceUnreadChange();
    }
  }

  return (
    <>
      {failed && <p role="alert">{t('errGeneric')}</p>}
      {items.map((r) => (
        <div key={r.requester_id} className="flex items-center gap-3 py-2 text-sm">
          <Link to={`/u/${r.profiles.username}`} className="flex-1 font-semibold">{r.profiles.username}</Link>
          <button onClick={() => respond(r.requester_id, true)} className="font-semibold text-blue-600">{t('accept')}</button>
          <button onClick={() => respond(r.requester_id, false)} className="text-neutral-500">{t('decline')}</button>
        </div>
      ))}
    </>
  );
}
