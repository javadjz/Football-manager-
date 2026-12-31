import { expect, it } from 'vitest';
import { syntheticWorld } from './syntheticWorld';
import { autoPickTeamRoles, previewTeamFit } from '@/ui/screens/TacticsScreen';
import { defaultClubTactics } from '@/engine/rules/clubSelection';
import { lineupFixture } from '@/ui/screens/LineupScreen';
import { TACTICAL_STYLE_IDS } from '@/engine/config/tactics';
import { SKILL_KEYS } from '@/engine/math/skills';

it('previews each style from the actual XI and auto-picks distinct captains', () => {
  const world = syntheticWorld(), club = world.clubs[world.playerClubId]!;
  const tactics = defaultClubTactics(club, world.players, lineupFixture(world));
  const players = tactics.startingXI.map(slot => world.players[slot.playerId]!);
  expect(players).toHaveLength(11);
  for (const player of players) for (const skill of SKILL_KEYS) player.skills[skill] = 80;
  club.staffLevels.analyst = 1;
  for (const style of TACTICAL_STYLE_IDS) expect(previewTeamFit(world, club, tactics, style)).toBeCloseTo(80);
  players[0]!.skills.leadership = 99;
  players[1]!.skills.leadership = 98;
  players[2]!.skills.penalties = 99;
  const roles = autoPickTeamRoles(players, 1);
  expect(roles.captain).toBe(players[0]!.id);
  expect(roles.viceCaptain).toBe(players[1]!.id);
  expect(roles.penaltyTaker).toBe(players[2]!.id);
  expect(Object.values(roles).every(id => players.some(p => p.id === id))).toBe(true);
});
