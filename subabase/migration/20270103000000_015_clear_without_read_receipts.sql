-- Requires 001-014. Apply once. Changes two functions only.
-- Deleting a chat no longer marks messages as read for the other person.
create or replace function public.clear_conversation(conv uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not is_participant(conv) then raise exception 'not allowed'; end if;
  update conversation_participants set cleared_at=now() where conversation_id=conv and user_id=auth.uid();
  -- Only my own notification badge changes.
  update notifications set is_read=true where recipient_id=auth.uid() and kind='message' and target_id=conv and not is_read;
end $$;

-- Opening the chat later must not mark the hidden, never-seen messages as read.
create or replace function public.mark_read(conv uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not is_participant(conv) then raise exception 'not allowed'; end if;
  update messages set read_at=now() where conversation_id=conv and sender_id<>auth.uid() and read_at is null and deleted_at is null
    and created_at > coalesce(my_cleared_at(conv), '-infinity'::timestamptz);
  update conversation_participants set last_read_at=now() where conversation_id=conv and user_id=auth.uid();
  update notifications set is_read=true where recipient_id=auth.uid() and kind='message' and target_id=conv and not is_read;
end $$;
