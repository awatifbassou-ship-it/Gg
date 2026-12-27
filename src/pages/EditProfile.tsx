import { SignedImage } from '../components/SignedMedia';
import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { uploadToBucket } from '@/lib/media';
import Spinner from '@/components/Spinner';

export default function EditProfile() {
  const { t } = useI18n();
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [location, setLocation] = useState(profile?.location ?? '');
  const [website, setWebsite] = useState(profile?.website ?? '');
  const [isPrivate, setIsPrivate] = useState(profile?.is_private ?? false);
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url);
  const [coverUrl, setCoverUrl] = useState(profile?.cover_url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadImage(file: File, bucket: 'avatars' | 'covers') {
    setError(null);
    try {
      const url = await uploadToBucket(file, bucket);
      if (bucket === 'avatars') setAvatarUrl(url);
      else setCoverUrl(url);
    } catch (err) {
      console.error(err);
      setError(t('invalidFile'));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error: err } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        bio,
        location,
        website,
        is_private: isPrivate,
        avatar_url: avatarUrl,
        cover_url: coverUrl,
      })
      .eq('id', profile!.id);
    setBusy(false);
    if (err) {
      setError(t('errGeneric'));
      return;
    }
    await refreshProfile();
    navigate(`/u/${profile!.username}`);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-xl font-bold">{t('editProfile')}</h1>

      <div className="flex items-center gap-4">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
        ) : (
          <div className="h-16 w-16 rounded-full bg-neutral-200" />
        )}
        <label className="cursor-pointer text-sm font-semibold text-blue-600 hover:underline">
          {t('changeAvatar')}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadImage(f, 'avatars');
            }}
          />
        </label>
      </div>

      <div className="flex items-center gap-4">
        {coverUrl ? (
          <SignedImage path={coverUrl} alt="" className="h-16 w-28 rounded object-cover" />
        ) : (
          <div className="h-16 w-28 rounded bg-neutral-200" />
        )}
        <label className="cursor-pointer text-sm font-semibold text-blue-600 hover:underline">
          {t('changeCover')}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadImage(f, 'covers');
            }}
          />
        </label>
      </div>

      <input
        type="text"
        placeholder={t('fullName')}
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        className="w-full rounded border border-neutral-300 px-3 py-2"
      />
      <textarea
        placeholder={t('bio')}
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        rows={3}
        maxLength={1000}
        className="w-full rounded border border-neutral-300 px-3 py-2"
      />
      <input
        type="text"
        placeholder={t('location')}
        value={location}
        onChange={(e) => setLocation(e.target.value)}
        className="w-full rounded border border-neutral-300 px-3 py-2"
      />
      <input
        type="url"
        placeholder={t('website')}
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="w-full rounded border border-neutral-300 px-3 py-2"
      />

      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={isPrivate}
          onChange={(e) => setIsPrivate(e.target.checked)}
        />
        <span>
          <span className="block text-sm font-semibold">{t('privateAccount')}</span>
          <span className="block text-xs text-neutral-500">{t('privateAccountDesc')}</span>
        </span>
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="flex items-center gap-2 rounded bg-neutral-900 px-6 py-2 text-white disabled:opacity-50"
      >
        {busy && <Spinner className="h-4 w-4 border-white/40 border-t-white" />}
        {t('save')}
      </button>
    </form>
  );
}
