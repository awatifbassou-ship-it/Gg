-- Additive hardening. Removes unsafe policies; deletes no user data (only duplicate unread notifications going forward).
create or replace function public.is_blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from blocked_users where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a)) $$;

create or replace function public.can_view_user(owner uuid) returns boolean language sql stable security definer set search_path=public as
$$ select owner=auth.uid() or (not is_blocked(auth.uid(),owner) and exists(select 1 from profiles p where p.id=owner and
   (not p.is_private or exists(select 1 from follows f where f.follower_id=auth.uid() and f.following_id=owner)))) $$;

create or replace function public.content_owner(kind text, tid uuid) returns uuid language sql stable security definer set search_path=public as
$$ select case kind when 'post' then (select user_id from posts where id=tid) when 'reel' then (select user_id from reels where id=tid) end $$;

create or replace function public.can_view_content(kind text, tid uuid) returns boolean language sql stable security definer set search_path=public as
$$ select case kind
  when 'post' then exists(select 1 from posts p where p.id=tid and can_view_user(p.user_id) and (p.visibility='public' or p.user_id=auth.uid()
       or exists(select 1 from follows f where f.follower_id=auth.uid() and f.following_id=p.user_id)))
  when 'reel' then exists(select 1 from reels r where r.id=tid and can_view_user(r.user_id))
  else false end $$;

create or replace function public.is_participant(conv uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from conversation_participants where conversation_id=conv and user_id=auth.uid()) $$;

create or replace function public.exists_block_against_me(u uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from blocked_users where blocker_id=u and blocked_id=auth.uid()) $$;

-- Content visibility (restrictive = ANDed with the existing policies)
create policy v_posts on posts as restrictive for select to authenticated using (user_id=auth.uid() or (can_view_user(user_id) and (visibility='public' or exists(select 1 from follows f where f.follower_id=auth.uid() and f.following_id=posts.user_id))));
create policy v_media on post_media as restrictive for select to authenticated using (can_view_content('post',post_id));
create policy v_reels on reels as restrictive for select to authenticated using (can_view_user(user_id));
create policy v_stories on stories as restrictive for select to authenticated using (can_view_user(user_id));
create policy v_likes on likes as restrictive for select to authenticated using (can_view_content(target_type,target_id));
create policy v_comments on comments as restrictive for select to authenticated using (can_view_content(target_type,target_id) and not is_blocked(auth.uid(),user_id));
create policy v_reposts on reposts as restrictive for select to authenticated using (can_view_content('post',post_id));
create policy v_passports on travel_passports as restrictive for select to authenticated using (can_view_user(user_id));
create policy v_visited on visited_destinations as restrictive for select to authenticated using (can_view_user(user_id));
-- Hide people who blocked me (the blocker can still see the profile to unblock)
create policy v_profiles on profiles as restrictive for select to authenticated using (not exists_block_against_me(id));
create policy w_likes on likes as restrictive for insert to authenticated with check (can_view_content(target_type,target_id));
create policy w_saved_posts on saved_posts as restrictive for insert to authenticated with check (can_view_content('post',post_id));
create policy w_saved_reels on saved_reels as restrictive for insert to authenticated with check (can_view_content('reel',reel_id));
create policy w_reposts on reposts as restrictive for insert to authenticated with check (can_view_content('post',post_id));
create policy w_story_views on story_views as restrictive for insert to authenticated with check (exists(select 1 from stories s where s.id=story_id and can_view_user(s.user_id)));
create or replace function public.valid_parent(p uuid, kind text, tid uuid) returns boolean language sql stable security definer set search_path=public as
$$ select p is null or exists(select 1 from comments where id=p and target_type=kind and target_id=tid and not is_blocked(auth.uid(),user_id)) $$;
create policy w_comments on comments as restrictive for insert to authenticated with check (can_view_content(target_type,target_id) and valid_parent(parent_id,target_type,target_id));
revoke update on comments from authenticated; grant update(body,updated_at) on comments to authenticated;

create or replace function public.increment_reel_views(reel_id uuid) returns void language sql security definer set search_path=public as
$$ update reels set view_count=view_count+1 where id=reel_id and can_view_content('reel',reel_id) and user_id<>auth.uid() $$;
revoke update on reels from authenticated; grant update(caption,location_city_id,location_country_id,location_label,updated_at) on reels to authenticated;

