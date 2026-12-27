/*
# Phase 1 travel passport and accessibility schema

1. New Tables
- `travel_passports`: one row per user, storing their passport visibility.
- `visited_destinations`: user-declared visits to cities or countries. A `status`
  column separates user-declared visits from verified ones (no verification
  method is implemented yet, so status is always 'declared'). A separate
  `saved_destinations` table keeps saved places distinct from visits — saving or
  viewing a post never counts as a visit.
- `accessibility_info`: user-provided accessibility details for a city. Nullable
  booleans (NULL = unknown) so the platform never claims accessibility without
  reliable information. Free-text notes and an information source field.

2. Security
- RLS on all tables. Passport, visits and saved destinations are owner-scoped.
- accessibility_info: readable by all authenticated users (it is reference info
  shown on place pages), writable by any signed-in user who adds info; rows can
  only be updated by their creator. This is community-contributed data and the
  source field makes provenance explicit.
- Grants to authenticated + service_role.
*/

-- ---------------------------------------------------------------------------
-- travel_passports
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.travel_passports (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.travel_passports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "travel_passports_select_own_or_public" ON public.travel_passports;
CREATE POLICY "travel_passports_select_own_or_public"
ON public.travel_passports FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR is_public = true
);

DROP POLICY IF EXISTS "travel_passports_insert_own" ON public.travel_passports;
CREATE POLICY "travel_passports_insert_own"
ON public.travel_passports FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "travel_passports_update_own" ON public.travel_passports;
CREATE POLICY "travel_passports_update_own"
ON public.travel_passports FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- visited_destinations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.visited_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  country_id uuid REFERENCES public.countries(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'declared' CHECK (status IN ('declared', 'verified')),
  visited_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (city_id IS NOT NULL OR country_id IS NOT NULL),
  UNIQUE (user_id, city_id),
  UNIQUE (user_id, country_id)
);

CREATE INDEX IF NOT EXISTS visited_dest_user_idx ON public.visited_destinations (user_id);

ALTER TABLE public.visited_destinations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "visited_dest_select_own_or_public_passport" ON public.visited_destinations;
CREATE POLICY "visited_dest_select_own_or_public_passport"
ON public.visited_destinations FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.travel_passports tp
    WHERE tp.user_id = visited_destinations.user_id AND tp.is_public = true
  )
);

DROP POLICY IF EXISTS "visited_dest_insert_own" ON public.visited_destinations;
CREATE POLICY "visited_dest_insert_own"
ON public.visited_destinations FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id AND status = 'declared');

DROP POLICY IF EXISTS "visited_dest_delete_own" ON public.visited_destinations;
CREATE POLICY "visited_dest_delete_own"
ON public.visited_destinations FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- saved_destinations (distinct from visits)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saved_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  country_id uuid REFERENCES public.countries(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (city_id IS NOT NULL OR country_id IS NOT NULL),
  UNIQUE (user_id, city_id),
  UNIQUE (user_id, country_id)
);

ALTER TABLE public.saved_destinations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "saved_dest_select_own" ON public.saved_destinations;
CREATE POLICY "saved_dest_select_own"
ON public.saved_destinations FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_dest_insert_own" ON public.saved_destinations;
CREATE POLICY "saved_dest_insert_own"
ON public.saved_destinations FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "saved_dest_delete_own" ON public.saved_destinations;
CREATE POLICY "saved_dest_delete_own"
ON public.saved_destinations FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- accessibility_info
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.accessibility_info (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id uuid NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  accessible_entrance boolean,
  ramps boolean,
  elevator boolean,
  accessible_bathroom boolean,
  accessible_transport boolean,
  notes text CHECK (char_length(notes) <= 1000),
  source text NOT NULL DEFAULT 'community' CHECK (source IN ('community', 'official', 'venue')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS accessibility_city_idx ON public.accessibility_info (city_id);

ALTER TABLE public.accessibility_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "accessibility_select_authenticated" ON public.accessibility_info;
CREATE POLICY "accessibility_select_authenticated"
ON public.accessibility_info FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "accessibility_insert_own" ON public.accessibility_info;
CREATE POLICY "accessibility_insert_own"
ON public.accessibility_info FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "accessibility_update_own" ON public.accessibility_info;
CREATE POLICY "accessibility_update_own"
ON public.accessibility_info FOR UPDATE
TO authenticated
USING (auth.uid() = created_by)
WITH CHECK (auth.uid() = created_by);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON public.travel_passports TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.visited_destinations, public.saved_destinations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.accessibility_info TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.travel_passports, public.visited_destinations, public.saved_destinations, public.accessibility_info
TO service_role;
