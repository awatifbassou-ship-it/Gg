-- Additive. No user rows or files are deleted.

-- Private details: not selectable directly, only through profile_details()
revoke select on public.profiles from anon, authenticated;
grant select (id,username,full_name,avatar_url,is_private,created_at,updated_at) on public.profiles to authenticated;
create or replace function public.profile_details(target uuid)
returns table(bio text, location text, website text, cover_url text)
language sql stable security definer set search_path=public,pg_temp as
$$ select p.bio,p.location,p.website,p.cover_url from profiles p where p.id=target and can_view_user(p.id) $$;
revoke execute on function public.profile_details(uuid) from public, anon;
grant execute on function public.profile_details(uuid) to authenticated;

-- Covers follow the same rule. Avatars stay public (shown in search and lists).
update storage.buckets set public=false where id='covers';
create or replace function public.can_read_cover(obj text) returns boolean language sql stable security definer set search_path=public,pg_temp as
$$ select split_part(obj,'/',1)=auth.uid()::text or exists(select 1 from profiles p where p.id::text=split_part(obj,'/',1)
   and split_part(p.cover_url,'/object/public/covers/',2)=obj and can_view_user(p.id)) $$;
revoke execute on function public.can_read_cover(text) from public, anon;
grant execute on function public.can_read_cover(text) to authenticated;
drop policy if exists storage_public_read on storage.objects;
create policy storage_public_read on storage.objects for select to authenticated, anon using (bucket_id='avatars');
create policy cover_read on storage.objects for select to authenticated using (bucket_id='covers' and public.can_read_cover(name));

-- One counted view per account per reel
create table if not exists public.reel_views(
 reel_id uuid not null references public.reels(id) on delete cascade,
 viewer_id uuid not null references public.profiles(id) on delete cascade,
 primary key(reel_id,viewer_id));
alter table public.reel_views enable row level security;
revoke all on public.reel_views from anon, authenticated;
create or replace function public.increment_reel_views(reel_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not can_view_content('reel',$1) or content_owner('reel',$1)=auth.uid() then return; end if;
 insert into reel_views values($1,auth.uid()) on conflict do nothing;
 if found then update reels r set view_count=r.view_count+1 where r.id=$1; end if;
end $$;

-- Tags/categories of hidden content must not leak its existence
create policy v_post_hashtags on public.post_hashtags as restrictive for select to authenticated using (public.can_view_content(target_type,target_id));
create policy v_post_categories on public.post_categories as restrictive for select to authenticated using (public.can_view_content(target_type,target_id));

-- Lets a sender remove an upload whose message was never saved
create policy chat_delete_orphan on storage.objects for delete to authenticated using (
 bucket_id='chat-media' and (storage.foldername(name))[2]=auth.uid()::text
 and not exists(select 1 from public.messages m where m.storage_path=objects.name));

do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef loop
  execute format('alter function %s set search_path = public, pg_temp', f.sig);
 end loop;
end $$;