-- Follow requests
create table if not exists public.follow_requests(
 requester_id uuid not null references profiles(id) on delete cascade,
 target_id uuid not null references profiles(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(requester_id,target_id), check(requester_id<>target_id));
alter table follow_requests enable row level security;
create policy fr_select on follow_requests for select to authenticated using (auth.uid() in (requester_id,target_id));
create policy fr_delete on follow_requests for delete to authenticated using (auth.uid() in (requester_id,target_id));
grant select, delete on follow_requests to authenticated; grant all on follow_requests to service_role;
revoke insert, update on follows from authenticated;

create or replace function public.follow_user(target uuid) returns text language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or target=auth.uid() or is_blocked(auth.uid(),target) then raise exception 'not allowed'; end if;
 if (select is_private from profiles where id=target) and not exists(select 1 from follows where follower_id=auth.uid() and following_id=target) then
  insert into follow_requests(requester_id,target_id) values(auth.uid(),target) on conflict do nothing; return 'requested';
 end if;
 insert into follows(follower_id,following_id) values(auth.uid(),target) on conflict do nothing; return 'following';
end $$;
create or replace function public.respond_follow_request(requester uuid, accept boolean) returns void language plpgsql security definer set search_path=public as $$
begin
 delete from follow_requests where requester_id=requester and target_id=auth.uid();
 if found and accept and not is_blocked(auth.uid(),requester) then
  insert into follows(follower_id,following_id) values(requester,auth.uid()) on conflict do nothing; end if;
end $$;

create or replace function public.on_block() returns trigger language plpgsql security definer set search_path=public as $$
begin
 delete from follows where (follower_id=new.blocker_id and following_id=new.blocked_id) or (follower_id=new.blocked_id and following_id=new.blocker_id);
 delete from follow_requests where (requester_id=new.blocker_id and target_id=new.blocked_id) or (requester_id=new.blocked_id and target_id=new.blocker_id);
 return new; end $$;
create trigger trg_block after insert on blocked_users for each row execute function on_block();

-- Messaging: no self-joining, no recursive policy, no sending across a block
drop policy if exists conversation_participants_insert_own on conversation_participants;
drop policy if exists conversations_insert_participant on conversations;
revoke insert, update on conversation_participants from authenticated; grant update(last_read_at) on conversation_participants to authenticated;
revoke insert, update on conversations from authenticated;
drop policy if exists conversation_participants_select_fellow on conversation_participants;
create policy conversation_participants_select_fellow on conversation_participants for select to authenticated using (is_participant(conversation_id));
create policy w_messages on messages as restrictive for insert to authenticated with check (
 not exists(select 1 from conversation_participants c where c.conversation_id=messages.conversation_id and c.user_id<>auth.uid() and is_blocked(auth.uid(),c.user_id))
 and (storage_path is null or storage_path like conversation_id::text||'/'||auth.uid()::text||'/%'));
revoke update on messages from authenticated; grant update(body,deleted_at) on messages to authenticated;

create or replace function public.check_conversation() returns trigger language plpgsql security definer set search_path=public as $$
begin if is_blocked(new.user_a,new.user_b) then raise exception 'not allowed'; end if; return new; end $$;
create trigger trg_conv_block before insert on conversations for each row execute function check_conversation();

-- Notifications are created only by triggers
drop policy if exists notifications_insert_authenticated on notifications;
revoke insert, update on notifications from authenticated; grant update(is_read) on notifications to authenticated;
create or replace function public.push_notification(r uuid, a uuid, k text, tt text, t uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if r is null or r=a or is_blocked(r,a) then return; end if;
 delete from notifications where recipient_id=r and actor_id=a and kind=k and target_id=t and not is_read;
 insert into notifications(recipient_id,actor_id,kind,target_type,target_id) values(r,a,k,tt,t);
end $$;
revoke execute on function push_notification(uuid,uuid,text,text,uuid) from public, anon, authenticated;
create or replace function public.emit_notification() returns trigger language plpgsql security definer set search_path=public as $$
declare parent uuid;
begin
 case tg_table_name
  when 'likes' then perform push_notification(content_owner(new.target_type,new.target_id),new.user_id,'like',new.target_type,new.target_id);
  when 'reposts' then perform push_notification(content_owner('post',new.post_id),new.user_id,'repost','post',new.post_id);
  when 'follows' then
   -- approved requests run as the target, so the actor is always the follower
   perform push_notification(new.following_id,new.follower_id,'follow','user',new.follower_id);
  when 'comments' then
   if new.parent_id is not null then select user_id into parent from comments where id=new.parent_id;
     perform push_notification(parent,new.user_id,'reply',new.target_type,new.target_id);
   else perform push_notification(content_owner(new.target_type,new.target_id),new.user_id,'comment',new.target_type,new.target_id); end if;
  when 'messages' then perform push_notification(c.user_id,new.sender_id,'message','conversation',new.conversation_id)
     from conversation_participants c where c.conversation_id=new.conversation_id and c.user_id<>new.sender_id;
 end case;
 return new; end $$;
create trigger trg_notify_likes after insert on likes for each row execute function emit_notification();
create trigger trg_notify_reposts after insert on reposts for each row execute function emit_notification();
create trigger trg_notify_follows after insert on follows for each row execute function emit_notification();
create trigger trg_notify_comments after insert on comments for each row execute function emit_notification();
create trigger trg_notify_messages after insert on messages for each row execute function emit_notification();

-- Private chat attachments + upload limits
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('chat-media','chat-media',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']) on conflict (id) do nothing;
update storage.buckets set file_size_limit=5242880, allowed_mime_types=array['image/jpeg','image/png','image/webp'] where id in ('avatars','covers');
update storage.buckets set file_size_limit=52428800, allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'] where id='media';
create policy chat_read on storage.objects for select to authenticated using (bucket_id='chat-media' and public.is_participant(((storage.foldername(name))[1])::uuid));
create policy chat_write on storage.objects for insert to authenticated with check (bucket_id='chat-media' and public.is_participant(((storage.foldername(name))[1])::uuid) and (storage.foldername(name))[2]=auth.uid()::text);
