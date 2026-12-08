import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition duration-200 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-amber text-forest hover:bg-[#f0c56d]',
        forest: 'bg-forest text-white hover:bg-[#1b4638]',
        outline: 'border border-forest/30 bg-card/80 text-ink hover:border-forest hover:bg-card',
        ghost: 'text-ink hover:bg-forest/5',
      },
      size: {
        default: 'min-h-11',
        sm: 'min-h-9 px-4 text-[0.82rem]',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export function Button({ className, variant, size, ...props }) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
