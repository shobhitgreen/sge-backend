import { useId } from 'react';
import { cn } from '@/lib/utils';

/** The look of every text box, select and textarea, so raw controls in row editors match `Field`. */
export const controlClass = 'min-h-11 min-w-0 rounded border border-border-strong bg-panel px-3 text-base outline-none transition-colors hover:border-ink focus:border-cylinder focus:ring-2 focus:ring-ochre/50 aria-invalid:border-signal';

/** A labelled text input, or a textarea when `multiline` is set, with an optional hint and its error message. */
export function Field({ label, hint, error, className, multiline = false, ...props }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const Control = multiline ? 'textarea' : 'input';
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <Control
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(controlClass, 'w-full', multiline && 'min-h-28 py-2.5', className)}
        {...props}
      />
      {hint && <p id={hintId} className="text-sm text-muted">{hint}</p>}
      {error && <p id={errorId} className="text-sm font-medium text-signal">{error}</p>}
    </div>
  );
}
