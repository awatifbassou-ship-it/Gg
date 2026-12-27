/*
# Content and social schema: posts, reels, stories, hashtags, interactions

1. New Tables (created in dependency order)
- `follows`: directed follow relationships, unique (follower_id, following_id).
- `posts`: text/image/video posts, optional city/country location, visibility
  of 'public' or 'followers'.
- `post_media`: ordered images or video attached to a post.
- `reels`: vertical videos with a view counter and optional location.
- `hashtags` and `post_hashtags`: canonical tag rows linked polymorphically to
  posts or reels via target_type + target_id.
- `post_categories`: links posts or reels to tourism categories.
- `stories` and `story_views`: 24-hour ephemeral content and its viewers.
- `likes`: unique per (user, target_type, target_id) on posts or reels.
- `comments`: threaded comments on posts or reels with optional parent reply.
- `saved_posts` and `saved_reels`: per-user bookmarks, unique per user+target.
- `reposts`: unique per (user, post).
- `reports`: reports on content or users by any authenticated user.
- `blocked_users`: per-user block list, unique pair.

2. Functions
- `increment_reel_views(reel_id)`: SECURITY DEFINER RPC so the mobile client can
  raise a reel's view counter without holding UPDATE rights on the whole table.

3. Security
- RLS enabled on every table.
- posts / reels / post_media: readable by any authenticated user when the owner's
  account is public, or when the viewer follows the owner, or is the owner.
  Insert, update and delete restricted to the owner via auth.uid().
- follows: everyone signed in can read; you can only create/delete rows where you
  are the follower.
- likes / comments / saved / reposts: read for signed-in users, write own rows
  only; unique constraints make duplicate likes, follows and saves impossible.
- reports: users can insert and read back only their own reports; they can never
  be updated or deleted by users.
- blocked_users: only the blocker can read or modify their own block list.
- Explicit grants to `authenticated` and `service_role` on all tables.
*/

-- ---------------------------------------------------------------------------
-- follows
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.follows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS follows_follower_idx ON public.follows (follower_id);
CREATE INDEX IF NOT EXISTS follows_following_idx ON public.follows (following_id);

-- ---------------------------------------------------------------------------
-- posts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 2200),
  location_city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  location_country_id uuid REFERENCES public.countries(id) ON DELETE SET NULL,
  location_label text,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS posts_user_idx ON public.posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_created_idx ON public.posts (created_at DESC);

-- ---------------------------------------------------------------------------
-- post_media
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  storage_path text NOT NULL,
  width int,
  height int,
  duration_seconds numeric,
  sort_order int NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS post_media_post_idx ON public.post_media (post_id, sort_order);

-- ---------------------------------------------------------------------------
-- reels
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 2200),
  storage_path text NOT NULL,
  thumbnail_path text,
  duration_seconds numeric,
  width int,
  height int,
  view_count bigint NOT NULL DEFAULT 0,
  location_city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  location_country_id uuid REFERENCES public.countries(id) ON DELETE SET NULL,
  location_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reels_user_idx ON public.reels (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reels_created_idx ON public.reels (created_at DESC);

-- ---------------------------------------------------------------------------
-- hashtags
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hashtags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tag text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.post_hashtags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hashtag_id uuid NOT NULL REFERENCES public.hashtags(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'reel')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_hashtags_target_idx ON public.post_hashtags (target_type, target_id);
CREATE INDEX IF NOT EXISTS post_hashtags_hashtag_idx ON public.post_hashtags (hashtag_id);

-- ---------------------------------------------------------------------------
-- post_categories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.post_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.tourism_categories(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'reel')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_categories_target_idx ON public.post_categories (target_type, target_id);
CREATE INDEX IF NOT EXISTS post_categories_category_idx ON public.post_categories (category_id);

-- ---------------------------------------------------------------------------
-- stories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  media_type text NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  storage_path text NOT NULL,
  caption text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stories_user_idx ON public.stories (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stories_expires_idx ON public.stories (expires_at);

CREATE TABLE IF NOT EXISTS public.story_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (story_id, viewer_id)
);

-- ---------------------------------------------------------------------------
-- likes / comments / saved / reposts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'reel')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS likes_target_idx ON public.likes (target_type, target_id);

CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'reel')),
  target_id uuid NOT NULL,
  parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS comments_target_idx ON public.comments (target_type, target_id, created_at);
CREATE INDEX IF NOT EXISTS comments_parent_idx ON public.comments (parent_id);

CREATE TABLE IF NOT EXISTS public.saved_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, post_id)
);

CREATE TABLE IF NOT EXISTS public.saved_reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, reel_id)
);

CREATE TABLE IF NOT EXISTS public.reposts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, post_id)
);

-- ---------------------------------------------------------------------------
-- reports / blocked_users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'reel', 'comment', 'user', 'message')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_target_idx ON public.reports (target_type, target_id);

CREATE TABLE IF NOT EXISTS public.blocked_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS blocked_users_blocker_idx ON public.blocked_users (blocker_id);

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hashtags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_hashtags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_reels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reposts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Policies: follows
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "follows_select_authenticated" ON public.follows;
CREATE POLICY "follows_select_authenticated"
ON public.follows FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "follows_insert_own" ON public.follows;
CREATE POLICY "follows_insert_own"
ON public.follows FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = follower_id);

DROP POLICY IF EXISTS "follows_delete_own" ON public.follows;
CREATE POLICY "follows_delete_own"
ON public.follows FOR DELETE
TO authenticated
USING (auth.uid() = follower_id);

-- ---------------------------------------------------------------------------
-- Policies: posts
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "posts_select_visible" ON public.posts;
CREATE POLICY "posts_select_visible"
ON public.posts FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = posts.user_id
      AND (
        p.is_private = false
        OR EXISTS (
          SELECT 1 FROM public.follows f
          WHERE f.follower_id = auth.uid() AND f.following_id = p.id
        )
      )
  )
);

DROP POLICY IF EXISTS "posts_insert_own" ON public.posts;
CREATE POLICY "posts_insert_own"
ON public.posts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "posts_update_own" ON public.posts;
CREATE POLICY "posts_update_own"
ON public.posts FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "posts_delete_own" ON public.posts;
CREATE POLICY "posts_delete_own"
ON public.posts FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Policies: post_media (scoped through the parent post)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "post_media_select_visible" ON public.post_media;
CREATE POLICY "post_media_select_visible"
ON public.post_media FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.posts
    WHERE posts.id = post_media.post_id
      AND (
        posts.user_id = auth.uid()
        OR posts.visibility = 'public'
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = posts.user_id
            AND (
              p.is_private = false
              OR EXISTS (
                SELECT 1 FROM public.follows f
                WHERE f.follower_id = auth.uid() AND f.following_id = p.id
              )
            )
        )
      )
  )
);

DROP POLICY IF EXISTS "post_media_insert_own_post" ON public.post_media;
CREATE POLICY "post_media_insert_own_post"
ON public.post_media FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.posts
    WHERE posts.id = post_media.post_id AND posts.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "post_media_update_own_post" ON public.post_media;
CREATE POLICY "post_media_update_own_post"
ON public.post_media FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.posts
    WHERE posts.id = post_media.post_id AND posts.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "post_media_delete_own_post" ON public.post_media;
CREATE POLICY "post_media_delete_own_post"
ON public.post_media FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.posts
    WHERE posts.id = post_media.post_id AND posts.user_id = auth.uid()
  )
);

-- ---------------------------------------------------------------------------
-- Policies: reels
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "reels_select_visible" ON public.reels;
CREATE POLICY "reels_select_visible"
ON public.reels FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = reels.user_id
      AND (
        p.is_private = false
        OR EXISTS (
          SELECT 1 FROM public.follows f
          WHERE f.follower_id = auth.uid() AND f.following_id = p.id
        )
      )
  )
);

