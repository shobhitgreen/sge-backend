import { forwardRef } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'admin-action inline-flex items-center justify-center gap-2 whitespace-nowrap px-4 text-sm font-semibold transition-[color,background-color,border-color,outline-color,box-shadow] duration-(--admin-duration-feedback) disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        primary: 'bg-cylinder text-white hover:bg-cylinder-deep',
        secondary: 'border border-border-strong bg-panel text-ink hover:border-ink',
        ghost: 'text-ink hover:bg-ink/6',
        danger: 'text-signal hover:bg-signal-wash',
      },
      size: {
        default: 'min-h-11',
        sm: 'min-h-9 px-3',
        icon: 'size-9 px-0',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'default' },
  },
);

export const Button = forwardRef(function Button({ className, variant, size, ...props }, ref) {
  return <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
