export const cx = (...classes: (string | false | undefined | null)[]) => classes.filter(Boolean).join(' ');
export type Tone = 'neutral' | 'critical' | 'tactical' | 'info';
export const toneClass: Record<Tone, string> = {
  neutral: 'text-muted',
  critical: 'text-critical',
  tactical: 'text-tactical',
  info: 'text-info',
};
export const touchTarget = 'min-h-11 min-w-11 touch-manipulation';
