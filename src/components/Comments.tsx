import { report } from '@/lib/report';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatRelative } from '@/lib/date';
import Avatar from './Avatar';
import Spinner from './Spinner';

interface CommentRow {
  id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  profiles: { id: string; username: string; avatar_url: string | null };
}

interface Props {
  targetType: 'post' | 'reel';
  targetId: string;
  ownerId: string;
  onCountChange?: (delta: number) => void;
}

export default function Comments({ targetType, targetId, onCountChange }: Props) {
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const [limit, setLimit] = useState(50);

  const load = useCallback(async () => {
    const { data, error: loadErr } = await supabase
      .from('comments')
      .select(
        `id, user_id, parent_id, body, created_at,
         profiles!comments_user_id_fkey ( id, username, avatar_url )`
      )
      .eq('target_type', targetType)
      .eq('target_id', targetId)
      .order('created_at', { ascending: false })
      .limit(limit);
    setFailed(!!loadErr);
    setComments(((data ?? []) as unknown as CommentRow[]).reverse());
    setLoading(false);
  }, [targetType, targetId, limit]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    if (!session || busy) return;
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('comments')
      .insert({
        target_type: targetType,
        target_id: targetId,
        // Threads are one level deep: a reply to a reply joins the same thread.
        parent_id: replyTo ? replyTo.parent_id ?? replyTo.id : null,
        body,
      })
      .select(
        `id, user_id, parent_id, body, created_at,
         profiles!comments_user_id_fkey ( id, username, avatar_url )`
      )
      .single();
    if (!error && data) {
      setComments((prev) => [...prev, data as unknown as CommentRow]);
      onCountChange?.(1);
      setText('');
      setReplyTo(null);
    }
    setFailed(!!error);
    setBusy(false);
  }

  async function remove(id: string) {
    if (!window.confirm(t('confirmDelete'))) return;
    const { error } = await supabase.from('comments').delete().eq('id', id);
    if (error) setFailed(true);
    else {
      const gone = new Set([id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const c of comments) {
          if (c.parent_id && gone.has(c.parent_id) && !gone.has(c.id)) { gone.add(c.id); grew = true; }
        }
      }
      setComments((prev) => prev.filter((c) => !gone.has(c.id)));
      onCountChange?.(-gone.size);
    }
  }

  async function edit(id: string, body: string) {
    const { error } = await supabase.from('comments').update({ body }).eq('id', id).select('id').single();
    setFailed(!!error);
    if (!error) setComments((prev) => prev.map((c) => (c.id === id ? { ...c, body } : c)));
    return !error;
  }

  // A reply whose parent is on an older page is still shown.
  const roots = comments.filter((c) => !c.parent_id || !comments.some((p) => p.id === c.parent_id));

  return (
    <div className="border-t border-neutral-100 px-3 py-2">
      {failed && <p role="alert" className="text-sm text-red-600">{t('errGeneric')}</p>}
      {comments.length >= limit && (
        <button type="button" onClick={() => setLimit((n) => n + 50)} className="py-1 text-xs text-blue-600">{t('loadMore')}</button>
      )}
      {loading ? (
        <Spinner className="my-3" />
      ) : roots.length ? (
        <ul className="space-y-2 py-1">
          {roots.map((c) => (
            <li key={c.id}>
              <CommentItem c={c} lang={lang} me={session?.user?.id} onEdit={edit} onDelete={remove} onReply={setReplyTo} />
              {comments
                .filter((r) => r.parent_id === c.id)
                .map((r) => (
                  <div key={r.id} className="ms-8">
                    <CommentItem c={r} lang={lang} me={session?.user?.id} onEdit={edit} onDelete={remove} onReply={setReplyTo} />
                  </div>
                ))}
            </li>
          ))}
        </ul>
      ) : null}

      {replyTo && (
        <p className="text-xs text-neutral-500">
          {t('comment')} @{replyTo.profiles.username}{' '}
          <button onClick={() => setReplyTo(null)} className="text-neutral-400 hover:underline">
            {t('cancel')}
          </button>
        </p>
      )}

      <div className="flex items-center gap-2 py-1">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder={t('comment')}
          className="flex-1 rounded-full border border-neutral-300 px-3 py-1.5 text-sm"
        />
        <button
          onClick={submit}
          disabled={busy || !text.trim()}
          className="text-sm font-semibold text-blue-600 disabled:opacity-40"
        >
          {t('send')}
        </button>
      </div>
    </div>
  );
}

function CommentItem({
  c,
  lang,
  me,
  onEdit,
  onDelete,
  onReply,
}: {
  onEdit: (id: string, body: string) => Promise<boolean>;
  c: CommentRow;
  lang: 'en' | 'ar' | 'fr';
  me?: string;
  onDelete: (id: string) => void;
  onReply: (c: CommentRow) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { t } = useI18n();
  return (
    <div className="flex items-start gap-2 py-1">
      <Avatar url={c.profiles.avatar_url} alt={c.profiles.username} size={24} />
      <div className="min-w-0 flex-1">
        <p className="text-xs">
          <Link to={`/u/${c.profiles.username}`} className="font-semibold hover:underline">
            {c.profiles.username}
          </Link>{' '}
          {draft === null ? <span className="text-neutral-700">{c.body}</span> : (
            <>
              <input value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} className="rounded border px-1" />{' '}
              <button disabled={!draft.trim()} onClick={async () => { if (await onEdit(c.id, draft.trim())) setDraft(null); }}>{t('accept')}</button>{' '}
              <button onClick={() => setDraft(null)}>{t('cancel')}</button>
            </>
          )}
        </p>
        <p className="text-[10px] text-neutral-400">
          {formatRelative(c.created_at, lang)}
          {me === c.user_id && (
            <>
              {' · '}
              <button onClick={() => setDraft(c.body)} className="hover:underline">{t('edit')}</button>{' · '}
              <button onClick={() => onDelete(c.id)} className="hover:underline">
                <Trash2 size={10} className="inline" />
              </button>
            </>
          )}
          {' · '}
          <button onClick={() => onReply(c)} className="hover:underline">{t('reply')}</button>
          {me !== c.user_id && (
            <>
              {' · '}
              <button onClick={() => void report('comment', c.id, t)} className="hover:underline">{t('report')}</button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
