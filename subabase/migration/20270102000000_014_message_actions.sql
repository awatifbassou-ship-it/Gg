-- Requires 001-013. Apply once, before deploying the matching frontend. No rows are changed.
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz;
alter table public.conversation_participants add column if not exists cleared_at timestamptz;

-- Senders cannot forge receipts or timestamps.
create or replace function public.sanitize_message() returns trigger language plpgsql set search_path=public as $$
begin new.created_at := now(); new.read_at := null; new.delivered_at := null; new.deleted_at := null; new.edited_at := null; return new; end $$;
drop trigger if exists trg_sanitize_message on public.messages;
create trigger trg_sanitize_message before insert on public.messages for each row execute function public.sanitize_message();

create or replace function public.valid_reply(m uuid, conv uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as
$$ select m is null or exists(select 1 from messages where id=m and conversation_id=conv and is_participant(conv)) $$;
create policy w_messages_reply on public.messages as restrictive for insert to authenticated with check (public.valid_reply(reply_to, conversation_id));

-- "Delete chat" hides earlier messages from me only.
create or replace function public.my_cleared_at(conv uuid) returns timestamptz language sql stable security definer set search_path=public,pg_temp as
$$ select cleared_at from conversation_participants where conversation_id=conv and user_id=auth.uid() $$;
create policy v_messages_cleared on public.messages as restrictive for select to authenticated
  using (created_at > coalesce(public.my_cleared_at(conversation_id), '-infinity'::timestamptz));

create or replace function public.clear_conversation(conv uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not is_participant(conv) then raise exception 'not allowed'; end if;
  update messages set read_at=now() where conversation_id=conv and sender_id<>auth.uid() and read_at is null;
  update conversation_participants set cleared_at=now() where conversation_id=conv and user_id=auth.uid();
end $$;

-- Editing and deleting go through these functions only.
revoke update on public.messages from authenticated;
create or replace function public.edit_message(msg uuid, new_body text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  update messages m set body=btrim(new_body), edited_at=now()
   where m.id=msg and m.sender_id=auth.uid() and m.deleted_at is null and btrim(new_body)<>'' and is_participant(m.conversation_id)
   and not exists(select 1 from conversation_participants c where c.conversation_id=m.conversation_id and is_blocked(auth.uid(),c.user_id));
  if not found then raise exception 'not allowed'; end if;
end $$;
create or replace function public.delete_message(msg uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  update messages set deleted_at=now(), body='', storage_path=null, media_type='text'
   where id=msg and sender_id=auth.uid() and deleted_at is null and is_participant(conversation_id);
  if not found then raise exception 'not allowed'; end if;
end $$;

-- The orphan check must see every message, including ones hidden by "delete chat".
create or replace function public.chat_file_used(obj text) returns boolean language sql stable security definer set search_path=public,pg_temp as
$$ select exists(select 1 from messages where storage_path=obj) $$;
drop policy if exists chat_delete_orphan on storage.objects;
create policy chat_delete_orphan on storage.objects for delete to authenticated using (
  bucket_id='chat-media' and (storage.foldername(name))[2]=auth.uid()::text and not public.chat_file_used(name));

revoke execute on function public.valid_reply(uuid,uuid), public.my_cleared_at(uuid), public.clear_conversation(uuid),
  public.edit_message(uuid,text), public.delete_message(uuid), public.chat_file_used(text) from public, anon;
grant execute on function public.valid_reply(uuid,uuid), public.my_cleared_at(uuid), public.clear_conversation(uuid),
  public.edit_message(uuid,text), public.delete_message(uuid), public.chat_file_used(text) to authenticated;

create or replace function public.inbox() returns table(id uuid, other_id uuid, username text, avatar_url text, full_name text, body text, last_at timestamptz, sender_id uuid, unread bigint)
language sql stable security invoker set search_path=public as $$
 select c.id, p.id, p.username, p.avatar_url, p.full_name, m.body, m.created_at, m.sender_id,
  (select count(*) from messages u where u.conversation_id=c.id and u.sender_id<>auth.uid() and u.read_at is null and u.deleted_at is null)
 from conversations c
 join profiles p on p.id = case when c.user_a=auth.uid() then c.user_b else c.user_a end
 left join lateral (select * from messages x where x.conversation_id=c.id and x.deleted_at is null order by x.created_at desc limit 1) m on true
 where public.my_cleared_at(c.id) is null or m.id is not null
 order by coalesce(m.created_at,c.created_at) desc $$;
