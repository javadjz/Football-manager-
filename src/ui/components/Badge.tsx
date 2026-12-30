import type { ComponentPropsWithRef } from 'react';
import { cx, toneClass, type Tone } from './styles';
export interface BadgeProps extends ComponentPropsWithRef<'span'> {
  tone?: Tone;
}
export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      {...props}
      className={cx(
        'inline-flex max-w-full items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-medium tabular-nums',
        toneClass[tone],
        className,
      )}
    />
  );
}
