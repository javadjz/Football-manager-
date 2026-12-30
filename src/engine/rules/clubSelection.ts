import { pickNpcLineup } from '../ai/npcLineupTactics';
import type { Club, ClubTactics, FormationId, MatchFixture, Player } from '../types';
import { POSITION_ROLES } from '../config/roles';
import { FORMATIONS } from '../config/formations';
import { validatePreKickoff } from './squadGuards';

export function defaultClubTactics(
  club: Club,
  players: Record<string, Player>,
  fixture: MatchFixture,
  formation?: FormationId,
): ClubTactics {
  const selection = pickNpcLineup(club, players, fixture, {
    formation,
    style: club.tactics?.styleId,
    stamina: Object.fromEntries(club.squadIds.map((id) => [id, players[id]?.staminaNow ?? 100])),
  });
  return {
    formationId: selection.formationId,
    styleId: selection.styleId,
    startingXI: selection.xi.map((x) => ({
      playerId: x.player.id,
      position: x.slotPosition,
      roleId: 'default',
    })),
    benchIds: selection.bench.map((p) => p.id),
    linePerks: Object.fromEntries(
      Object.entries(selection.leaders).map(([line, leader]) => [line, leader.linePerkId]),
    ),
  };
}
export function selectClubLineup(
  club: Club,
  players: Record<string, Player>,
  fixture: MatchFixture,
  tactics = club.tactics,
) {
  if (!tactics)
    return {
      club,
      ...pickNpcLineup(club, players, fixture, {
        doubleWeek: fixture.slot === 'B',
        stamina: Object.fromEntries(club.squadIds.map((id) => [id, players[id]?.staminaNow ?? 100])),
      }),
      roles: {},
    };
  const xi = FORMATIONS[tactics.formationId].slots.flatMap((slot, index) => {
    const entry = tactics.startingXI[index],
      p = entry && players[entry.playerId];
    return p ? [{ player: p, slotPosition: slot.position }] : [];
  });
  const bench = tactics.benchIds.flatMap((id) => (players[id] ? [players[id]!] : []));
  const roles = Object.fromEntries(
    tactics.startingXI.map((entry, index) => [
      entry.playerId,
      POSITION_ROLES[entry.roleId].positions.includes(
        FORMATIONS[tactics.formationId].slots[index]?.position ?? entry.position,
      )
        ? entry.roleId
        : 'default',
    ]),
  );
  return {
    club,
    xi,
    bench,
    roles,
    styleId: tactics.styleId,
    ...validatePreKickoff(club, xi, bench, fixture),
  };
}
