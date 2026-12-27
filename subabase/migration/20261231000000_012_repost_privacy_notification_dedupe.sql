-- Requires migrations up to 011. Tightens visibility and notification behaviour.
-- Removes no posts, messages or files. The only rows removed are UNREAD like/follow notifications
-- whose like or follow is later undone.

-- A repost is the reposter's activity: a private or blocked reposter must not be visible.
-- Restrictive policies are ANDed with the existing ones, so this can only narrow access.
drop policy if exists v_reposts_reposter on public.reposts;
create policy v_reposts_reposter on public.reposts as restrictive for select to authenticated
  using (public.can_view_user(user_id));
drop policy if exists v_reel_reposts_reposter on public.reel_reposts;
create policy v_reel_reposts_reposter on public.reel_reposts as restrictive for select to authenticated
  using (public.can_view_user(user_id));

-- Toggling a like, repost or follow must not stack notifications: once the recipient has read one,
-- repeating the same action adds nothing. Comments, replies and messages are unchanged.
create or replace function public.push_notification(r uuid, a uuid, k text, tt text, t uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if r is null or r = a or is_blocked(r, a) then return; end if;
  if k in ('like', 'repost', 'follow') and exists (
    select 1 from notifications n
    where n.recipient_id = r and n.actor_id = a and n.kind = k and n.target_id = t and n.is_read
  ) then return; end if;
  delete from notifications where recipient_id = r and actor_id = a and kind = k and target_id = t and not is_read;
  insert into notifications(recipient_id, actor_id, kind, target_type, target_id) values (r, a, k, tt, t);
end $$;
revoke execute on function public.push_notification(uuid, uuid, text, text, uuid) from public, anon, authenticated;

-- Unlike and unfollow withdraw the unread notification, as unrepost already does.
create or replace function public.retract_toggle_notification() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'likes' then
    delete from notifications where actor_id = old.user_id and kind = 'like' and target_id = old.target_id and not is_read;
  else
    delete from notifications where actor_id = old.follower_id and recipient_id = old.following_id and kind = 'follow' and not is_read;
  end if;
  return old;
end $$;
revoke execute on function public.retract_toggle_notification() from public, anon, authenticated;

drop trigger if exists trg_retract_like on public.likes;
create trigger trg_retract_like after delete on public.likes
  for each row execute function public.retract_toggle_notification();
drop trigger if exists trg_retract_follow on public.follows;
create trigger trg_retract_follow after delete on public.follows
  for each row execute function public.retract_toggle_notification();
