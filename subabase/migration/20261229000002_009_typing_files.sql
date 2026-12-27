-- Additive. File attachments in chat (PDF and plain text).
alter table public.messages drop constraint if exists messages_media_type_check;
alter table public.messages add constraint messages_media_type_check check (media_type in ('text','image','video','file'));
update storage.buckets set file_size_limit=52428800, allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','application/pdf','text/plain'] where id='chat-media';

-- Typing indicators on private Realtime channels named typing:<conversation id>
create or replace function public.can_type(topic text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select topic like 'typing:%' and exists(select 1 from conversations c where c.id::text=split_part(topic,':',2) and is_participant(c.id)
   and not is_blocked(c.user_a,c.user_b)) $$;
revoke execute on function public.can_type(text) from public, anon;
grant execute on function public.can_type(text) to authenticated;
create policy typing_receive on realtime.messages for select to authenticated using (extension='broadcast' and public.can_type(realtime.topic()));
create policy typing_send on realtime.messages for insert to authenticated with check (extension='broadcast' and public.can_type(realtime.topic()));
