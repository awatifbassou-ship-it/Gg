-- Additive. Removes only notification rows that no longer describe a real event.

-- Home feed: visible posts, plus posts and reels reposted by me or people I follow; each item once.
-- SECURITY INVOKER, so all RLS policies apply.
create or replace function public.home_feed(before_at timestamptz default null, before_id uuid default null, lim int default 10)
returns table(kind text, item_id uuid, activity_at timestamptz, reposter text)
language sql stable security invoker set search_path=public as $$
 with circle as (select following_id as uid from follows where follower_id=auth.uid() union select auth.uid()),
 events as (
  select 'post' k, p.id i, p.created_at t, null::uuid u from posts p
  union all select 'post', r.post_id, r.created_at, r.user_id from reposts r join circle c on c.uid=r.user_id join posts p on p.id=r.post_id
  union all select 'reel', r.reel_id, r.created_at, r.user_id from reel_reposts r join circle c on c.uid=r.user_id join reels v on v.id=r.reel_id),
 latest as (select distinct on (k,i) k,i,t,u from events order by k,i,t desc)
 select l.k, l.i, l.t, pr.username from latest l left join profiles pr on pr.id=l.u
 where before_at is null or (l.t,l.i) < (before_at,before_id)
 order by l.t desc, l.i desc limit least(greatest(lim,1),50) $$;
revoke execute on function public.home_feed(timestamptz,uuid,int) from public, anon;
grant execute on function public.home_feed(timestamptz,uuid,int) to authenticated;

create or replace function public.retract_notification() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='reposts' then
  delete from notifications where actor_id=old.user_id and kind='repost' and target_id=old.post_id and not is_read;
 elsif tg_table_name='reel_reposts' then
  delete from notifications where actor_id=old.user_id and kind='repost' and target_id=old.reel_id and not is_read;
 else
  delete from notifications where actor_id=old.requester_id and recipient_id=old.target_id and kind='follow_request';
 end if;
 return old; end $$;
revoke execute on function public.retract_notification() from public, anon, authenticated;
create trigger trg_retract_repost after delete on public.reposts for each row execute function public.retract_notification();
create trigger trg_retract_reel_repost after delete on public.reel_reposts for each row execute function public.retract_notification();
create trigger trg_retract_request after delete on public.follow_requests for each row execute function public.retract_notification();

create or replace function public.mark_read(conv uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not is_participant(conv) then raise exception 'not allowed'; end if;
 update messages set read_at=now() where conversation_id=conv and sender_id<>auth.uid() and read_at is null;
 update conversation_participants set last_read_at=now() where conversation_id=conv and user_id=auth.uid();
 update notifications set is_read=true where recipient_id=auth.uid() and kind='message' and target_id=conv and not is_read;
end $$;