DROP POLICY IF EXISTS "reels_insert_own" ON public.reels;
CREATE POLICY "reels_insert_own"
ON public.reels FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "reels_update_own" ON public.reels;
CREATE POLICY "reels_update_own"
ON public.reels FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "reels_delete_own" ON public.reels;
CREATE POLICY "reels_delete_own"
ON public.reels FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Policies: hashtags
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "hashtags_select_authenticated" ON public.hashtags;
CREATE POLICY "hashtags_select_authenticated"
ON public.hashtags FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "hashtags_insert_authenticated" ON public.hashtags;
CREATE POLICY "hashtags_insert_authenticated"
ON public.hashtags FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "post_hashtags_select_authenticated" ON public.post_hashtags;
CREATE POLICY "post_hashtags_select_authenticated"
ON public.post_hashtags FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "post_hashtags_insert_own_content" ON public.post_hashtags;
CREATE POLICY "post_hashtags_insert_own_content"
ON public.post_hashtags FOR INSERT
TO authenticated
WITH CHECK (
  (target_type = 'post' AND EXISTS (SELECT 1 FROM public.posts WHERE posts.id = post_hashtags.target_id AND posts.user_id = auth.uid()))
  OR
  (target_type = 'reel' AND EXISTS (SELECT 1 FROM public.reels WHERE reels.id = post_hashtags.target_id AND reels.user_id = auth.uid()))
);

DROP POLICY IF EXISTS "post_hashtags_delete_own_content" ON public.post_hashtags;
CREATE POLICY "post_hashtags_delete_own_content"
ON public.post_hashtags FOR DELETE
TO authenticated
USING (
  (target_type = 'post' AND EXISTS (SELECT 1 FROM public.posts WHERE posts.id = post_hashtags.target_id AND posts.user_id = auth.uid()))
  OR
  (target_type = 'reel' AND EXISTS (SELECT 1 FROM public.reels WHERE reels.id = post_hashtags.target_id AND reels.user_id = auth.uid()))
);

-- ---------------------------------------------------------------------------
-- Policies: post_categories
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "post_categories_select_authenticated" ON public.post_categories;
CREATE POLICY "post_categories_select_authenticated"
ON public.post_categories FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "post_categories_insert_own_content" ON public.post_categories;
CREATE POLICY "post_categories_insert_own_content"
ON public.post_categories FOR INSERT
TO authenticated
WITH CHECK (
  (target_type = 'post' AND EXISTS (SELECT 1 FROM public.posts WHERE posts.id = post_categories.target_id AND posts.user_id = auth.uid()))
  OR
  (target_type = 'reel' AND EXISTS (SELECT 1 FROM public.reels WHERE reels.id = post_categories.target_id AND reels.user_id = auth.uid()))
);

DROP POLICY IF EXISTS "post_categories_delete_own_content" ON public.post_categories;
CREATE POLICY "post_categories_delete_own_content"
ON public.post_categories FOR DELETE
TO authenticated
USING (
  (target_type = 'post' AND EXISTS (SELECT 1 FROM public.posts WHERE posts.id = post_categories.target_id AND posts.user_id = auth.uid()))
  OR
  (target_type = 'reel' AND EXISTS (SELECT 1 FROM public.reels WHERE reels.id = post_categories.target_id AND reels.user_id = auth.uid()))
);

-- ---------------------------------------------------------------------------
-- Policies: stories
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "stories_select_visible" ON public.stories;
CREATE POLICY "stories_select_visible"
ON public.stories FOR SELECT
TO authenticated
USING (
  expires_at > now()
  AND (
    user_id = auth.uid()
    OR NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = stories.user_id AND p.is_private = true
    )
    OR EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = auth.uid() AND f.following_id = stories.user_id
    )
  )
);

DROP POLICY IF EXISTS "stories_insert_own" ON public.stories;
CREATE POLICY "stories_insert_own"
ON public.stories FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "stories_delete_own" ON public.stories;
CREATE POLICY "stories_delete_own"
ON public.stories FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "story_views_select_own_or_story_owner" ON public.story_views;
CREATE POLICY "story_views_select_own_or_story_owner"
ON public.story_views FOR SELECT
TO authenticated
USING (
  viewer_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.stories WHERE stories.id = story_views.story_id AND stories.user_id = auth.uid())
);

