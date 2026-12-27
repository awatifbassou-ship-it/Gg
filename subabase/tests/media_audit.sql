-- Read-only. Run before and after migrations 005-007. Changes and deletes nothing.
with refs(src, owner, url) as (
 select 'post_media', p.user_id, m.storage_path from post_media m join posts p on p.id=m.post_id
 union all select 'reel', user_id, storage_path from reels
 union all select 'story', user_id, storage_path from stories
 union all select 'message', sender_id, storage_path from messages where storage_path like 'http%'
 union all select 'cover', id, cover_url from profiles where cover_url is not null),
parsed as (select *, substring(url from '/object/public/(?:media|covers)/(.+)$') as obj,
  substring(url from '/object/public/(media|covers)/') as bucket from refs)
select src, owner, url,
 case when obj is null then 'not a storage URL: not protected'
      when split_part(obj,'/',1)<>owner::text then 'folder is not the owner: others cannot view'
      else 'file missing' end as problem
from parsed p where obj is null or split_part(obj,'/',1)<>owner::text
 or not exists(select 1 from storage.objects o where o.bucket_id=p.bucket and o.name=p.obj);

-- Uploads nothing references (candidates for manual review only)
select o.bucket_id, o.name, o.created_at from storage.objects o
where o.bucket_id in ('media','covers') and not exists (
 select 1 from (select storage_path u from post_media union all select storage_path from reels union all select storage_path from stories
   union all select storage_path from messages union all select cover_url from profiles) r
 where split_part(r.u, '/object/public/'||o.bucket_id||'/', 2)=o.name)
 and o.created_at < now() - interval '1 day';
