-- Additive. No rows or files are deleted.
update storage.buckets set public=false where id='media';
drop policy if exists storage_public_read on storage.objects;
create policy storage_public_read on storage.objects for select to authenticated, anon using (bucket_id in ('avatars','covers'));

-- A file is readable only through content the viewer may see AND that the file's owner published.
create or replace function public.can_read_media(obj text) returns boolean language sql stable security definer set search_path=public as $$
 select split_part(obj,'/',1)=auth.uid()::text
 or exists(select 1 from post_media m join posts p on p.id=m.post_id where split_part(m.storage_path,'/object/public/media/',2)=obj and split_part(obj,'/',1)=p.user_id::text and can_view_content('post',p.id))
 or exists(select 1 from reels r where split_part(r.storage_path,'/object/public/media/',2)=obj and split_part(obj,'/',1)=r.user_id::text and can_view_user(r.user_id))
 or exists(select 1 from stories s where split_part(s.storage_path,'/object/public/media/',2)=obj and split_part(obj,'/',1)=s.user_id::text and s.expires_at>now() and can_view_user(s.user_id))
 or exists(select 1 from messages g where split_part(g.storage_path,'/object/public/media/',2)=obj and split_part(obj,'/',1)=g.sender_id::text and g.deleted_at is null and is_participant(g.conversation_id)) $$;
create policy media_read on storage.objects for select to authenticated using (bucket_id='media' and public.can_read_media(name));

-- Participants must be one of the two conversation members (neutralises any earlier self-added rows)
create or replace function public.is_participant(conv uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from conversation_participants p join conversations c on c.id=p.conversation_id
   where p.conversation_id=conv and p.user_id=auth.uid() and auth.uid() in (c.user_a,c.user_b)) $$;

-- Compare as text: casting other buckets' folder names to uuid can error
create or replace function public.can_access_chat(folder text) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from conversations c where c.id::text=folder and is_participant(c.id)) $$;
drop policy if exists chat_read on storage.objects;
drop policy if exists chat_write on storage.objects;
create policy chat_read on storage.objects for select to authenticated using (bucket_id='chat-media' and public.can_access_chat((storage.foldername(name))[1]));
create policy chat_write on storage.objects for insert to authenticated with check (bucket_id='chat-media' and public.can_access_chat((storage.foldername(name))[1]) and (storage.foldername(name))[2]=auth.uid()::text);

-- Don't reveal block relations between other people
create or replace function public.is_blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path=public as
$$ select auth.uid() in (a,b) and exists(select 1 from blocked_users where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a)) $$;
create policy v_notifications on notifications as restrictive for select to authenticated using (not is_blocked(auth.uid(),actor_id));

create or replace function public.mark_read(conv uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_participant(conv) then raise exception 'not allowed'; end if;
 update messages set read_at=now() where conversation_id=conv and sender_id<>auth.uid() and read_at is null;
 update conversation_participants set last_read_at=now() where conversation_id=conv and user_id=auth.uid();
end $$;

-- Atomic publishing. SECURITY INVOKER: all RLS policies still apply.
create or replace function public.publish(kind text, caption text, media jsonb, tags text[], category uuid default null, country uuid default null, city uuid default null, label text default null)
returns uuid language plpgsql security invoker set search_path=public as $$
declare new_id uuid; t text;
begin
 if kind='reel' then
  insert into reels(caption,storage_path) values(caption,media->0->>'path') returning id into new_id;
 elsif kind='post' then
  insert into posts(caption,location_country_id,location_city_id,location_label) values(caption,country,city,label) returning id into new_id;
  insert into post_media(post_id,media_type,storage_path,sort_order)
   select new_id, m.v->>'type', m.v->>'path', m.n-1 from jsonb_array_elements(media) with ordinality m(v,n);
 else raise exception 'bad kind'; end if;
 foreach t in array tags loop
  insert into hashtags(tag) values(t) on conflict (tag) do nothing;
  insert into post_hashtags(hashtag_id,target_type,target_id) select h.id,kind,new_id from hashtags h where h.tag=t;
 end loop;
 if category is not null then insert into post_categories(category_id,target_type,target_id) values(category,kind,new_id); end if;
 return new_id;
end $$;

-- Least privilege for functions
do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef loop
  execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
 end loop;
end $$;
grant execute on function public.get_or_create_conversation(uuid), public.increment_reel_views(uuid), public.follow_user(uuid),
 public.respond_follow_request(uuid,boolean), public.mark_read(uuid),
 -- used inside RLS policies, so the querying role needs them
 public.is_blocked(uuid,uuid), public.exists_block_against_me(uuid), public.can_view_user(uuid), public.can_view_content(text,uuid),
 public.is_participant(uuid), public.valid_parent(uuid,text,uuid), public.can_read_media(text), public.can_access_chat(text)
 to authenticated;
revoke execute on function public.publish(text,text,jsonb,text[],uuid,uuid,uuid,text) from public, anon;
grant execute on function public.publish(text,text,jsonb,text[],uuid,uuid,uuid,text) to authenticated;
