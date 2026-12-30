import type { ReactNode } from 'react';
import { cx, type Tone } from './styles';
const colors: Record<Tone, string> = {
  neutral: 'bg-muted',
  critical: 'bg-critical',
  tactical: 'bg-tactical',
  info: 'bg-info',
};
export interface StatBarProps {
  label: string;
  value: number;
  max?: number;
  min?: number;
  displayValue?: ReactNode;
  tone?: Tone;
  className?: string;
}
export function StatBar({
  label,
  value,
  min = 0,
  max = 100,
  displayValue,
  tone = 'neutral',
  className,
}: StatBarProps) {
  const low = Number.isFinite(min) ? min : 0,
    high = Number.isFinite(max) && max > low ? max : low + 1,
    current = Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;
  return (
    <div className={cx('space-y-2 tabular-nums', className)}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-medium">{displayValue ?? current}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={low}
        aria-valuemax={high}
        aria-valuenow={current}
        className="h-2 overflow-hidden rounded-full bg-border"
      >
        <div
          className={cx('h-full rounded-full', colors[tone])}
          style={{ width: (100 * (current - low)) / (high - low) + '%' }}
        />
      </div>
    </div>
  );
}