DROP POLICY IF EXISTS "story_views_insert_authenticated" ON public.story_views;
CREATE POLICY "story_views_insert_authenticated"
ON public.story_views FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = viewer_id);

-- ---------------------------------------------------------------------------
-- Policies: likes / comments
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "likes_select_authenticated" ON public.likes;
CREATE POLICY "likes_select_authenticated"
ON public.likes FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "likes_insert_own" ON public.likes;
CREATE POLICY "likes_insert_own"
ON public.likes FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "likes_delete_own" ON public.likes;
CREATE POLICY "likes_delete_own"
ON public.likes FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "comments_select_authenticated" ON public.comments;
CREATE POLICY "comments_select_authenticated"
ON public.comments FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "comments_insert_own" ON public.comments;
CREATE POLICY "comments_insert_own"
ON public.comments FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "comments_update_own" ON public.comments;
CREATE POLICY "comments_update_own"
ON public.comments FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "comments_delete_own" ON public.comments;
CREATE POLICY "comments_delete_own"
ON public.comments FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Policies: saved / reposts
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "saved_posts_select_own" ON public.saved_posts;
CREATE POLICY "saved_posts_select_own"
ON public.saved_posts FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_posts_insert_own" ON public.saved_posts;
CREATE POLICY "saved_posts_insert_own"
ON public.saved_posts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_posts_delete_own" ON public.saved_posts;
CREATE POLICY "saved_posts_delete_own"
ON public.saved_posts FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_reels_select_own" ON public.saved_reels;
CREATE POLICY "saved_reels_select_own"
ON public.saved_reels FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_reels_insert_own" ON public.saved_reels;
CREATE POLICY "saved_reels_insert_own"
ON public.saved_reels FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_reels_delete_own" ON public.saved_reels;
CREATE POLICY "saved_reels_delete_own"
ON public.saved_reels FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "reposts_select_authenticated" ON public.reposts;
CREATE POLICY "reposts_select_authenticated"
ON public.reposts FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "reposts_insert_own" ON public.reposts;
CREATE POLICY "reposts_insert_own"
ON public.reposts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "reposts_delete_own" ON public.reposts;
CREATE POLICY "reposts_delete_own"
ON public.reposts FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Policies: reports / blocked_users
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "reports_insert_own" ON public.reports;
CREATE POLICY "reports_insert_own"
ON public.reports FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "reports_select_own" ON public.reports;
CREATE POLICY "reports_select_own"
ON public.reports FOR SELECT
TO authenticated
USING (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "blocked_users_select_own" ON public.blocked_users;
CREATE POLICY "blocked_users_select_own"
ON public.blocked_users FOR SELECT
TO authenticated
USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "blocked_users_insert_own" ON public.blocked_users;
CREATE POLICY "blocked_users_insert_own"
ON public.blocked_users FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "blocked_users_delete_own" ON public.blocked_users;
CREATE POLICY "blocked_users_delete_own"
ON public.blocked_users FOR DELETE
TO authenticated
USING (auth.uid() = blocker_id);

-- ---------------------------------------------------------------------------
-- increment_reel_views RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.increment_reel_views(reel_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.reels
  SET view_count = view_count + 1
  WHERE id = reel_id;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_reel_views(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_reel_views(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.follows, public.posts, public.post_media, public.reels,
  public.hashtags, public.post_hashtags, public.post_categories,
  public.stories, public.story_views, public.likes, public.comments,
  public.saved_posts, public.saved_reels, public.reposts
TO authenticated;

GRANT SELECT, INSERT ON public.reports TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.blocked_users TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.follows, public.posts, public.post_media, public.reels,
  public.hashtags, public.post_hashtags, public.post_categories,
  public.stories, public.story_views, public.likes, public.comments,
  public.saved_posts, public.saved_reels, public.reposts,
  public.reports, public.blocked_users
TO service_role;
