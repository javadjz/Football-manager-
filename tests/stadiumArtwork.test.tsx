import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CLUB_OPEX_CONFIG } from '@/engine/config/opex';
import { calculateMatchdayRevenueAndOps } from '@/engine/math/opex';
import { cancelStadiumUpgrade, completeStadiumUpgradesOnJuly1, orderStadiumUpgrade } from '@/engine/rules/stadiumFinance';
import type { StadiumLevel } from '@/engine/types/club';
import { menuArtwork, stadiumArtwork, type MenuArtworkId } from '@/ui/artwork';
import { StadiumHero } from '@/ui/components/SceneArtwork';
import { syntheticWorld } from './syntheticWorld';

it('packages a distinct static WebP for all eleven stadium levels and every menu scene', () => {
  const levels = [1,2,3,4,5,6,7,8,9,10,11] as const satisfies readonly StadiumLevel[];
  const stadiums = levels.map(stadiumLevel => stadiumArtwork({stadiumLevel}));
  expect(stadiums.map(s => s.capacity)).toEqual([12500,15000,20000,30000,40000,50000,60000,70000,80000,90000,100000]);
  expect(new Set(stadiums.map(s => s.url)).size).toBe(11);
  const menuIds = ['transfers','scouting','players','lineup','tactics','training','finance','academy','settings','tunnel'] as const satisfies readonly MenuArtworkId[];
  for (const url of [...stadiums.map(s => s.url), ...menuIds.map(menuArtwork)])
    expect(url).toMatch(/\.webp(?:\?.*)?$/);
});

it('retains the home picture on deposit, cancellation and repeated dates; changes only on July completion', () => {
  const world = syntheticWorld();
  const club = {...world.clubs[world.playerClubId]!,stadiumLevel:1 as const,cash:100,debtSeasons:0};
  const initial = stadiumArtwork(club);
  const order = orderStadiumUpgrade(club, 60);
  expect(order.ok).toBe(true);
  if (!order.ok) throw Error(order.reason);
  expect(stadiumArtwork(order.club)).toEqual(initial);
  expect(renderToStaticMarkup(<StadiumHero club={order.club}/>)).toContain('12,500 seats');
  const cancellation = cancelStadiumUpgrade(order.club, 90);
  expect(cancellation.ok).toBe(true);
  expect(stadiumArtwork(cancellation.club)).toEqual(initial);
  const completed = completeStadiumUpgradesOnJuly1(order.club);
  expect(stadiumArtwork(completed).url).not.toBe(initial.url);
  expect(renderToStaticMarkup(<StadiumHero club={completed}/>)).toContain('15,000 seats');
  expect(stadiumArtwork(completeStadiumUpgradesOnJuly1(completed))).toEqual(stadiumArtwork(completed));
  const revenue = calculateMatchdayRevenueAndOps(club,1,5,1,1,false);
  expect(revenue.attendance).toBe(Math.round(12_500*revenue.attendanceRate));
  expect(CLUB_OPEX_CONFIG[1].annualMaintenance).toBe(.15);
});

it('persists chosen illustrated architecture and pitch only at completion', () => {
  const world = syntheticWorld();
  const club = {...world.clubs[world.playerClubId]!,stadiumLevel:2 as const,cash:100,debtSeasons:0};
  const visual = {modelId:'L3-07',pitchId:'P4'};
  const order = orderStadiumUpgrade(club, 60, visual);
  if (!order.ok) throw Error(order.reason);
  expect(stadiumArtwork(order.club)).toEqual(stadiumArtwork(club));
  const complete = completeStadiumUpgradesOnJuly1(order.club);
  expect(stadiumArtwork(complete)).toMatchObject(visual);
  expect(complete.stadiumVisual).toEqual(visual);
  expect(orderStadiumUpgrade(club, 60, {modelId:'L1-01',pitchId:'P4'})).toMatchObject({ok:false,reason:'invalid_visual'});
  expect(orderStadiumUpgrade(club, 60, {modelId:'L3-02',pitchId:'P4'})).toMatchObject({ok:false,reason:'invalid_visual'});
});
