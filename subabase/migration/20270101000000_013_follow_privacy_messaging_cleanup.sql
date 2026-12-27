-- Requires 001-012. Apply once, BEFORE deploying the matching frontend. Existing rows and chats are untouched.

-- 1. Follower lists of private or blocked accounts are no longer readable by strangers.
drop policy if exists v_follows on public.follows;
create policy v_follows on public.follows as restrictive for select to authenticated using (
  auth.uid() in (follower_id, following_id)
  or (public.can_view_user(follower_id) and public.can_view_user(following_id)));

-- Totals stay visible on a profile without exposing who the followers are.
create or replace function public.follow_counts(target uuid)
returns table(followers bigint, following bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select (select count(*) from follows where following_id = target),
         (select count(*) from follows where follower_id = target)
  where not is_blocked(auth.uid(), target) $$;
revoke execute on function public.follow_counts(uuid) from public, anon;
grant execute on function public.follow_counts(uuid) to authenticated;

-- 2. A NEW chat with a private account needs a follow relationship in either direction.
create or replace function public.check_conversation() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare other uuid := case when new.user_a = auth.uid() then new.user_b else new.user_a end;
begin
  if is_blocked(new.user_a, new.user_b) then raise exception 'not allowed'; end if;
  if (select is_private from profiles where id = other) and not exists (
    select 1 from follows where (follower_id = new.user_a and following_id = new.user_b)
                             or (follower_id = new.user_b and following_id = new.user_a))
  then raise exception 'not allowed'; end if;
  return new;
end $$;
revoke execute on function public.check_conversation() from public, anon, authenticated;

-- 3. Deleting a post or reel also removes its likes, comments, tags and notifications
--    (these reference content by type + id, so there is no foreign key to cascade).
create or replace function public.cleanup_content() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text := case tg_table_name when 'posts' then 'post' else 'reel' end;
begin
  delete from likes where target_type = k and target_id = old.id;
  delete from comments where target_type = k and target_id = old.id;
  delete from post_hashtags where target_type = k and target_id = old.id;
  delete from post_categories where target_type = k and target_id = old.id;
  delete from notifications where target_type = k and target_id = old.id;
  return old;
end $$;
revoke execute on function public.cleanup_content() from public, anon, authenticated;
drop trigger if exists trg_cleanup_post on public.posts;
create trigger trg_cleanup_post after delete on public.posts for each row execute function public.cleanup_content();
drop trigger if exists trg_cleanup_reel on public.reels;
create trigger trg_cleanup_reel after delete on public.reels for each row execute function public.cleanup_content();
