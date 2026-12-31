import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClubHub } from '@/ui/components/ClubHub';
import { LivePitch } from '@/ui/components/match/LivePitch';
import { NAV_ITEMS } from '@/ui/AppShell';
import { createMatchContext } from '@/engine/match/context';
import { selectClubLineup } from '@/engine/rules/clubSelection';
import { syntheticWorld } from './syntheticWorld';

it('keeps reference navigation and real hub entry content without fake screenshots',()=>{
  expect(NAV_ITEMS).toEqual(['market','squad','home','training','club']);
  const html=renderToStaticMarkup(<ClubHub fa={false} entries={[{id:'market',title:'Transfers',english:'Transfers',description:'Buy and sell',detail:'Enter market',motif:'⇄',screen:<span>Market screen</span>}]}/>);
  expect(html).toContain('Enter market');
  expect(html).not.toMatch(/\p{Script=Arabic}/u);
  expect(html).toContain('Transfers');
  expect(html).not.toContain('Market screen');
});
it('renders two actual starting XIs and removes dismissed players from positional overview',()=>{
  const world=syntheticWorld();
  const fixture=Object.values(world.competitions.leagues)[0]!.fixtures[0]!;
  const select=(id:string)=>selectClubLineup(world.clubs[id]!,world.players,fixture);
  const ctx=createMatchContext(fixture,select(fixture.homeClubId),select(fixture.awayClubId),42);
  const render=()=>renderToStaticMarkup(<LivePitch home={ctx.home} away={ctx.away} world={world} ownerSide="home" interactive onPlayer={()=>{}}/>);
  expect((render().match(/<button/g)??[]).length).toBe(22);
  const removed=ctx.away.xi.pop()!;
  const html=render();
  expect((html.match(/<button/g)??[]).length).toBe(21);
  expect(html).not.toContain(removed.player.name);
});
