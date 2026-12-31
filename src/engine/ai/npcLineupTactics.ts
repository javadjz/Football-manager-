import { FORMATIONS } from '../config/formations';
import { calculateEffectiveOVR, calculateOVR } from '../math/ovr';
import { TACTICAL_STYLE_IDS } from '../config/tactics';
import { calculateTacticalFit, resolveActiveLineLeaders } from '../math/tactics';
import { validatePreKickoff, type SelectedPlayer } from '../rules/squadGuards';
import type { Club, MatchFixture, Player, FormationId, TacticalStyleId } from '../types';

export interface LineupOptions {
  formation?: FormationId;
  style?: TacticalStyleId;
  stamina?: Record<string, number>;
  apps?: Record<string, number>;
  doubleWeek?: boolean;
}
export function pickNpcLineup(
  club: Club,
  players: Record<string, Player>,
  fixture: MatchFixture,
  opts: LineupOptions = {},
) {
  const formationId = opts.formation ?? (!club.isPlayerClub ? club.npcFormationId : undefined) ?? (club.reputation >= 70 ? '4-3-3-holding' : '4-4-2-flat');
  const styleId =
    opts.style ?? (!club.isPlayerClub ? club.npcStyleId : undefined) ??
    (club.reputation >= 80
      ? 'possession_control'
      : club.reputation < 40
        ? 'low_block_counter'
        : 'balanced_midblock');
  const available = club.squadIds
    .map((id) => players[id]!)
    .filter((p) => p && !validatePreKickoff(club, [], [p], fixture).issues.some((i) => i.playerId === p.id));
  const pool = new Map(available.map((p) => [p.id, p]));
  const xi: SelectedPlayer[] = [];
  for (const { position } of FORMATIONS[formationId].slots) {
    let best: Player | undefined,
      score = -Infinity;
    for (const p of pool.values()) {
      if (position === 'GK' && p.primaryPosition !== 'GK') continue;
      const n =
        calculateEffectiveOVR(p, position).ovr -
        Math.max(0, 95 - (opts.stamina?.[p.id] ?? 100)) * (opts.doubleWeek ? 0.65 : 0.25) -
        (position !== 'GK' && p.primaryPosition === 'GK' ? 30 : 0);
      if (n > score || (n === score && best && p.id < best.id)) {
        best = p;
        score = n;
      }
    }
    if (best) {
      pool.delete(best.id);
      xi.push({ player: best, slotPosition: position });
    }
  }
  const remaining = [...pool.values()].sort(
    (a, b) => calculateOVR(b.skills, b.primaryPosition) - calculateOVR(a.skills, a.primaryPosition),
  );
  const keeper = remaining.find((p) => p.primaryPosition === 'GK');
  const bench = (keeper ? [keeper, ...remaining.filter((p) => p !== keeper)] : remaining).slice(0, 9);
  const leaders = resolveActiveLineLeaders(
    xi.map(({ player: p, slotPosition }) => ({
      playerId: p.id,
      slotPosition,
      primaryPosition: p.primaryPosition,
      linePerkId: p.linePerkId,
      apps: opts.apps?.[p.id] ?? 0,
      leadership: p.skills.leadership,
      ovr: calculateOVR(p.skills, p.primaryPosition),
    })),
  );
  return {
    xi,
    bench,
    formationId,
    styleId,
    leaders,
    benchShortfall: 9 - bench.length,
    ...validatePreKickoff(club, xi, bench, fixture),
  };
}

/** Re-evaluate the squad at transfer-window checkpoints instead of forcing a fixed formation. */
export function optimizeNpcTactics(club: Club, players: Record<string,Player>, fixture: MatchFixture): Club {
  let best: ReturnType<typeof pickNpcLineup> | undefined;
  let score=-Infinity;
  for (const formation of Object.keys(FORMATIONS) as FormationId[]) {
    const selection=pickNpcLineup(club,players,fixture,{formation});
    if(!selection.valid)continue;
    const value=selection.xi.reduce((n,x)=>n+calculateEffectiveOVR(x.player,x.slotPosition).ovr,0);
    if(value>score){score=value;best=selection;}
  }
  if(!best)return club;
  let style=best.styleId, fit=-Infinity;
  for(const candidate of TACTICAL_STYLE_IDS){
    const value=best.xi.reduce((n,x)=>n+calculateTacticalFit(x.player,candidate,'default',club.staffLevels.analyst,0).fit,0)-(candidate==='gegenpress'?11:0);
    if(value>fit){fit=value;style=candidate;}
  }
  return {...club,npcFormationId:best.formationId,npcStyleId:style};
}
