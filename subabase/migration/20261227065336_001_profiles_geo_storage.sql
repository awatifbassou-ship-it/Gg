/*
# Phase 1 foundation: profiles, geography, tourism categories, storage

1. New Tables
- `profiles`: one row per user account. Keyed to auth.users(id). Holds username,
  display name, bio, location, avatar/cover URLs, and a private-account switch.
- `countries`: the 22 Arab countries plus a extensible world list. Trilingual names
  (English, Arabic, French) and an ISO code.
- `cities`: cities belonging to countries, trilingual names, optional coordinates.
- `tourism_categories`: the 10 tourism content categories, trilingual, slug-keyed.

2. Functions & Triggers
- `handle_new_user()`: automatically creates a `profiles` row whenever a new auth
  user is created, deriving a unique username from signup metadata or the email.

3. Security
- RLS enabled on all four tables.
- `profiles`: every signed-in user can read all profiles (needed for search and
  social features); users can update/insert only their own row. Username uniqueness
  is enforced by a UNIQUE constraint.
- `countries`, `cities`, `tourism_categories`: read-only reference data for
  signed-in users; writes are not granted to client roles.
- Storage buckets `avatars` and `media` (public read): uploads restricted to the
  owner's own folder, named by user id.
- Explicit grants to `authenticated` and `service_role` on all tables.
*/

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_\.]{3,30}$'),
  full_name text,
  bio text CHECK (char_length(bio) <= 1000),
  location text,
  avatar_url text,
  cover_url text,
  website text,
  is_private boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS profiles_username_idx ON public.profiles (username);
CREATE INDEX IF NOT EXISTS profiles_full_name_idx ON public.profiles (full_name);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
ON public.profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own"
ON public.profiles FOR DELETE
TO authenticated
USING (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- Auto-create profile on signup
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_username text;
  candidate text;
  suffix int := 0;
BEGIN
  base_username := lower(coalesce(
    new.raw_user_meta_data->>'username',
    split_part(new.email, '@', 1)
  ));
  base_username := regexp_replace(base_username, '[^a-z0-9_\.]', '_', 'g');
  IF char_length(base_username) < 3 THEN
    base_username := base_username || '_user';
  END IF;
  base_username := left(base_username, 24);

  candidate := base_username;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = candidate) LOOP
    suffix := suffix + 1;
    candidate := base_username || suffix::text;
  END LOOP;

  INSERT INTO public.profiles (id, username, full_name)
  VALUES (
    new.id,
    candidate,
    coalesce(new.raw_user_meta_data->>'full_name', '')
  );
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated;

-- ---------------------------------------------------------------------------
-- Countries
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.countries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  name_fr text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "countries_select_authenticated" ON public.countries;
CREATE POLICY "countries_select_authenticated"
ON public.countries FOR SELECT
TO authenticated
USING (true);

-- ---------------------------------------------------------------------------
-- Cities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id uuid NOT NULL REFERENCES public.countries(id) ON DELETE CASCADE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  name_fr text NOT NULL,
  lat double precision,
  lng double precision,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cities_country_idx ON public.cities (country_id);

ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cities_select_authenticated" ON public.cities;
CREATE POLICY "cities_select_authenticated"
ON public.cities FOR SELECT
TO authenticated
USING (true);

-- ---------------------------------------------------------------------------
-- Tourism categories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tourism_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  name_fr text NOT NULL,
  sort_order int NOT NULL DEFAULT 0
);

ALTER TABLE public.tourism_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tourism_categories_select_authenticated" ON public.tourism_categories;
CREATE POLICY "tourism_categories_select_authenticated"
ON public.tourism_categories FOR SELECT
TO authenticated
USING (true);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.profiles, public.countries, public.cities, public.tourism_categories TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.countries, public.cities, public.tourism_categories TO service_role;

-- ---------------------------------------------------------------------------
-- Storage buckets
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true), ('media', 'media', true), ('covers', 'covers', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storage_public_read" ON storage.objects;
CREATE POLICY "storage_public_read"
ON storage.objects FOR SELECT
TO authenticated, anon
USING (bucket_id IN ('avatars', 'media', 'covers'));

DROP POLICY IF EXISTS "storage_authenticated_upload_own_folder" ON storage.objects;
CREATE POLICY "storage_authenticated_upload_own_folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id IN ('avatars', 'media', 'covers')
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "storage_owner_update" ON storage.objects;
CREATE POLICY "storage_owner_update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id IN ('avatars', 'media', 'covers')
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "storage_owner_delete" ON storage.objects;
CREATE POLICY "storage_owner_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id IN ('avatars', 'media', 'covers')
  AND (storage.foldername(name))[1] = auth.uid()::text
);
