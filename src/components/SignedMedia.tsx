import { useEffect, useRef, useState, type ImgHTMLAttributes, type MouseEvent, type VideoHTMLAttributes } from 'react';
import { signedMediaUrl } from '../lib/media';

/** Signs a stored reference, and signs again (at most twice) if loading fails, e.g. after expiry. */
function useSigned(stored: string) {
  const [url, setUrl] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const lastRetry = useRef(0);
  useEffect(() => {
    let active = true;
    setUnavailable(false);
    void signedMediaUrl(stored)
      .catch(() => undefined)
      .then((u) => { if (active) { setUrl(u); setUnavailable(!u); } });
    return () => { active = false; };
  }, [stored, attempt]);
  function retry() {
    // Allow another round of retries once a minute has passed.
    const now = Date.now();
    if (now - lastRetry.current > 60_000) { lastRetry.current = now; setAttempt((n) => n + 1); }
  }
  return { url, retry, unavailable };
}

export function SignedImage({ path, ...props }: ImgHTMLAttributes<HTMLImageElement> & { path: string }) {
  const { url, retry } = useSigned(path);
  return <img {...props} src={url} onError={retry} />;
}

export function SignedVideo({ path, onLoadedData, onError, onUnavailable, ...props }: VideoHTMLAttributes<HTMLVideoElement> & { path: string; onUnavailable?: () => void }) {
  const { url, retry, unavailable } = useSigned(path);
  // A link that cannot be signed never fires the video's own error event.
  const report = useRef(onUnavailable);
  report.current = onUnavailable;
  useEffect(() => { if (unavailable) report.current?.(); }, [unavailable]);
  const resumeAt = useRef(0);
  return (
    <video
      {...props}
      src={url}
      onError={(e) => { resumeAt.current = e.currentTarget.currentTime || resumeAt.current; retry(); onError?.(e); }}
      onLoadedData={(e) => {
        if (resumeAt.current) { e.currentTarget.currentTime = resumeAt.current; resumeAt.current = 0; }
        onLoadedData?.(e);
      }}
    />
  );
}

export function SignedFile({ path, label }: { path: string; label: string }) {
  const { url } = useSigned(path);
  // Sign again on click: the link rendered earlier may have expired.
  async function open(e: MouseEvent) {
    e.preventDefault();
    const tab = window.open('', '_blank');
    const fresh = await signedMediaUrl(path);
    if (tab && fresh) { tab.opener = null; tab.location.href = fresh; }
    else tab?.close();
  }
  return <a href={url} onClick={open} className="mb-1 block underline">{label}</a>;
}
