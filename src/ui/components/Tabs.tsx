import { useId, useRef, type ReactNode, type KeyboardEvent } from 'react';
import { cx, touchTarget } from './styles';
export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  panel: ReactNode;
  disabled?: boolean;
}
export interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}
export function Tabs<T extends string>({ items, value, onChange, label, className }: TabsProps<T>) {
  const root = useId(),
    refs = useRef(new Map<T, HTMLButtonElement>());
  function handleKey(event: KeyboardEvent<HTMLButtonElement>, current: T) {
    const enabled = items.filter((t) => !t.disabled);
    if (!enabled.length) return;
    const index = enabled.findIndex((t) => t.id === current);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = index + (rtl ? -1 : 1);
        break;
      case 'ArrowLeft':
        next = index + (rtl ? 1 : -1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = enabled.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const id = enabled[(next + enabled.length) % enabled.length]!.id;
    onChange(id);
    refs.current.get(id)?.focus();
  }
  return (
    <div className={className}>
      <div role="tablist" aria-label={label} className="flex overflow-x-auto border-b border-border">
        {items.map((t) => (
          <button
            type="button"
            ref={(node) => {
              if (node) refs.current.set(t.id, node);
              else refs.current.delete(t.id);
            }}
            key={t.id}
            role="tab"
            id={root + '-tab-' + t.id}
            aria-controls={root + '-panel-' + t.id}
            aria-selected={value === t.id}
            tabIndex={value === t.id ? 0 : -1}
            disabled={t.disabled}
            onClick={() => onChange(t.id)}
            onKeyDown={(event) => handleKey(event, t.id)}
            className={cx(
              touchTarget,
              'flex-1 whitespace-nowrap border-b-2 px-3 text-sm disabled:opacity-45',
              value === t.id ? 'border-foreground text-foreground' : 'border-transparent text-muted',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {items.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={root + '-panel-' + t.id}
          aria-labelledby={root + '-tab-' + t.id}
          hidden={value !== t.id}
          tabIndex={0}
          className="pt-4"
        >
          {value === t.id ? t.panel : null}
        </div>
      ))}
    </div>
  );
}
