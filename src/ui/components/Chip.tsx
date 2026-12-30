import type { ComponentPropsWithRef } from 'react';
import { cx, touchTarget, toneClass, type Tone } from './styles';
export interface ChipProps extends ComponentPropsWithRef<'button'> {
  selected?: boolean;
  tone?: Tone;
}
export function Chip({ selected, tone = 'neutral', type = 'button', className, ...props }: ChipProps) {
  return (
    <button
      {...props}
      type={type}
      aria-pressed={selected}
      className={cx(
        touchTarget,
        'inline-flex items-center justify-center rounded-full border px-3 text-xs font-medium tabular-nums disabled:opacity-45',
        selected
          ? 'border-muted bg-foreground text-background'
          : 'border-border bg-surface ' + toneClass[tone],
        className,
      )}
    />
  );
}
