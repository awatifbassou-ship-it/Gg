-- Ensure existing chat-media buckets enforce the same constraints as the client.
-- Safe to apply once through the Supabase migration runner.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'video/mp4', 'video/webm', 'video/quicktime',
      'application/pdf', 'text/plain'
    ]
where id = 'chat-media';

-- Fail visibly rather than silently leaving a deployment with no chat bucket.
do $$
begin
  if not exists (select 1 from storage.buckets where id = 'chat-media') then
    raise exception 'Required storage bucket chat-media does not exist. Apply the earlier storage migrations first.';
  end if;
end $$;
