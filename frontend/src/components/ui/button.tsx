import { forwardRef } from 'preact/compat';
import type { ComponentProps } from 'preact';

import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 max-w-full rounded-control font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:brightness-95',
        destructive: 'bg-destructive text-destructive-foreground hover:brightness-95',
        outline: 'border border-solid border-transparent bg-muted hover:bg-[var(--hover)] hover:text-foreground',
        secondary: 'bg-muted text-secondary-foreground hover:bg-[var(--hover)]',
        selected: 'border border-solid border-transparent bg-[var(--active)] text-[var(--link)]',
        ghost: 'bg-transparent hover:bg-[var(--hover)] hover:text-foreground',
        link: 'bg-transparent text-primary underline-offset-4 hover:underline'
      },
      size: {
        default: 'text-sm min-h-9 px-3 py-1.5',
        sm: 'h-8 rounded-control px-3 text-xs',
        lg: 'text-sm h-10 rounded-control px-8',
        icon: 'text-sm h-9 w-9'
      }
    },
    defaultVariants: {
      variant: 'outline',
      size: 'default'
    }
  }
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = 'button', ...props }, ref) => {
  return <button type={type} data-slot='button' data-variant={variant ?? 'outline'} className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
});
Button.displayName = 'Button';

export { Button, buttonVariants };
