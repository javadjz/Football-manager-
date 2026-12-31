import { isLeapYear } from '../calendar';
import { LEAGUE_CONFIG, SEASON_ONE_SCOUTING_BUDGET } from '../config/competitions';
import { calculateMonthlyClubOpEx } from '../math/opex';
import { getFanCount } from '../math/commercial';
import { calculateOVR } from '../math/ovr';
import { SKILL_KEYS, clampSkill } from '../math/skills';
import { estimateAnnualWage } from '../math/valuation';
import { createRng, hashString } from '../rng';
import type { RngProvider } from '../interfaces';
import { POSITIONS } from '../types/enums';
import type { Club, ClubColors } from '../types/club';
import type { LeagueId, Position, RegionBucket } from '../types/enums';
import type { Player, PlayerSkills } from '../types/player';
import type { ScoutCountryState, WorldState } from '../types/world';
import { generateDomesticCup, generateLeagueFixtures, resolveKnockoutFixture } from './fixtures';
import { emptyStanding } from './standings';
import { chooseTalentName, normalizeTalentName } from './talentNames';
import { generateUcl, selectUclEntrants, type UclEntrant } from './uclDraw';

export interface LoadedOptionFiles {
  clubs: readonly Club[];
  players: readonly Player[];
  scoutPool: readonly Player[];
  scoutCountries: readonly ScoutCountryState[];
}
export interface NewCareerOptions {
  saveVersion: number;
  dataSeason: number;
  startYear: number;
  careerSeed: number;
  playerClub: { id: string; name: string; shortName: string; leagueId: LeagueId; colors: ClubColors };
}

export interface FictionalPlayerOptions {
  id: string; clubId: string; nationality: string; regionBucket: RegionBucket;
  position: Position; age: number; rating: number; startYear: number;
  contractYears?: number; uniformSkills?: boolean;
}

/** All media fields are catalogue IDs. Fictional data is generated from the injected stream. */
export function createFictionalPlayer(options: FictionalPlayerOptions, rng: RngProvider): Player {
  const { id, clubId, nationality, regionBucket, position, age, rating, startYear } = options;
  const skills = Object.fromEntries(SKILL_KEYS.map(key => [key, Math.round(clampSkill(rating + (options.uniformSkills ? 0 : rng.int(-7, 7))))])) as PlayerSkills;
  const ovr = calculateOVR(skills, position);
  return {
    id, name: chooseTalentName(nationality, regionBucket, rng.fork('name:'+id)), clubId, nationality, age, primaryPosition: position, secondaryPositions: [],
    skills, potential: clampSkill(ovr + rng.int(3, 15)), preferredFoot: rng.chance(0.24) ? 'left' : 'right',
    weakFootStars: rng.pick([2, 3, 4] as const),
    contract: { wage: estimateAnnualWage(ovr), expiresJuneYear: startYear + (options.contractYears ?? rng.int(1, 4)), signingBonus: 0,
      isOnFarewellContract: false, hasPendingTransfer: false },
    portrait: { portraitType: 'fictional', portraitCatalogId: 'catalog-v1:' + id, isPortraitRevealed: true, regionBucket },
    rootPlayerId: id, generation: 0, originClubId: clubId, hasGoldenBootBoost: false, hasBallonDorBoost: false,
    isTemporaryMatchPlayer: false, linePerkId: null, playerTraits: [], hiddenModifiers: {},
  };
}

function clone<T>(data: T): T { return JSON.parse(JSON.stringify(data)) as T; }
const idCompare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const rankClubs = (a: Club, b: Club): number => b.reputation - a.reputation || idCompare(a.id,b.id);

