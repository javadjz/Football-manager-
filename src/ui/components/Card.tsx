import type { ComponentPropsWithRef } from 'react';
import { cx } from './styles';
export function Card({ className, ...props }: ComponentPropsWithRef<'section'>) {
  return (
    <section
      {...props}
      className={cx(
        'min-w-0 rounded-lg border border-border bg-surface p-4 text-foreground tabular-nums',
        className,
      )}
    />
  );
}
