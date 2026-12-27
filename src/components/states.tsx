import Spinner from './Spinner';

interface Props {
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({ message, onRetry, retryLabel }: Props) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center text-neutral-600">
      <p>{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="rounded-full border border-neutral-300 px-4 py-1.5 text-sm hover:bg-neutral-100"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingState({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-neutral-500">
      <Spinner />
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return <p className="py-10 text-center text-neutral-500">{message}</p>;
}
