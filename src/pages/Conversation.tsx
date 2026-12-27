import { channelName } from '@/lib/channelName';
import { useTyping } from '../lib/useTyping';
import { PUBLIC_PROFILE } from '../lib/profile';
import { removeUploads } from '../lib/media';
import ChatAttachment from '../components/ChatAttachment';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SendHorizonal } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { formatDateTime } from '@/lib/date';
import { uploadChatAttachment } from '@/lib/media';
import Avatar from '@/components/Avatar';
import { ErrorState, LoadingState } from '@/components/states';
import type { Message, Profile } from '@/lib/types';
import { announceUnreadChange } from '@/lib/useUnread';

const HISTORY = 50;

/** Combines fetched and live rows: one per id, newest version wins, oldest first. */
function merge(current: Message[], incoming: Message[]) {
  const byId = new Map(current.map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, m));
  return [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export default function Conversation() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const { t, lang } = useI18n();
  const { session } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [other, setOther] = useState<Profile | null>(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const navigate = useNavigate();
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sendError, setSendError] = useState(false);
  const { typing, announce } = useTyping(conversationId, session?.user?.id);
  // Read receipts are sent only while the conversation is actually on screen.
  const markRead = useCallback(async () => {
    if (!conversationId || document.visibilityState !== 'visible') return;
    const { error: readErr } = await supabase.rpc('mark_read', { conv: conversationId });
    if (readErr) console.error(readErr.message);
    else announceUnreadChange();
  }, [conversationId]);

  useEffect(() => {
    const onVisible = () => void markRead();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [markRead]);

  const fetchMessages = useCallback(
    // Newest first with a limit, so a long chat drops old rows rather than new ones.
    () => supabase.from('messages').select('*').eq('conversation_id', conversationId ?? '')
      .order('created_at', { ascending: false }).limit(HISTORY),
    [conversationId]
  );

  const load = useCallback(async () => {
    if (!session || !conversationId) return;
    setLoading(true);
    setError(null);
    setMessages([]);

    const [{ data: otherRows, error: otherErr }, { data: msgs, error: msgErr }] = await Promise.all([
      supabase
        .from('conversation_participants')
        .select(`profiles ( ${PUBLIC_PROFILE} )`)
        .eq('conversation_id', conversationId)
        .neq('user_id', session.user.id)
        .maybeSingle(),
      fetchMessages(),
    ]);

    const otherRaw = (otherRows as { profiles: Profile } | null)?.profiles;
    setOther(otherRaw ?? null);
    if (otherErr || msgErr) setError(t('errGeneric'));
    // Non-members get no participant row, so they see no chat and no composer.
    else if (!otherRows) setError(t('unavailable'));
    else {
      setMessages((prev) => merge(prev, msgs ?? []));
      setHasOlder((msgs?.length ?? 0) === HISTORY);
      void markRead();
    }
    setLoading(false);
  }, [conversationId, session?.user?.id, fetchMessages, markRead]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!conversationId || !session) return;
    const channel = supabase
      .channel(channelName(`conv-${conversationId}`))
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const m = payload.new as Message;
          setMessages((prev) => merge(prev, [m]));
          if (m.sender_id !== session.user.id) void markRead();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const m = payload.new as Message;
          setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x)));
        }
      )
      // Fetch again once live, to cover anything sent before the subscription or during a drop.
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        void fetchMessages().then(({ data }) => {
          if (!data?.length) return;
          setMessages((prev) => merge(prev, data));
          void markRead();
        });
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, session?.user?.id, fetchMessages, markRead]);

  async function loadOlder() {
    const oldest = messages[0];
    if (!oldest || !conversationId || loadingOlder) return;
    setLoadingOlder(true);
    // lte plus merge-by-id keeps rows that share a timestamp with the oldest one.
    const { data, error: err } = await supabase.from('messages').select('*').eq('conversation_id', conversationId)
      .lte('created_at', oldest.created_at).order('created_at', { ascending: false }).limit(HISTORY);
    setLoadingOlder(false);
    if (err) return;
    setMessages((prev) => merge(prev, data ?? []));
    setHasOlder((data?.length ?? 0) === HISTORY);
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages[messages.length - 1]?.id, typing]);

  async function onSend() {
    setSendError(false);
    if (!session || !conversationId || sending) return;
    if (!text.trim() && !file) return;
    setSending(true);
    if (editing) {
      const body = text.trim();
      const { error: err } = await supabase.rpc('edit_message', { msg: editing.id, new_body: body });
      if (err) setSendError(true);
      else {
        setMessages((prev) => prev.map((m) => (m.id === editing.id ? { ...m, body, edited_at: new Date().toISOString() } : m)));
        setEditing(null);
        setText('');
      }
      setSending(false);
      return;
    }
    // The same draft keeps the same id, so a retry after a lost response cannot post twice.
    const key = JSON.stringify([conversationId, text.trim(), file?.name, file?.size, file?.lastModified, replyTo?.id]);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const id = attempt.current.id;
    let messageInserted = false;
    let storagePath: string | null = null;
    try {
      let mediaType: 'text' | 'image' | 'video' | 'file' = 'text';
      if (file) {
        storagePath = await uploadChatAttachment(file, conversationId);
        mediaType = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'image' : 'file';
      }
      const { data: inserted, error: err } = await supabase
        .from('messages')
        .insert({
          id,
          conversation_id: conversationId,
          body: text.trim() || null,
          media_type: mediaType,
          storage_path: storagePath,
          ...(replyTo ? { reply_to: replyTo.id } : {}),
        })
        .select()
        .single();
      let data = inserted;
      if (err) {
        if (err.code !== '23505') throw err;
        const saved = await supabase.from('messages').select('*').eq('id', id).single();
        if (saved.error) throw saved.error;
        data = saved.data;
      } else messageInserted = true;
      attempt.current = null;
      setMessages((prev) => merge(prev, [data as Message]));
      setText('');
      setFile(null);
      setReplyTo(null);
    } catch (err) {
      console.error(err);
      setSendError(true);
    } finally {
      // A successful upload followed by a failed message insert must not orphan the object.
      if (storagePath && !messageInserted) {
        try {
          const removed = await removeUploads([storagePath]);
          if (!removed) console.error('Uploaded chat attachment could not be cleaned up:', storagePath);
        } catch (cleanupError) {
          console.error('Uploaded chat attachment cleanup failed:', cleanupError);
        }
      }
      setSending(false);
    }
  }

  async function removeMessage(m: Message) {
    if (!window.confirm(t('confirmDelete'))) return;
    const { error: err } = await supabase.rpc('delete_message', { msg: m.id });
    if (err) return setSendError(true);
    if (m.storage_path) await removeUploads([m.storage_path]);
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, body: '', storage_path: null, deleted_at: new Date().toISOString() } : x)));
  }

  async function clearChat() {
    if (!window.confirm(t('confirmDelete'))) return;
    const { error: err } = await supabase.rpc('clear_conversation', { conv: conversationId });
    if (err) return setSendError(true);
    announceUnreadChange();
    navigate('/messages');
  }

  if (loading) return <LoadingState label={t('loading')} />;
  if (error) return <ErrorState message={error} onRetry={load} retryLabel={t('retry')} />;

  return (
    <div className="flex h-[calc(100vh-9rem)] flex-col">
      <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
        {other && <Avatar url={other.avatar_url} alt={other.username} size={36} />}
        <span className="font-semibold">{other?.username ?? ''}</span>
        <button type="button" onClick={clearChat} className="ms-auto text-xs text-red-600">{t('deleteChat')}</button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto py-3">
        {hasOlder && (
          <button type="button" onClick={loadOlder} disabled={loadingOlder} className="mx-auto block text-xs text-blue-600">
            {t(loadingOlder ? 'loading' : 'loadOlder')}
          </button>
        )}
        {messages.map((m) => {
          const mine = m.sender_id === session?.user?.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div
                onClick={() => !m.deleted_at && setSelected((id) => (id === m.id ? null : m.id))}
                className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                  mine ? 'bg-neutral-900 text-white' : 'bg-neutral-100'
                }`}
              >
                {m.storage_path && <ChatAttachment path={m.storage_path} type={m.media_type} />}
                {m.reply_to && !m.deleted_at && (
                  <p className="mb-1 truncate border-s-2 ps-2 text-xs opacity-70">
                    {messages.find((x) => x.id === m.reply_to)?.body || '…'}
                  </p>
                )}
                {m.deleted_at ? <p className="italic opacity-60">{t('messageDeleted')}</p> : m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
                {m.edited_at && !m.deleted_at && <p className="text-[10px] opacity-60">{t('edited')}</p>}
                {selected === m.id && !m.deleted_at && (
                  <div className="my-1 flex gap-4 text-xs underline">
                    <button type="button" onClick={() => { setReplyTo(m); setEditing(null); }}>{t('reply')}</button>
                    {mine && m.body && <button type="button" onClick={() => { setEditing(m); setReplyTo(null); setFile(null); setText(m.body ?? ''); }}>{t('edit')}</button>}
                    {mine && <button type="button" onClick={() => removeMessage(m)}>{t('delete')}</button>}
                  </div>
                )}
                <p className="mt-0.5 text-[10px] opacity-60">{formatDateTime(m.created_at, lang)}</p>
                {mine && <p className="text-[10px] opacity-60">{t(m.read_at ? 'read' : m.delivered_at ? 'delivered' : 'sent')}</p>}
              </div>
            </div>
          );
        })}
        {typing && <p className="text-xs text-neutral-500">{t('typing')}</p>}
        {sendError && <p role="alert" className="text-xs text-red-600">{t('errGeneric')} <button type="button" onClick={onSend} className="underline">{t('retry')}</button></p>}
        {sending && <p role="status" className="text-end text-xs text-neutral-500">{t('loading')}</p>}
        <div ref={bottomRef} />
      </div>

      {(replyTo || editing) && (
        <div className="flex items-center gap-2 text-xs text-neutral-600">
          <span className="min-w-0 flex-1 truncate">{t(editing ? 'edit' : 'reply')}: {(editing ?? replyTo)?.body || '📎'}</span>
          <button type="button" onClick={() => { if (editing) setText(''); setEditing(null); setReplyTo(null); }}>{t('cancel')}</button>
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-neutral-100 pt-2">
        <label className="cursor-pointer p-2 text-neutral-500" aria-label="attach">
          <input
            type="file"
            accept="image/*,video/*,application/pdf,text/plain"
            className="hidden"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              e.target.value = ''; // so the same file can be chosen again
            }}
          />
          <span className="text-xl leading-none">+</span>
        </label>
        {file && <span className="max-w-24 truncate text-xs text-neutral-500">{file.name}</span>}
        <input
          type="text"
          placeholder={t('typeMessage')}
          value={text}
          onChange={(e) => { setText(e.target.value); announce(); }}
          onKeyDown={(e) => e.key === 'Enter' && onSend()}
          className="flex-1 rounded-full border border-neutral-300 px-3 py-2 text-sm"
        />
        <button
          onClick={onSend}
          disabled={sending || (!text.trim() && !file)}
          className="rounded-full bg-neutral-900 p-2 text-white disabled:opacity-40"
          aria-label={t('send')}
        >
          <SendHorizonal size={18} />
        </button>
      </div>
    </div>
  );
}
