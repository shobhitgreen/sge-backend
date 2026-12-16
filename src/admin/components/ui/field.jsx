import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { cn } from '@/lib/utils';

/** The look of every text box, select and textarea, so raw controls in row editors match `Field`. */
export const controlClass = 'admin-form-control min-h-11 min-w-0 border border-border-strong bg-panel px-3 text-base outline-none transition-colors hover:border-ink focus:border-cylinder focus:ring-2 focus:ring-ochre/50 aria-invalid:border-signal';

/** A labelled text input, or a textarea when `multiline` is set, with an optional hint and its error message. */
export function Field({ label, hint, error, className, multiline = false, type, passwordToggle = false, ...props }) {
  const id = useId();
  const input = useRef(null);
  const [shown, setShown] = useState(false);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const Control = multiline ? 'textarea' : 'input';
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  const canToggle = passwordToggle && type === 'password' && !multiline;
  const Icon = shown ? EyeOff : Eye;

  useEffect(() => {
    const form = canToggle && input.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener('reset', hide);
    return () => form.removeEventListener('reset', hide);
  }, [canToggle]);

  const control = (
    <Control
      id={id}
      ref={canToggle ? input : undefined}
      type={canToggle && shown ? 'text' : type}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className={cn(controlClass, 'w-full', multiline && 'min-h-28 py-2.5', canToggle && 'pr-12', className)}
      {...props}
    />
  );

  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      {canToggle ? (
        <div className="relative">
          {control}
          <Button
            type="button"
            variant="ghost"
            className="absolute inset-y-0 right-0 w-11 px-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cylinder"
            aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            aria-controls={id}
            disabled={props.disabled}
            onClick={() => setShown((visible) => !visible)}
          >
            <Icon size={18} aria-hidden="true" />
          </Button>
        </div>
      ) : control}
      {hint && <p id={hintId} className="text-sm text-muted">{hint}</p>}
      {error && <p id={errorId} className="text-sm font-medium text-signal">{error}</p>}
    </div>
  );
}
