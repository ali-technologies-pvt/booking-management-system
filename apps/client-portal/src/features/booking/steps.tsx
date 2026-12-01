/** Where the client is in the three booking steps. */
export const Steps = ({ current }: { current: 1 | 2 | 3 }) => (
  <ol className="flex items-center gap-2 text-[13px] font-semibold">
    {['Time', 'Your details', 'Done'].map((label, i) => {
      const step = i + 1;
      const state = step < current ? 'done' : step === current ? 'now' : 'next';
      return (
        <li key={label} className="flex items-center gap-2">
          <span
            className={`grid size-6 place-items-center rounded-full text-xs ${
              state === 'next' ? 'bg-surface-muted text-ink-faint' : 'bg-brand text-on-brand'
            }`}
          >
            {step}
          </span>
          <span className={state === 'next' ? 'text-ink-faint' : 'text-ink'}>{label}</span>
          {step < 3 ? <span className="mx-1 h-px w-6 bg-line" aria-hidden /> : null}
        </li>
      );
    })}
  </ol>
);
