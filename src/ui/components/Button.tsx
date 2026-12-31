import { audioAdapter } from '@/audio/audioAdapter';
import type { ComponentPropsWithRef } from 'react';
import { cx, touchTarget } from './styles';
export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  busy?: boolean;
  busyLabel?: string;
}
const variants = {
  primary: 'bg-gold text-background border-gold-strong active:bg-gold-strong',
  secondary: 'bg-surface text-foreground border-border active:bg-background',
  ghost: 'bg-transparent text-foreground border-transparent active:bg-surface',
  danger: 'bg-surface text-critical border-critical active:bg-background',
};
export function Button({
  variant = 'primary',
  busy = false,
  busyLabel,
  disabled,
  className,
  children,
  type = 'button',
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      onClick={event => { audioAdapter.playSfx('ui_tap'); onClick?.(event); }}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        touchTarget,
        'inline-flex items-center justify-center gap-2 rounded-md border px-4 py-2 text-sm font-medium tabular-nums disabled:opacity-45 disabled:cursor-not-allowed',
        variants[variant],
        className,
      )}
    >
      {busy && (
        <span
          aria-hidden="true"
          className="size-4 shrink-0 rounded-full border-2 border-current border-e-transparent motion-safe:animate-spin"
        />
      )}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}
