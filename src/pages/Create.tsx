import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import { allowedUpload, removeUploads, uploadToBucket } from '@/lib/media';
import Spinner from '@/components/Spinner';
import type { Country, City, TourismCategory } from '@/lib/types';

/** Duration in seconds, or 0 if this browser cannot read it. */
function videoSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (n: number) => { URL.revokeObjectURL(url); resolve(n); };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : 0);
    video.onerror = () => done(0);
    video.src = url;
  });
}

export default function Create() {
  const { t, countryName, cityName } = useI18n();
  const navigate = useNavigate();

  const [caption, setCaption] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [isVideo, setIsVideo] = useState(false);
  const [mode, setMode] = useState<'post' | 'reel'>('post');
  const [countries, setCountries] = useState<Country[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [categories, setCategories] = useState<TourismCategory[]>([]);
  const [countryId, setCountryId] = useState('');
  const [cityId, setCityId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [c, cat] = await Promise.all([
        supabase.from('countries').select('*').order('name_en'),
        supabase.from('tourism_categories').select('*').order('sort_order'),
      ]);
      setCountries((c.data ?? []) as Country[]);
      setCategories((cat.data ?? []) as TourismCategory[]);
    })();
  }, []);

  useEffect(() => {
    if (!countryId) {
      setCities([]);
      return;
    }
    supabase
      .from('cities')
      .select('*')
      .eq('country_id', countryId)
      .order('name_en')
      .then(({ data }) => setCities((data ?? []) as City[]));
  }, [countryId]);

  function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const arr = Array.from(files);
    const video = arr.find((f) => f.type.startsWith('video/'));
    if (video) {
      setIsVideo(true);
      setFiles([video]);
    } else {
      setIsVideo(false);
      setFiles(arr.slice(0, 10));
    }
  }

  function extractHashtags(text: string): string[] {
    return Array.from(
      new Set((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((s) => s.slice(1).toLowerCase()))
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!files.length && !caption.trim()) return;
    setError(null);
    if (files.some((f) => !allowedUpload(f, 'media'))) {
      setError(t('invalidFile'));
      return;
    }
    setBusy(true);
    for (const f of files) {
      if (f.type.startsWith('video/') && (await videoSeconds(f)) > 180) {
        setError(t('videoTooLong'));
        setBusy(false);
        return;
      }
    }

    try {
      const chosen = mode === 'reel' ? files.filter((f) => f.type.startsWith('video/')).slice(0, 1) : files;
      if (mode === 'reel' && !chosen.length) throw new Error('a video is required');
      const media: { path: string; type: 'image' | 'video' }[] = [];
      const cleanup = () => removeUploads(media.map((m) => m.path));
      try {
        for (const file of chosen) {
          media.push({ path: await uploadToBucket(file, 'media'), type: file.type.startsWith('video/') ? 'video' : 'image' });
        }
      } catch (uploadErr) {
        await cleanup();
        throw uploadErr;
      }
      const city = cities.find((c) => c.id === cityId);
      const { error: pubErr } = await supabase.rpc('publish', {
        kind: mode === 'reel' ? 'reel' : 'post',
        caption,
        media,
        tags: [...new Set(extractHashtags(caption))],
        category: categoryId || null,
        country: mode === 'reel' ? null : countryId || null,
        city: mode === 'reel' ? null : cityId || null,
        label: mode !== 'reel' && city ? cityName(city) : null,
      });
      if (pubErr) {
        // Only clean up when the database definitely rejected the publish.
        if (pubErr.code) await cleanup();
        throw pubErr;
      }
      navigate(mode === 'reel' ? '/reels' : '/');
    } catch (err) {
      console.error(err);
      setError(t('errGeneric'));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-xl font-bold">{t('newPost')}</h1>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('post');
            setIsVideo(false);
            setFiles([]);
          }}
          className={`rounded-full px-4 py-1.5 text-sm ${mode === 'post' ? 'bg-neutral-900 text-white' : 'border border-neutral-300'}`}
        >
          {t('newPost')}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('reel');
            setFiles([]);
          }}
          className={`rounded-full px-4 py-1.5 text-sm ${mode === 'reel' ? 'bg-neutral-900 text-white' : 'border border-neutral-300'}`}
        >
          {t('reels')}
        </button>
      </div>

      <textarea
        placeholder={t('whatsHappening')}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        rows={3}
        maxLength={2200}
        className="w-full rounded border border-neutral-300 px-3 py-2"
      />
      <p className="text-xs text-neutral-500">{t('hashtagsHint')}</p>

      <div className="flex gap-4">
        {(mode === 'post' ? ['image', 'video'] : ['video']).map((kind) => (
          <label key={kind} className="flex cursor-pointer items-center gap-2 py-2 text-sm font-semibold text-blue-600">
            {kind === 'video' ? t('addVideo') : t('addPhotos')}
            <input
              type="file"
              multiple={kind === 'image'}
              accept={kind === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp,image/gif'}
              onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }}
              className="hidden"
            />
          </label>
        ))}
      </div>
      {files.length > 0 && <p className="text-xs text-neutral-600">{files.map((f) => f.name).join(', ')}</p>}

      <div className="grid grid-cols-2 gap-2">
        <select
          value={countryId}
          onChange={(e) => {
            setCountryId(e.target.value);
            setCityId('');
          }}
          className="rounded border border-neutral-300 px-2 py-2 text-sm"
        >
          <option value="">{t('selectCountry')}</option>
          {countries.map((c) => (
            <option key={c.id} value={c.id}>
              {countryName(c)}
            </option>
          ))}
        </select>
        <select
          value={cityId}
          onChange={(e) => setCityId(e.target.value)}
          disabled={!countryId}
          className="rounded border border-neutral-300 px-2 py-2 text-sm disabled:opacity-50"
        >
          <option value="">{t('selectCity')}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {cityName(c)}
            </option>
          ))}
        </select>
      </div>

      <select
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
        className="w-full rounded border border-neutral-300 px-2 py-2 text-sm"
      >
        <option value="">{t('category')}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {countryName(c)}
          </option>
        ))}
      </select>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="flex items-center gap-2 rounded bg-neutral-900 px-6 py-2 text-white disabled:opacity-50"
      >
        {busy && <Spinner className="h-4 w-4 border-white/40 border-t-white" />}
        {busy ? t('publishing') : t('publish')}
      </button>
    </form>
  );
}
