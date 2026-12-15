import { cn } from '@/lib/utils';

/** What each tone means wherever it appears: on the website, waiting to be published, not shown, or a problem. */
export const toneColours = {
  live: 'bg-cylinder',
  waiting: 'bg-ochre',
  idle: 'bg-idle',
  signal: 'bg-signal',
};

/** A coloured dot with a short label, such as "Published" or "Out of stock". */
export function StateLabel({ tone, className, children }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-background px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
      tone === 'live' && 'bg-cylinder-wash', tone === 'signal' && 'bg-signal-wash text-signal', tone === 'waiting' && 'bg-ochre-wash text-ochre-ink', className)}>
      <span className={cn('size-2 shrink-0 rounded-full', toneColours[tone])} aria-hidden="true" />
      {children}
    </span>
  );
}
