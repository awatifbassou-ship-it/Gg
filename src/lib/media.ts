import { supabase } from './supabase';

const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const POST_TYPES: Record<string, string> = {
  ...IMAGE_TYPES, 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
};

/** Mirrors the bucket limits set in migration 005. Returns the file extension, or null if not allowed. */
export function allowedUpload(file: File, bucket: 'avatars' | 'covers' | 'media'): string | null {
  const ext = (bucket === 'media' ? POST_TYPES : IMAGE_TYPES)[file.type];
  const max = (bucket === 'media' ? 50 : 5) * 1024 * 1024;
  return ext && file.size > 0 && file.size <= max ? ext : null;
}

export async function uploadToBucket(file: File, bucket: 'avatars' | 'covers' | 'media'): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('not signed in');

  const ext = allowedUpload(file, bucket);
  if (!ext) throw new Error('file type or size not allowed');
  const path = `${userData.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw error;

  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

const CHAT_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;
const CHAT_ATTACHMENT_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
};

export async function uploadChatAttachment(file: File, conversationId: string): Promise<string> {
  if (!CHAT_ATTACHMENT_TYPES[file.type]) {
    throw new Error('Unsupported attachment type. Use an image, supported video, PDF, or text file.');
  }
  if (file.size === 0 || file.size > CHAT_ATTACHMENT_MAX_BYTES) {
    throw new Error('Attachment must be non-empty and no larger than 50 MB.');
  }

  const { data, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!data.user) throw new Error('not signed in');

  // Use an extension derived from the validated MIME type, never the user-supplied filename.
  const path = `${conversationId}/${data.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${CHAT_ATTACHMENT_TYPES[file.type]}`;
  const { error } = await supabase.storage.from('chat-media').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  return path;
}

/** Which private bucket object a stored reference points to, or null if it needs no signing. */
export function mediaRef(stored: string): { bucket: string; path: string } | null {
  if (!stored.startsWith('http')) return { bucket: 'chat-media', path: stored };
  const match = stored.match(/\/object\/public\/(media|covers)\/(.+)$/);
  return match ? { bucket: match[1], path: match[2] } : null;
}

export async function signedMediaUrl(stored: string): Promise<string | undefined> {
  const ref = mediaRef(stored);
  if (!ref) return stored;
  const { data, error } = await supabase.storage.from(ref.bucket).createSignedUrl(ref.path, 900);
  if (error) console.error(error.message);
  return data?.signedUrl;
}

/** Best-effort removal of the caller's own uploads. Returns false if anything could not be removed. */
export async function removeUploads(stored: string[]): Promise<boolean> {
  let ok = true;
  for (const ref of stored.map(mediaRef)) {
    if (!ref) continue;
    const { error } = await supabase.storage.from(ref.bucket).remove([ref.path]);
    if (error) { console.error(error.message); ok = false; }
  }
  return ok;
}
