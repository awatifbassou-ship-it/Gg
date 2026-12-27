import { SignedFile, SignedImage, SignedVideo } from './SignedMedia';

export default function ChatAttachment({ path, type }: { path: string; type: string }) {
  if (type === 'file') return <SignedFile path={path} label={`📎 ${path.split('.').pop()?.toUpperCase() ?? ''}`} />;
  return type === 'video'
    ? <SignedVideo path={path} controls preload="metadata" className="mb-1 max-h-60 rounded" />
    : <SignedImage path={path} alt="" loading="lazy" className="mb-1 max-h-60 rounded" />;
}
