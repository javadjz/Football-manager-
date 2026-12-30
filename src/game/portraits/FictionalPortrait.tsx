import { createRng, hashString } from '../../engine/rng';
import type { Player, ClubColors } from '../../engine/types';

const hairstyles = [
  'M24 48Q13 8 50 8T76 48L70 30Q48 18 30 30Z',
  'M24 49Q18 32 23 22Q29 5 61 5L78 11L71 17Q83 24 76 48L69 25Q49 34 31 27Z',
  'M24 46L18 31Q12 23 20 18Q16 7 28 9Q32 0 42 5Q51 -2 58 5Q71 0 73 12Q88 14 81 26L76 46L69 28Q57 30 51 24Q39 31 29 28Z',
  'M24 49L22 23Q25 12 38 11L66 11Q78 12 78 25L76 49L70 27L30 27Z',
  'M24 45L21 23Q26 10 43 9Q64 8 80 21L76 45L70 28L48 20L30 31Z',
  'M24 42Q22 10 50 10T76 42Q68 19 50 19T24 42',
] as const;

/** Local illustrations only. Unrevealed players share an anonymous silhouette. */
export function FictionalPortrait({
  player,
  colors,
  className,
}: {
  player: Pick<Player, 'id' | 'age' | 'portrait'>;
  colors: ClubColors;
  className?: string;
}) {
  const ref = player.portrait;
  const rng = createRng(hashString(ref.portraitCatalogId ?? player.id, ref.variantGroupId ?? 'base'));
  const skin = rng.pick(['#faCCA1', '#d69c74', '#ba7552', '#955c43', '#75452f', '#57342b']);
  const hair = rng.pick(['#17151a', '#34221d', '#583526', '#1e191a', '#b98552']);
  const cut = rng.pick(hairstyles),
    jaw = rng.int(28, 36),
    brow = rng.int(-3, 3),
    eyes = rng.int(9, 13);
  const beard = player.age >= 21 && rng.chance(0.42);
  const mouth = rng.int(66, 71);
  return (
    <svg viewBox="0 0 100 112" className={className} aria-hidden="true" focusable="false">
      <rect width="100" height="112" rx="8" fill="#26262e" />
      {!ref.isPortraitRevealed ? (
        <path
          fill="#62626b"
          d="M4 112Q4 89 36 83V74Q23 64 23 38C23 1 77 1 77 38Q77 64 64 74V83Q96 89 96 112Z"
        />
      ) : (
        <>
          <path fill={colors.primary} d="M0 112L4 98Q8 91 37 83H63Q92 91 96 98L100 112Z" />
          <path fill={colors.secondary} d="M26 86L50 109L74 86L61 81H39Z" />
          <path fill={skin} d="M36 67V88L50 100L64 88V67Z" />
          <path opacity=".2" d="M36 67V84L55 91L64 84V67Z" />
          <path fill={skin} d="M26 43C11 34 18 64 28 60H72C82 64 89 34 74 43Z" />
          <path fill={skin} d={`M24 37C24 0 76 0 76 37L74 58L${100 - jaw} 72L57 81H43L${jaw} 72L26 58Z`} />
          <path
            fill="#361818"
            opacity=".14"
            d={`M50 14Q76 12 76 37L74 58L${100 - jaw} 72L57 81H50V61L56 58L50 42Z`}
          />
          <path fill={hair} d={cut} />
          {beard && (
            <path
              fill={hair}
              opacity=".82"
              d={`M25 47L33 63L45 61H55L67 63L75 47L74 60L${100 - jaw} 74L57 82H43L${jaw} 74L26 60ZM38 67L45 74H55L62 67L50 64Z`}
              fillRule="evenodd"
            />
          )}
          {[-1, 1].map((side) => (
            <g key={side} transform={`translate(${50 + side * eyes} 46) scale(${side} 1)`}>
              <path d="M-6 0Q0 -5 6 0Q0 5 -6 0" fill="#fff3e3" />
              <circle r="2.65" fill="#21191b" />
              <circle cx=".7" cy="-.9" r=".7" fill="white" />
              <path stroke={hair} strokeWidth="3" d={`M-7 -6L3 ${brow - 8}L8 -7`} fill="none" />
            </g>
          ))}
          <path d="M49 49L46 58L51 59" stroke="#432021" strokeOpacity=".4" fill="none" strokeWidth="1.6" />
          <path
            d={`M42 67Q50 ${mouth} 58 67`}
            stroke="#542f2c"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
