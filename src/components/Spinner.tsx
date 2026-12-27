export default function Spinner({ className = '' }: { className?: string }) {
  return (
    <div
      className={`h-6 w-6 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-700 ${className}`}
      role="status"
      aria-label="loading"
    />
  );
}
