import { expect, it } from 'vitest';
import { loadOptionFiles } from '@/data/dataLoader';
import { initializeWorld } from '@/engine/rules/worldInit';
import { startScoutMission, SCOUT_MISSION_DAYS } from '@/engine/rules/scoutingAcademy';
import { advanceSeasonDay } from '@/engine/simulationLoop';
import { createRng, hashString, matchSeed } from '@/engine/rng';
import { createMatchContext } from '@/engine/match/context';
import { createLiveMatchSession } from '@/engine/match/runner';
import { selectClubLineup } from '@/engine/rules/clubSelection';
import { marketOffer, decideMarketOffer } from '@/engine/rules/marketOffers';
import { canSubmitTransferOffer } from '@/engine/rules/transfersLoans';
import { JAN1_PHASES, JULY1_ROLLOVER_PHASES } from '@/engine/calendar';
import { buildDebugBundle, RingBufferLogger } from '@/storage/debugBundle';
import { assertNoMedia, exportQuickBackup, SAVE_SLOTS } from '@/storage/indexedDbStore';
import { assertInvariants } from '../tools/sim-harness/invariants';
import { InMemoryStore } from '../tools/sim-harness/inMemoryStore';
import type { LeagueId, MatchFixture, TransferOffer, WorldState } from '@/engine/types';

function playLive(state:WorldState,fixture:MatchFixture) {
  const side=fixture.homeClubId===state.playerClubId?'home':'away';
  const seed=matchSeed(state.careerSeed,state.calendar.season,fixture.slot,fixture.id);
  const select=(id:string)=>selectClubLineup(state.clubs[id]!,state.players,fixture);
  const ctx=createMatchContext(fixture,select(fixture.homeClubId),select(fixture.awayClubId),seed);
  const live=createLiveMatchSession(seed,ctx,{side});
  live.advanceTo(30);
  const victim=live.engine.ctx[side].xi.find(a=>a.position!=='GK')!;
  // Controlled medical edge, not a change to the live engine's rare injury probability.
  // Inject the known light-knock state and let the actual advisor emit the triage card.
  live.engine.knocks.set(victim.player.id,.6);
  const advice=live.advisor.tick(live.engine);
  expect(advice.some(a=>a.payload.kind==='YELLOW_KNOCK'&&a.payload.playerId===victim.player.id)).toBe(true);
  live.engine.result.staffNotes.push(...advice);
  const cmd={minute:31,type:'triage',payload:{clubId:state.playerClubId,playerId:victim.player.id,mode:'MANUAL'}} as const;
  live.enqueue(cmd);
  live.advanceTo(60);
  const prefix=structuredClone(live.engine.result.events);
  const result=live.skip();
  expect(result.events.filter(e=>e.minute<=60)).toEqual(prefix);
  expect(result.appliedCommands).toContainEqual(cmd);
  expect(result.matchSeed).toBe(seed);
  return result;
}

function outgoingOffer(state:WorldState,kind:'transfer'|'loan',exclude:string[]): TransferOffer {
  const club=state.clubs[state.playerClubId]!;
  for(const id of club.squadIds){
    const player=state.players[id]!;
    if(player.primaryPosition==='GK'||exclude.includes(id))continue;
    for(const buyer of Object.values(state.clubs)){
      if(buyer.id===club.id)continue;
      const offer=marketOffer({...state,playerClubId:buyer.id},player,kind);
      if(offer.fee+offer.signingBonus<=buyer.cash&&canSubmitTransferOffer(state,offer))return offer;
    }
  }
  throw Error('No eligible outgoing '+kind+' opportunity for '+club.id);
}

