import { supabase } from './supabase';
import type { Profile } from './types';

/** Columns every signed-in user may select. Private details come from profile_details(). */
export const PUBLIC_PROFILE = 'id, username, full_name, avatar_url, is_private, created_at, updated_at';

export async function fetchProfile(column: 'id' | 'username', value: string) {
  const { data, error } = await supabase.from('profiles').select(PUBLIC_PROFILE).eq(column, value).maybeSingle();
  if (error || !data) return { data: null, error };
  const basic = data as unknown as Profile;
  const details = await supabase.rpc('profile_details', { target: basic.id });
  if (details.error) return { data: null, error: details.error };
  const row = (details.data as Partial<Profile>[] | null)?.[0];
  return { data: { bio: null, location: null, website: null, cover_url: null, ...basic, ...row } as Profile, error: null };
}
