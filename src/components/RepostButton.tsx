import { useCallback, useEffect, useState } from 'react';
import { Repeat2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';

export default function RepostButton({ kind, id, className = '' }: { kind: 'post' | 'reel'; id: string; className?: string }) {
  const { session } = useAuth();
  const { t } = useI18n();
  const me = session?.user.id;
  const table = kind === 'post' ? 'reposts' : 'reel_reposts';
  const column = kind === 'post' ? 'post_id' : 'reel_id';
  const [mine, setMine] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!me) return;
    const [all, own] = await Promise.all([
      supabase.from(table).select('*', { count: 'exact', head: true }).eq(column, id),
      supabase.from(table).select('*', { count: 'exact', head: true }).eq(column, id).eq('user_id', me),
    ]);
    setFailed(!!(all.error || own.error));
    setCount(all.count);
    setMine(!!own.count);
    setBusy(false);
  }, [me, table, column, id]);

  useEffect(() => { void load(); }, [load]);

  async function toggle() {
    if (!me || busy) return;
    setBusy(true);
    const { error } = mine
      ? await supabase.from(table).delete().eq(column, id).eq('user_id', me)
      : await supabase.from(table).insert({ [column]: id });
    await load();
    // 23505: already reposted elsewhere (another tab), which load() has just reflected.
    if (error && error.code !== '23505') setFailed(true);
  }

  return (
    <button onClick={toggle} disabled={busy} aria-pressed={mine} aria-label={t('repost')} title={failed ? t('errGeneric') : undefined} className={`flex items-center gap-1 ${className}`}>
      <Repeat2 size={20} className={failed ? 'text-red-600' : mine ? 'text-green-600' : ''} />
      {!!count && <span className="text-sm">{count}</span>}
    </button>
  );
}