export function initializeWorld(files: LoadedOptionFiles, opts: NewCareerOptions): WorldState {
  const { playerClub: custom, careerSeed, startYear, saveVersion, dataSeason } = opts;
  if (files.clubs.length !== 150 || new Set(files.clubs.map(c=>c.id)).size !== 150) throw new Error('Expected 150 unique clubs');
  if (files.scoutCountries.length !== 50 || new Set(files.scoutCountries.map(c=>c.countryId)).size !== 50) throw new Error('Expected 50 unique scout countries');
  if (!Number.isSafeInteger(careerSeed) || !Number.isSafeInteger(startYear)) throw new Error('Invalid career options');
  const sourceClubs = files.clubs.map(clone);
  for (const league of LEAGUE_CONFIG) if (sourceClubs.filter(c=>c.leagueId===league.id).length !== league.clubCount) throw new Error('Invalid club count: '+league.id);
  const replaced = sourceClubs.filter(c=>c.leagueId===custom.leagueId).sort((a,b)=>a.reputation-b.reputation || idCompare(a.id,b.id))[0];
  if (!replaced || !custom.id || sourceClubs.some(c=>c.id===custom.id && c.id!==replaced.id)) throw new Error('Invalid replacement club');
  const rng = createRng(careerSeed);
  const remap = (id: string): string => id === replaced.id ? custom.id : id;
  const clubs: Record<string, Club> = Object.create(null) as Record<string,Club>;
  const players: Record<string, Player> = Object.create(null) as Record<string,Player>;
  const usedIds = new Set<string>();
  for (const p of [...files.players, ...files.scoutPool]) {
    if (!p.id || usedIds.has(p.id)) throw new Error('Duplicate player id: '+p.id);
    usedIds.add(p.id);
  }
  for (const src of sourceClubs) {
    const isPlayerClub = src.id === replaced.id;
    const c: Club = { ...src, id: remap(src.id), isPlayerClub, squadIds: [], academyIds: [],
      activeScoutMissions: [], restrictedScoutingBudget: isPlayerClub ? SEASON_ONE_SCOUTING_BUDGET : 0 };
    if (isPlayerClub) {
      c.name=custom.name; c.shortName=custom.shortName; c.colors=clone(custom.colors);
      // The new club inherits the replacement club's researched stadium level.
      delete c.stadiumUpgradePending;
      c.staffLevels={ ...c.staffLevels, scouting:1 }; c.debtSeasons=0;
    }
    clubs[c.id]=c;
  }
  for (const original of files.players) {
    const p = clone(original);
    const originalClubId = p.contract.loan?.fromClubId ?? p.clubId;
    if (!originalClubId) throw new Error('Option file main player must belong to a club: '+p.id);
    p.clubId=remap(originalClubId); p.originClubId=remap(p.originClubId);
    delete p.contract.loan; p.contract.hasPendingTransfer=false;
    const c=clubs[p.clubId];
    if (!c) throw new Error('Unknown club for player: '+p.id);
    if (c.isPlayerClub && p.portrait.portraitType==='real') p.contract.expiresJuneYear=startYear+rng.fork('contract:'+p.id).int(1,4);
    players[p.id]=p; c.squadIds.push(p.id);
  }
  const reservedNames = new Set(files.players.map(p => normalizeTalentName(p.name)));
  const usedNames = new Set<string>();
  const assignName = (p: Player): Player => {
    p.name = chooseTalentName(p.nationality,p.portrait.regionBucket,rng.fork('talent-name:'+p.id),usedNames,reservedNames);
    usedNames.add(normalizeTalentName(p.name));
    return p;
  };
  let serial=0;
  function nextId(prefix: string): string {
    let id: string;
    do { id=prefix+':'+(++serial); } while (usedIds.has(id));
    usedIds.add(id); return id;
  }
  function generated(c: Club, position: Position, academy=false): Player {
    const id=nextId((academy?'academy:':'squad:')+c.id);
    const stream=rng.fork(id);
    const first=c.squadIds.map(id=>players[id]).find(p=>p!==undefined);
    const region=first?.portrait.regionBucket ?? 'IRN_WEST_ASIA';
    return assignName(createFictionalPlayer({ id, clubId:c.id, nationality:first?.nationality ?? 'IRN', regionBucket:region, position,
      age:academy?stream.int(16,20):stream.int(19,31), rating:academy?stream.int(48,65):stream.int(60,70), startYear },stream));
  }
  function addPlayer(c: Club, position: Position): void { const p=generated(c,position); players[p.id]=p; c.squadIds.push(p.id); }
  function gkCount(c: Club): number { return c.squadIds.filter(id=>players[id]?.primaryPosition==='GK').length; }
  function removeWeakest(c: Club): boolean {
    const gks=gkCount(c);
    const candidate=c.squadIds.map(id=>players[id]!).filter(p=>!(c.isPlayerClub && p.portrait.portraitType==='real') && (p.primaryPosition!=='GK'||gks>3))
      .sort((a,b)=>calculateOVR(a.skills,a.primaryPosition)-calculateOVR(b.skills,b.primaryPosition)||idCompare(a.id,b.id))[0];
    if (!candidate) return false;
    c.squadIds=c.squadIds.filter(id=>id!==candidate.id); delete players[candidate.id]; return true;
  }
  const clubList=Object.values(clubs).sort((a,b)=>idCompare(a.id,b.id));
  for (const c of clubList) {
    while (gkCount(c)<3) addPlayer(c,'GK');
    while (c.squadIds.length>28) if (!removeWeakest(c)) throw new Error('Cannot preserve all inherited real players within 28-player limit');
    while (c.squadIds.length<18) addPlayer(c,rng.fork('pad:'+c.id+':'+c.squadIds.length).pick(POSITIONS.slice(1)));
  }
  let mainCount=clubList.reduce((sum,c)=>sum+c.squadIds.length,0);
  while (mainCount<3300) {
    const c=clubList.filter(c=>c.squadIds.length<28).sort((a,b)=>a.squadIds.length-b.squadIds.length||idCompare(a.id,b.id))[0];
    if (!c) throw new Error('Cannot reach main squad target');
    addPlayer(c,rng.fork('fill:'+mainCount).pick(POSITIONS.slice(1))); mainCount++;
  }
  while (mainCount>3300) {
    const candidates=clubList.filter(c=>c.squadIds.length>18).sort((a,b)=>b.squadIds.length-a.squadIds.length||idCompare(a.id,b.id));
    if (!candidates.some(removeWeakest)) throw new Error('Cannot trim to main squad target while retaining protected players');
    mainCount--;
  }
  const npcs=clubList.filter(c=>!c.isPlayerClub).sort(rankClubs);
  npcs.forEach((c,index)=>{
    const count=index<11?12:11;
    for(let i=0;i<count;i++){const p=generated(c,i===0?'GK':rng.fork('academy:'+c.id+':'+i).pick(POSITIONS.slice(1)),true); players[p.id]=p; c.academyIds.push(p.id);}
  });
  const countryIds=new Set(files.scoutCountries.map(c=>c.countryId));
  const scoutPoolIds: string[]=[];
  for(const src of files.scoutPool){
    if (!countryIds.has(src.nationality)) throw new Error('Unknown scout country: '+src.nationality);
    const p=clone(src);p.age=16;p.clubId=null;p.originClubId=remap(p.originClubId);delete p.contract.loan;
    p.portrait={portraitType:'fictional',isPortraitRevealed:false,regionBucket:p.portrait.regionBucket};
    p.contract.hasPendingTransfer=false;assignName(p);players[p.id]=p;scoutPoolIds.push(p.id);
  }
  if(Object.keys(players).length!==4950+scoutPoolIds.length) throw new Error('Invalid initial player accounting');
  const owner=clubs[custom.id]!;
  owner.cash=3*calculateMonthlyClubOpEx(owner,players).total;
  owner.seasonalLedgerSummary={...owner.seasonalLedgerSummary,season:1,openingCash:owner.cash,closingCash:owner.cash};
  const competitions: WorldState['competitions']={leagues:{},cups:{},ucl:null};
  const rankings: Record<LeagueId,string[]>={};
  for(const cfg of LEAGUE_CONFIG){
    const teams=clubList.filter(c=>c.leagueId===cfg.id).sort(rankClubs);
    const ids=teams.map(c=>c.id);rankings[cfg.id]=ids;
    teams.forEach((c,i)=>{c.fanCount=getFanCount(c);c.previousLeagueRank=i+1;if(!c.isPlayerClub)c.npcStrengthTarget=c.squadIds.reduce((sum,id)=>sum+calculateOVR(players[id]!.skills,players[id]!.primaryPosition),0)/c.squadIds.length;});
    competitions.leagues[cfg.id]={id:cfg.id,name:cfg.id,season:1,clubIds:ids,standings:ids.map(emptyStanding),fixtures:generateLeagueFixtures(cfg.id,ids,1,careerSeed),results:{}};
    const cup=generateDomesticCup(cfg.id,ids,1,careerSeed);
    const id=cfg.id+':cup';
    competitions.cups[id]={id,leagueId:cfg.id,season:1,clubIds:ids,fixtures:cup.plans.flatMap(p=>{const f=resolveKnockoutFixture(p,{winners:{}});return f?[f]:[];}),results:{},knockoutRounds:cup.rounds,knockoutPlans:cup.plans,winnerClubId:null};
  }
  const entrants: UclEntrant[]=clubList.map(c=>({clubId:c.id,leagueId:c.leagueId,reputation:c.reputation,isLeagueChampion:false}));
  competitions.ucl=generateUcl(selectUclEntrants(entrants,rankings),1,careerSeed);
  const scoutCountries=Object.fromEntries(files.scoutCountries.map(c=>[c.countryId,clone(c)]));
  const ovrDriftBaseline=Object.fromEntries(Object.values(players).map(p=>[p.id,calculateOVR(p.skills,p.primaryPosition)]));
  return {saveVersion,dataSeason,careerSeed,playerClubId:custom.id,clubs,players,scoutPoolIds,scoutCountries,freeAgentIds:[],freeAgents:{},offers:{},awards:[],
    competitions,calendar:{season:1,dayIndex:0,utcYear:startYear,isLeapYear:isLeapYear(startYear+1),currentCW:1},
    rolloverState:{phase:'idle',season:1,completedSteps:[],idempotencyKey:String(hashString(careerSeed,1,'rollover'))},
    ovrDriftBaseline,lastMatchSeed:null,errorsLog:[]};
}
