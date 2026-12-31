import type { Player, ClubColors } from '../../engine/types';

/** Anonymous UI fallback only. Actual portraits must come from the approved catalog. */
export function FictionalPortrait({ colors, className, number }: {
  player: Pick<Player, 'id' | 'age' | 'portrait'>;
  colors: ClubColors;
  className?: string;
  number?: number;
}) {
  return <div className={className} aria-hidden="true">
    <svg viewBox="0 0 100 112" className="w-full" focusable="false">
      <rect width="100" height="112" rx="8" fill="#26262e"/>
      <path fill="#62626b" d="M4 112Q4 89 36 83V74Q23 64 23 38C23 1 77 1 77 38Q77 64 64 74V83Q96 89 96 112Z"/>
      <path fill={colors.primary} d="M4 112Q4 91 36 83L50 95L64 83Q96 91 96 112Z"/>
      <path fill={colors.secondary} d="M36 83L50 95L64 83L61 81L50 91L39 81Z"/>
      {number !== undefined && <text x="50" y="108" textAnchor="middle" fill="#F5F5F7" fontSize="10">{number}</text>}
    </svg>
  </div>;
}
