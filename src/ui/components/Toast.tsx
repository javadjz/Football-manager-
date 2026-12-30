import { useEffect, useRef, type ReactNode } from 'react';
import { getLocale } from '@/i18n';
import { Button } from './Button';
import { cx, toneClass, type Tone } from './styles';
export interface ToastProps {
  message: ReactNode;
  tone?: Tone;
  onDismiss?: () => void;
  durationMs?: number;
  closeLabel?: string;
  className?: string;
}
export function Toast({
  message,
  tone = 'info',
  onDismiss,
  durationMs = 5000,
  closeLabel,
  className,
}: ToastProps) {
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);
  useEffect(() => {
    if (!onDismiss || durationMs <= 0) return;
    const id = setTimeout(() => dismissRef.current?.(), durationMs);
    return () => clearTimeout(id);
  }, [message, durationMs, !!onDismiss]);
  return (
    <div
      role={tone === 'critical' ? 'alert' : 'status'}
      aria-atomic="true"
      className={cx(
        'flex items-center gap-3 rounded-lg border border-border bg-surface ps-4 pe-1 text-sm',
        toneClass[tone],
        className,
      )}
    >
      <div className="min-w-0 flex-1 py-3">{message}</div>
      {onDismiss && (
        <Button
          variant="ghost"
          aria-label={closeLabel ?? (getLocale() === 'fa' ? 'بستن' : 'Dismiss')}
          onClick={onDismiss}
        >
          ×
        </Button>
      )}
    </div>
  );
}