it('runs both owner careers through a full season and preserves three independent slots',async()=>{
  const files=await loadOptionFiles(),store=new InMemoryStore<WorldState>();
  const final:WorldState[]=[];
  for(const [index,leagueId] of (['IRN_1','ENG_1'] as const satisfies readonly LeagueId[]).entries()){
    const seed=hashString(2026,leagueId),rng=createRng(seed),slot=SAVE_SLOTS[index]!;
    let state=initializeWorld(files,{saveVersion:1,dataSeason:2026,startYear:2026,careerSeed:seed,
      playerClub:{id:'e2e-'+leagueId,name:'Smoke '+leagueId,shortName:'SMK',leagueId,colors:{primary:'#15151a',secondary:'#f5f5f7'}}});
    assertInvariants(state);assertNoMedia(state);
    expect(Object.keys(state.players)).toHaveLength(4950);
    const openingCash=state.clubs[state.playerClubId]!.cash;
    const mission=startScoutMission(state.clubs[state.playerClubId]!,'IRN',state);
    expect(mission.ok).toBe(true);state=mission.state;
    expect(state.clubs[state.playerClubId]!.cash).toBe(openingCash);
    expect(state.clubs[state.playerClubId]!.restrictedScoutingBudget).toBeCloseTo(1);
    await store.save(slot,state);
    expect((await store.load(slot))?.careerSeed).toBe(seed);
    let livePlayed=false,scoutChecked=false,janChecked=false,offersPlaced=false,transferred=false;
    let loan:TransferOffer|undefined,transfer:TransferOffer|undefined;
    while(state.calendar.season===1){
      const day=state.calendar.dayIndex;
      if(day===SCOUT_MISSION_DAYS+1){
        const id=state.scoutCountries.IRN!.scoutedPlayerIds[0]!;
        expect(state.players[id]?.portrait.isPortraitRevealed).toBe(true);
        scoutChecked=true;
      }
      if(day===185){
        expect(state.january?.steps).toEqual(JAN1_PHASES);janChecked=true;
        transfer=outgoingOffer(state,'transfer',[]);
        loan=outgoingOffer(state,'loan',[transfer.playerId]);
        state.offers[transfer.id]=transfer;state.offers[loan.id]=loan;
        state=decideMarketOffer(state,transfer.id,'accept');
        state=decideMarketOffer(state,loan.id,'accept');
        offersPlaced=true;
      }
      let next=await advanceSeasonDay(state,rng,{store,slot,autoSkip:livePlayed});
      if(next.deferred){
        const result=playLive(next.state,next.deferred);
        next=await advanceSeasonDay(next.state,rng,{store,slot,liveResult:result});
        livePlayed=true;
      }
      state=next.state;
      if(day===185){
        expect(state.offers[transfer!.id]?.status).toBe('accepted');
        expect(state.offers[loan!.id]?.status).toBe('accepted');
        expect(state.players[transfer!.playerId]?.clubId).toBe(transfer!.toClubId);
        expect(state.players[loan!.playerId]?.contract.loan?.fromClubId).toBe(state.playerClubId);
        transferred=true;
        await store.save(slot,state);
      }
      if(day%30===0||day===185||state.calendar.season!==1)assertInvariants(state);
    }
    expect([livePlayed,scoutChecked,janChecked,offersPlaced,transferred]).toEqual([true,true,true,true,true]);
    expect(state.calendar).toMatchObject({season:2,dayIndex:0,utcYear:2027});
    expect(state.rolloverState.phase).toBe('completed');
    expect(state.rolloverState.completedSteps).toEqual(JULY1_ROLLOVER_PHASES);
    expect(state.seasonHistory?.[0]?.scores).toHaveLength(2945);
    expect(state.clubs[state.playerClubId]!.restrictedScoutingBudget).toBe(0);
    assertNoMedia(state);assertInvariants(state);
    const backup=JSON.parse(exportQuickBackup(state)) as WorldState;
    assertNoMedia(backup);assertInvariants(backup);
    const debug=JSON.parse(buildDebugBundle(state,new RingBufferLogger()));
    expect(debug).toMatchObject({careerSeed:seed,dataSeason:2026,dayIndex:0,utcYear:2027,errorsLog:[]});
    assertNoMedia(debug);
    await store.save(slot,state);
    final.push(state);
  }
  // The third slot is an independent backup of the first, not an alias.
  await store.save('slot-3',final[0]!);
  const third=(await store.load('slot-3'))!;
  third.clubs[third.playerClubId]!.name='Independent backup';
  await store.save('slot-3',third);
  for(const [index,slot] of SAVE_SLOTS.entries()){
    const state=(await store.load(slot))!;
    assertNoMedia(state);assertInvariants(state);
    expect(state.careerSeed).toBe(final[index===1?1:0]!.careerSeed);
    expect(state.clubs[state.playerClubId]!.name).toBe(index===2?'Independent backup':final[index]!.clubs[final[index]!.playerClubId]!.name);
  }
},180_000);
