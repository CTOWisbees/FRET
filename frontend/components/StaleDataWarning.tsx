import { useState } from 'react';

// Shown above saved data when the reload failed. It slides in so the change is noticed,
// and says so while retrying, because a second failure otherwise looks like a dead button.
export default function StaleDataWarning({ onRetry }: { onRetry: () => Promise<unknown> }) {
  const [retrying, setRetrying] = useState(false);

  const retry = async () => {
    setRetrying(true);
    try {
      // a refused connection fails within milliseconds; keep the label up long enough to be seen
      await Promise.all([onRetry(), new Promise((done) => setTimeout(done, 600))]);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 py-1 pl-4 pr-2 text-sm font-semibold text-[var(--text)] transition duration-200 ease-out starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none">
      <span className="py-2">Couldn’t load the latest data, so what you see may be old.</span>
      <button
        type="button"
        onClick={retry}
        disabled={retrying}
        className="-ml-3 min-h-11 rounded-lg px-3 sm:ml-0 font-bold underline underline-offset-4 transition-colors hover:bg-amber-500/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:no-underline disabled:opacity-60"
      >
        {retrying ? 'Trying again…' : 'Try again'}
      </button>
    </div>
  );
}
