import { PUBLIC_PROFILE } from '../lib/profile';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import Avatar from '@/components/Avatar';
import { EmptyState, LoadingState } from '@/components/states';
import type { Profile } from '@/lib/types';

export default function FollowersPage({ tab }: { tab: 'followers' | 'following' }) {
  const { username } = useParams<{ username: string }>();
  const { t } = useI18n();
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [limit, setLimit] = useState(50);

  useEffect(() => {
    (async () => {
      if (!username) return;
      const { data: target } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', username)
        .maybeSingle();
      if (!target) {
        setUsers([]);
        setLoading(false);
        return;
      }

      const column = tab === 'followers' ? 'following_id' : 'follower_id';
      const other = tab === 'followers' ? 'follower_id' : 'following_id';

      const { data } = await supabase
        .from('follows')
        .select(`profiles!follows_${other}_fkey ( ${PUBLIC_PROFILE} )`)
        .eq(column, target.id)
        .order(other)
        .limit(limit);

      const rows = ((data ?? []) as unknown as { profiles: Profile }[])
        .map((r) => r.profiles)
        .filter(Boolean);
      setUsers(rows);
      setLoading(false);
    })();
  }, [username, tab, limit]);

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">{tab === 'followers' ? t('followers') : t('following')}</h1>
      {loading ? (
        <LoadingState />
      ) : users.length ? (
        <ul className="divide-y divide-neutral-100">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 py-2">
              <Avatar url={u.avatar_url} alt={u.username} size={40} />
              <Link to={`/u/${u.username}`} className="text-sm font-semibold hover:underline">
                {u.username}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState message={t('noResults')} />
      )}
      {users.length >= limit && (
        <button type="button" onClick={() => setLimit((n) => n + 50)} className="mx-auto block py-2 text-sm text-blue-600">{t('loadMore')}</button>
      )}
    </div>
  );
}
