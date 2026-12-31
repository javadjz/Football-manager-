import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getLocale } from '@/i18n';
import { Button } from './Button';
import { registerOverlay } from './overlay';
import { cx } from './styles';
export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  dismissible?: boolean;
  closeLabel?: string;
  className?: string;
}
export function DialogFrame({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
  closeLabel,
  className,
  sheet = false,
}: ModalProps & { sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId(),
    descriptionId = useId();
  const closeRef = useRef(onClose),
    dismissRef = useRef(dismissible);
  useEffect(() => {
    closeRef.current = onClose;
    dismissRef.current = dismissible;
  }, [onClose, dismissible]);
  const dismiss = () => {
    if (dismissRef.current) closeRef.current();
  };
  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const previous = document.activeElement;
    node.showModal();
    const unregister = registerOverlay(() => {
      if (dismissRef.current) closeRef.current();
    });
    return () => {
      unregister();
      if (node.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            dismiss();
        }
      }}
      className={cx(
        'fixed z-50 max-h-[calc(100dvh-var(--safe-area-inset-top)-var(--safe-area-inset-bottom)-1rem)] overflow-y-auto border border-border bg-surface text-foreground backdrop:bg-background/80',
        sheet
          ? 'inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-xl pb-[max(1rem,var(--safe-area-inset-bottom))]'
          : 'inset-0 m-auto w-[calc(100%-2rem)] max-w-3xl rounded-xl',
        className,
      )}
    >
      <div className="p-4">
        <header className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="min-w-0 self-center text-lg font-semibold">
            {title}
          </h2>
          {dismissible && (
            <Button
              variant="ghost"
              className="shrink-0 p-0 text-xl"
              onClick={dismiss}
              aria-label={closeLabel ?? (getLocale() === 'fa' ? 'بستن' : 'Close')}
            >
              ×
            </Button>
          )}
        </header>
        {description && (
          <p id={descriptionId} className="mt-2 text-sm text-muted">
            {description}
          </p>
        )}
        <div className="mt-4">{children}</div>
        {footer && <footer className="mt-4 border-t border-border pt-4">{footer}</footer>}
      </div>
    </dialog>,
    document.body,
  );
}
export function Modal(props: ModalProps) {
  return <DialogFrame {...props} />;
}
