-- Additive only.
create table if not exists public.reel_reposts(
 user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 reel_id uuid not null references public.reels(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,reel_id));
alter table public.reel_reposts enable row level security;
create policy rr_select on public.reel_reposts for select to authenticated using (public.can_view_content('reel',reel_id));
create policy rr_insert on public.reel_reposts for insert to authenticated with check (user_id=auth.uid() and public.can_view_content('reel',reel_id));
create policy rr_delete on public.reel_reposts for delete to authenticated using (user_id=auth.uid());
revoke all on public.reel_reposts from anon, authenticated;
grant select, insert, delete on public.reel_reposts to authenticated;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
 check (kind in ('like','comment','reply','follow','repost','message','follow_request','follow_accept'));

create or replace function public.emit_social_notification() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='reel_reposts' then
  perform push_notification(content_owner('reel',new.reel_id),new.user_id,'repost','reel',new.reel_id);
 else
  perform push_notification(new.target_id,new.requester_id,'follow_request','user',new.requester_id);
 end if;
 return new; end $$;
create trigger trg_notify_reel_repost after insert on public.reel_reposts for each row execute function public.emit_social_notification();
create trigger trg_notify_request after insert on public.follow_requests for each row execute function public.emit_social_notification();

create or replace function public.respond_follow_request(requester uuid, accept boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 delete from follow_requests f where f.requester_id=requester and f.target_id=auth.uid();
 if found and accept and not is_blocked(auth.uid(),requester) then
  insert into follows(follower_id,following_id) values(requester,auth.uid()) on conflict do nothing;
  perform push_notification(requester,auth.uid(),'follow_accept','user',auth.uid());
 end if;
end $$;

alter table public.messages add column if not exists delivered_at timestamptz;
create or replace function public.mark_delivered() returns void language sql security definer set search_path=public,pg_temp as
$$ update messages m set delivered_at=now() where m.delivered_at is null and m.sender_id<>auth.uid() and is_participant(m.conversation_id) $$;

-- One query for the conversation list; SECURITY INVOKER, so RLS applies
create or replace function public.inbox() returns table(id uuid, other_id uuid, username text, avatar_url text, full_name text, body text, last_at timestamptz, sender_id uuid, unread bigint)
language sql stable security invoker set search_path=public as $$
 select c.id, p.id, p.username, p.avatar_url, p.full_name, m.body, m.created_at, m.sender_id,
  (select count(*) from messages u where u.conversation_id=c.id and u.sender_id<>auth.uid() and u.read_at is null and u.deleted_at is null)
 from conversations c
 join profiles p on p.id = case when c.user_a=auth.uid() then c.user_b else c.user_a end
 left join lateral (select * from messages x where x.conversation_id=c.id order by x.created_at desc limit 1) m on true
 order by coalesce(m.created_at,c.created_at) desc $$;

revoke execute on function public.emit_social_notification(), public.mark_delivered(), public.inbox(), public.respond_follow_request(uuid,boolean) from public, anon;
revoke execute on function public.emit_social_notification() from authenticated;
grant execute on function public.mark_delivered(), public.inbox(), public.respond_follow_request(uuid,boolean) to authenticated;
