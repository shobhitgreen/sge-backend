import { ImageIcon } from 'lucide-react';
import { toneColours } from '@/components/ui/state.jsx';
import { cn } from '@/lib/utils';

/** The panel that holds a list of `ItemRow`s. */
export function ItemList({ label, children }) {
  return <ol aria-label={label} className="divide-y divide-border rounded-md border border-border bg-panel">{children}</ol>;
}

/**
 * One item in a list: a coloured edge for its state, an optional picture, its name and details, its state, and
 * its actions. `children` go full width underneath, such as a Product's Pack sizes.
 * @param {{
 *   tone: keyof typeof toneColours,
 *   media?: import('react').ReactNode,
 *   title: import('react').ReactNode,
 *   details?: import('react').ReactNode,
 *   state?: import('react').ReactNode,
 *   actions?: import('react').ReactNode,
 *   children?: import('react').ReactNode,
 * }} props
 */
export function ItemRow({ tone, media, title, details, state, actions, children }) {
  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-3 py-3 pr-3 pl-6 sm:pr-4">
      <span className={cn('absolute top-3 bottom-3 left-2.5 w-1.5 rounded-full', toneColours[tone])} aria-hidden="true" />
      {media}
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-semibold break-words">{title}</p>
        {details && <div className="mt-0.5 text-sm break-words text-muted">{details}</div>}
      </div>
      {state && <div className="grid gap-1 sm:w-44">{state}</div>}
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {children && <div className="basis-full">{children}</div>}
    </li>
  );
}

/** A list thumbnail, or a placeholder when the item has no picture. `round` suits photos of people. */
export function Thumbnail({ image, round = false, fallback }) {
  const shape = round ? 'size-12 rounded-full' : 'h-12 w-16 rounded';
  if (image) return <img src={image.sizes.small.url} alt="" className={cn(shape, 'shrink-0 bg-background object-cover')} />;
  return (
    <span className={cn(shape, 'grid shrink-0 place-items-center bg-background text-sm font-semibold text-muted')} aria-hidden="true">
      {fallback ?? <ImageIcon className="size-5" />}
    </span>
  );
}
