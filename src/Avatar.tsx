import { User as UserIcon } from 'lucide-react';

interface Props {
  url?: string | null;
  alt: string;
  size?: number;
  className?: string;
}

export default function Avatar({ url, alt, size = 40, className = '' }: Props) {
  if (!url) {
    return (
      <div
        className={`flex items-center justify-center rounded-full bg-neutral-200 text-neutral-500 ${className}`}
        style={{ width: size, height: size }}
      >
        <UserIcon size={size * 0.55} />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className={`rounded-full object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
