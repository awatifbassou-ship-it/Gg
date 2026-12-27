-- STAGING ONLY, rolled back. psql "$DB_URL" -v owner=<uuid> -v stranger=<uuid> -f supabase/tests/privacy_check.sql
-- Setup: owner has bio, cover, a post with media, a reel, a repost of each kind and a chat that excludes stranger.
-- Requires migrations up to 013.
begin;
update profiles set is_private=true where id=:'owner';
delete from follows where follower_id=:'stranger' and following_id=:'owner';
select set_config('request.jwt.claims', json_build_object('sub', :'stranger','role','authenticated')::text, true);
set local role authenticated;
select 'posts' as must_be_zero, count(*) from posts where user_id=:'owner'
union all select 'follow rows', count(*) from follows where :'owner' in (follower_id,following_id) and :'stranger' not in (follower_id,following_id)
union all select 'reels', count(*) from reels where user_id=:'owner'
union all select 'post reposts', count(*) from reposts where user_id=:'owner'
union all select 'reel reposts', count(*) from reel_reposts where user_id=:'owner'
union all select 'profile details', count(*) from profile_details(:'owner')
union all select 'private files', count(*) from storage.objects where bucket_id in ('media','covers') and name like :'owner' || '/%'
union all select 'messages', count(*) from messages m join conversations c on c.id=m.conversation_id where :'owner' in (c.user_a,c.user_b) and :'stranger' not in (c.user_a,c.user_b)
union all select 'notifications', count(*) from notifications where recipient_id=:'owner';
savepoint s;
select bio from profiles where id=:'owner'; -- must fail: permission denied
rollback to s;
reset role;
-- review: every row should show a trusted owner, a search_path, and anon_can_run = f
select p.oid::regprocedure, pg_get_userbyid(proowner) as owner, proconfig, has_function_privilege('anon',p.oid,'execute') as anon_can_run
from pg_proc p where pronamespace='public'::regnamespace and prosecdef;
select tablename, policyname, permissive, cmd, roles, qual, with_check from pg_policies where schemaname in ('public','storage') order by 1,4;
select relname as table_without_rls from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity;
rollback;
