import { expect, it } from 'vitest';
import { COMMERCIAL_CONFIG } from '@/engine/config/commercial';
import { annualCommercialRevenue, getFanCount, updateFansAfterSeason } from '@/engine/math/commercial';
import { getAnnualSkillDeltaRange } from '@/engine/config/ageCurve';
import { createRng } from '@/engine/rng';
import { runNpcRecruitment } from '@/engine/ai/npcTransfers';
import { validateSquad } from '@/engine/rules/squadGuards';
import { calculateOVR } from '@/engine/math/ovr';
import { syntheticWorld } from './syntheticWorld';

it('caps followers and increases rights with supporters and previous rank', () => {
  const w=syntheticWorld(), c=w.clubs[w.playerClubId]!;
  const small={...c,fanCount:100_000,previousLeagueRank:20}, large={...small,fanCount:1_000_000};
  expect(annualCommercialRevenue(large,20).broadcast).toBeGreaterThan(annualCommercialRevenue(small,20).broadcast);
  expect(annualCommercialRevenue({...large,previousLeagueRank:1},20).broadcast).toBeGreaterThan(annualCommercialRevenue(large,20).broadcast);
  expect(annualCommercialRevenue(large,20).merchandise).toBeGreaterThan(annualCommercialRevenue(small,20).merchandise);
  const capped={...large,fanCount:COMMERCIAL_CONFIG.maxFans,reputation:100 as const};
  updateFansAfterSeason(capped,1,20);
  expect(getFanCount(capped)).toBe(213_456_783);
  expect(capped.previousLeagueRank).toBe(1);
});
it('has substantially steeper aging and retains the goalkeeper delay', () => {
  expect(getAnnualSkillDeltaRange(36,'pace',80)).toEqual([-11,-6]);
  expect(getAnnualSkillDeltaRange(34,'shooting',80)).toEqual([-5,-2]);
  expect(getAnnualSkillDeltaRange(34,'goalkeeping',80,true)).toEqual([-2,0]);
});
it('recruits and replaces weak NPC players without violating squad limits or spending in debt', () => {
  const w=syntheticWorld(), c=Object.values(w.clubs).find(x=>!x.isPlayerClub)!;
  for(const other of Object.values(w.clubs)) if(!other.isPlayerClub&&other.id!==c.id)other.cash=-1;
  c.cash=100;c.npcStrengthTarget=85;
  const before=c.squadIds.reduce((n,id)=>n+calculateOVR(w.players[id]!.skills,w.players[id]!.primaryPosition),0);
  const next=runNpcRecruitment(w,createRng(12)), club=next.clubs[c.id]!;
  const after=club.squadIds.reduce((n,id)=>n+calculateOVR(next.players[id]!.skills,next.players[id]!.primaryPosition),0);
  expect(after).toBeGreaterThan(before);
  expect(club.cash).toBeLessThan(100);
  expect(validateSquad(club,next.players).valid).toBe(true);
  expect(Object.values(next.clubs).filter(x=>x.cash<0).every(x=>x.squadIds.join()===w.clubs[x.id]!.squadIds.join())).toBe(true);
});
