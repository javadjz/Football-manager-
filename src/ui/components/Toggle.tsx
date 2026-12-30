import { cx, touchTarget } from './styles';
export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}
export function Toggle({ checked, onChange, label, disabled, className }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        touchTarget,
        'flex w-full items-center justify-between gap-3 text-start text-sm disabled:opacity-45',
        className,
      )}
    >
      <span>{label}</span>
      <span
        aria-hidden
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full border',
          checked ? 'border-muted bg-muted' : 'border-border bg-background',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 size-4 rounded-full',
            checked ? 'end-0.5 bg-background' : 'start-0.5 bg-muted',
          )}
        />
      </span>
    </button>
  );
}
