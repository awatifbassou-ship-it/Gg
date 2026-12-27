import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import PostCard from '../components/PostCard';
import type { FeedPost } from './Home';

export default function PostPage() {
  const { postId } = useParams();
  const { t } = useI18n();
  const [post, setPost] = useState<FeedPost | null>();

  useEffect(() => {
    let active = true;
    setPost(undefined);
    void supabase
      .from('posts')
      .select(`id, user_id, caption, location_label, created_at,
        profiles!posts_user_id_fkey ( id, username, full_name, avatar_url ),
        post_media ( id, media_type, storage_path, sort_order )`)
      .eq('id', postId ?? '')
      .maybeSingle()
      .then(({ data }) => { if (active) setPost(data as unknown as FeedPost | null); });
    return () => { active = false; };
  }, [postId]);

  if (post === undefined) return <p>{t('loading')}</p>;
  return post ? <PostCard key={post.id} post={post} /> : <p>{t('unavailable')}</p>;
}
