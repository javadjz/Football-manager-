import { audioAdapter } from '@/audio/audioAdapter';
import { useEffect, useRef, useState } from 'react';
import { ACADEMY_LEVELS, FITNESS_LEVELS, MEDICAL_LEVELS } from '@/engine/config/staff';
import { createMatchContext, type Side } from '@/engine/match/context';
import { createLiveMatchSession } from '@/engine/match/runner';
import { selectClubLineup } from '@/engine/rules/clubSelection';
import { matchSeed } from '@/engine/rng';
import type { AppliedMatchCommand, MatchFixture, MatchResult, WorldState, StaffAdviceEvent } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, StatBar, PlayerPortrait, resolvePlayerPortraits } from '../components';
import { LivePitch } from '../components/match/LivePitch';
import { HalftimePanel } from '../components/match/HalftimePanel';
import { PenaltyShootoutView } from '../components/match/PenaltyShootoutView';
import { PostMatchModal } from '../components/match/PostMatchModal';
import { StaffAdviceChip, visibleAdvice } from '../components/match/StaffAdviceChip';
import { InjuryTriageModal } from '../components/match/InjuryTriageModal';
import { MatchSubsTacticsDrawer, commandMinute } from '../components/match/MatchSubsTacticsDrawer';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';

export type LiveSession = ReturnType<typeof createLiveMatchSession>;
export function createFixtureSession(world: WorldState, fixture: MatchFixture) {
  const seed = matchSeed(world.careerSeed, fixture.season, fixture.slot, fixture.id);
  const side: Side = fixture.homeClubId === world.playerClubId ? 'home' : 'away';
  const selection = (id: string) => selectClubLineup(world.clubs[id]!, world.players, fixture);
  const ctx = createMatchContext(fixture, selection(fixture.homeClubId), selection(fixture.awayClubId), seed);
  const ucl = world.competitions.ucl;
  if (fixture.competitionType === 'ucl' && fixture.id.endsWith(':2') && !ucl?.groups.some(g => g.fixtureIds.includes(fixture.id))) {
    const first = ucl?.results[fixture.id.slice(0, -1) + '1'];
    if (!first) throw Error('Missing first leg');
    ctx.knockout = true;
    ctx.aggregateDiff = first.awayScore - first.homeScore;
  }
  return { session: createLiveMatchSession(seed, ctx, { side }), side };
}
interface CachedMatch {
  session: LiveSession; side: Side; result?: MatchResult; settled?: boolean;
}
const matches = new WeakMap<GameStore, { key: string; match: CachedMatch }>();
const label = (id: string) => id.replaceAll('_', ' ');
function MatchPanel({ world, fixture, store, onFinished }: { world: WorldState; fixture: MatchFixture; store: GameStore; onFinished?: (result: MatchResult) => void }) {
  const { busy, paused, actions } = useGameStore(store), fa = getLocale() === 'fa';
  const key = world.careerSeed + ':' + fixture.id;
  const [entry] = useState(() => {
    const prior = matches.get(store);
    if (prior?.key === key) return { match: prior.match };
    try {
      const match: CachedMatch = createFixtureSession(world, fixture);
      matches.set(store, { key, match });
      return { match };
    } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
  });
  const match = entry.match;
  const [speed, setSpeed] = useState<0 | 1 | 2 | 4>(0);
  const [started, setStarted] = useState(() => !!match?.session.engine.minute);
  const [, render] = useState(0);
  const [postOpen, setPostOpen] = useState(!!match?.result && !match.settled);
  const [saving, setSaving] = useState(false);
  const [settlementError, setSettlementError] = useState('');
  const feed = useRef<HTMLDivElement>(null);
  const [drawer, setDrawer] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<string>();
  const [dismissed, setDismissed] = useState<Record<string, number>>({});
  const [triage, setTriage] = useState<StaffAdviceEvent | null>(null);
  const [commandError, setCommandError] = useState('');
  const command = (cmd: AppliedMatchCommand) => {
    try { match?.session.enqueue(cmd); setCommandError(''); refresh(); }
    catch (error) { setCommandError(error instanceof Error ? error.message : String(error)); }
  };
  const refresh = () => render(x => x + 1);
  const finish = (skip: boolean) => {
    if (!match || match.result) return;
    setSpeed(0);
    match.result = skip ? match.session.skip() : match.session.finish();
    setPostOpen(!match.result.penalties || skip);
    refresh();
  };
  useEffect(() => {
    const pause = () => { if (document.hidden) setSpeed(0); };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);
  useEffect(() => {
    if (!match || match.result || !speed || paused || !started || document.hidden) return;
    const timer = window.setInterval(() => {
      if (document.hidden) { setSpeed(0); return; }
      const before = match.session.engine.result.events.length;
      match.session.tick(1);
      for (const event of match.session.engine.result.events.slice(before)) {
        if (event.type === 'goal' || event.type === 'own_goal') audioAdapter.playSfx('goal_cheer');
        else if (event.type === 'yellow_card' || event.type === 'red_card' || event.type === 'second_yellow') audioAdapter.playSfx('card');
        else if (event.type === 'injury') audioAdapter.playSfx('injury_alert');
        else if (event.type === 'kickoff' || event.type === 'half_time' || event.type === 'full_time') audioAdapter.playSfx('whistle');
      }
      if (match.session.engine.minute === 45 || match.session.engine.minute === 90) setSpeed(0);
      if (!match.session.canAdvance()) finish(false);
      refresh();
    }, 850 / speed);
    return () => clearInterval(timer);
  }, [match, speed, paused, started]);
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight; }, [match?.session.engine.result.events.length]);
  if (!match) return <Card role="alert" className="text-critical">{fa ? 'ترکیب پیش از بازی را اصلاح کنید.' : 'Fix the pre-kickoff lineup.'} {entry.error}</Card>;
  const e = match.session.engine, result = match.result ?? e.result, team = e.ctx[match.side], report = match.session.advisor.report;
  const portraits=resolvePlayerPortraits(world,team.xi.map(a=>a.player));
  const staff = team.club.staffLevels;
  const activeAdvice = visibleAdvice(result.staffNotes, e.minute, dismissed).filter(n => n.payload.kind !== 'YELLOW_KNOCK' || e.knocks.has(String(n.payload.playerId)));
  const dismiss = (a: StaffAdviceEvent) => { match.session.advisor.dismiss(a.id, e.minute); setDismissed(old => ({ ...old, [a.id]: e.minute + a.dismissLockMinutes })); };
  const showAdvice = (a: StaffAdviceEvent) => {
    setSpeed(0);
    if (a.payload.kind === 'YELLOW_KNOCK') setTriage(a);
    else { setSelectedPlayer(typeof a.payload.playerId === 'string' ? a.payload.playerId : undefined); setDrawer(true); dismiss(a); }
  };
  const knockId = triage ? String(triage.payload.playerId) : '';
  const knocked = team.xi.find(a => a.player.id === knockId);
  const reserveKeeper = team.bench.some(p => p.primaryPosition === 'GK');
  const settle = async () => {
    if (!match.result || match.settled || saving || busy) return;
    setSaving(true); setSettlementError('');
    try {
      const next = await actions.advance({ liveResult: match.result });
      const comp = fixture.competitionType === 'league' ? next.state.competitions.leagues[fixture.competitionId] : fixture.competitionType === 'cup' ? next.state.competitions.cups[fixture.competitionId] : next.state.competitions.ucl;
      match.settled = true;
      match.result = comp?.results[fixture.id] ?? match.result;
      onFinished?.(match.result);
    } catch (error) { setSettlementError(error instanceof Error ? error.message : String(error)); }
    finally { setSaving(false); refresh(); }
  };
  const lookup = (id?: string) => id ? world.players[id]?.name ?? id : '';
  const avgStamina = team.xi.reduce((sum, p) => sum + p.stamina, 0) / Math.max(1, team.xi.length);
  const pct = (n: number) => Math.round(n * 100) + '%';
  return <section className="space-y-3">
    <Card className="fixture-banner space-y-3 text-center">
      <div className="flex justify-between gap-2"><Badge>{fixture.competitionId}</Badge><Badge>{match.result ? 'FT' : e.minute === 0 ? (fa ? 'پیش از مسابقه' : 'Pre-match') : e.minute + '′'} {result.isExtraTime ? 'ET' : ''}</Badge></div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <h2 className="text-sm font-medium">{e.ctx.home.club.name}</h2>
        <span className="text-4xl font-semibold tabular-nums" dir="ltr">{result.homeScore}–{result.awayScore}</span>
        <h2 className="text-sm font-medium">{e.ctx.away.club.name}</h2>
      </div>
      {result.penalties && <p className="text-sm text-muted">PEN {result.penalties.home}–{result.penalties.away}</p>}
      <div className="grid grid-cols-3 text-sm text-muted"><span>{result.homeXg.toFixed(2)}</span><span>xG</span><span>{result.awayXg.toFixed(2)}</span></div>
      <div className="flex h-2 overflow-hidden rounded bg-border" aria-label="Possession"><div className="bg-foreground" style={{ width: (e.minute ? result.stats.home.possession : 50) + '%' }}/><div className="flex-1 bg-muted"/></div>
      <div className="flex justify-between text-xs text-muted"><span>{e.minute ? result.stats.home.possession.toFixed(0) : '50'}%</span><span>{fa ? 'مالکیت' : 'Possession'}</span><span>{e.minute ? result.stats.away.possession.toFixed(0) : '50'}%</span></div>
    </Card>
    <div className="grid items-start gap-3 min-[800px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
    <div className="space-y-3">
    <LivePitch home={e.ctx.home} away={e.ctx.away} world={world} ownerSide={match.side} interactive={started&&!match.result} onPlayer={id=>{setSpeed(0);setSelectedPlayer(id);setDrawer(true);}}/>
    {!started && !match.result && <Card className="space-y-2 text-sm"><h2 className="font-medium">{fa ? 'گزارش پیش از بازی کارکنان' : 'Pre-match staff report'}</h2>
      <p>{fa ? 'آنالیزور' : 'Analyst'} L{staff.analyst}: {fa ? 'کانتر' : 'Counter'} {report.counter > 0 ? '+' : ''}{report.counter} · {pct(report.accuracy)}</p>
      <p>{fa ? 'بدنساز' : 'Fitness'} L{staff.fitness}: {Math.round(avgStamina)}% · {fa ? 'کاهش خستگی' : 'Drain cut'} {pct(-FITNESS_LEVELS[staff.fitness].drainCut)}</p>
      <p>{fa ? 'پزشک' : 'Medical'} L{staff.medical}: {fa ? 'کاهش مصدومیت' : 'Injury cut'} {pct(-MEDICAL_LEVELS[staff.medical].liveInjuryCut)}</p>
      <p>{fa ? 'آکادمی' : 'Academy'} L{staff.academy}: XP +{pct(ACADEMY_LEVELS[staff.academy].matchXpBonus)}</p>
      <p>{fa ? 'استعدادیابی' : 'Scouting'} L{report.scoutLevel}: {report.traits} {fa ? 'ویژگی' : 'traits'}</p>
    </Card>}
    {!match.result ? <div className="grid grid-cols-5 gap-1">
      {([0,1,2,4] as const).map(s => <Button key={s} className="px-1" variant={speed === s ? 'primary' : 'secondary'} disabled={paused && s !== 0} onClick={() => { if (s) setStarted(true); setSpeed(s); }}>{s ? s + 'x' : fa ? 'توقف' : 'Pause'}</Button>)}
      <Button className="px-1" variant="secondary" disabled={paused} onClick={() => { setStarted(true); finish(true); }}>{fa ? 'رد' : 'Skip'}</Button>
    </div> : <Button className="w-full" busy={saving || busy} disabled={!!match.settled} onClick={() => setPostOpen(true)}>{match.settled ? (fa ? 'ثبت شد' : 'Saved') : (fa ? 'ثبت نتیجه و ادامه' : 'Save result & advance')}</Button>}
    {!match.result && e.minute === 45 && speed === 0 && <HalftimePanel session={match.session} side={match.side} onReview={id=>{setSelectedPlayer(id);setDrawer(true);}} onResume={()=>setSpeed(1)}/>}
    {match.result?.penalties && <PenaltyShootoutView result={match.result} team={team} world={world} homeClubId={fixture.homeClubId} awayClubId={fixture.awayClubId}/>}
    {postOpen && match.result && !match.settled && <PostMatchModal world={world} fixture={fixture} result={match.result} busy={saving || busy} onClose={()=>setPostOpen(false)} onConfirm={()=>void settle()}/>}
    {!match.result && started && <Button className="w-full" variant="secondary" onClick={() => { setSpeed(0); setDrawer(true); setSelectedPlayer(undefined); }}>{fa ? 'تعویض و تاکتیک' : 'Subs & tactics'}</Button>}
    {!match.result && activeAdvice.map(a => <StaffAdviceChip key={a.id} advice={a} {...(typeof a.payload.playerId === 'string' ? { playerName: lookup(a.payload.playerId) } : {})} onApply={() => showAdvice(a)} onDismiss={() => dismiss(a)}/>)}
    {drawer && <MatchSubsTacticsDrawer open session={match.session} side={match.side} {...(selectedPlayer ? {initialPlayerId:selectedPlayer} : {})} onClose={() => setDrawer(false)} onCommand={command}/>}
    <InjuryTriageModal advice={triage} playerName={lookup(knockId)} medicalLevel={staff.medical} goalkeeperCrisis={knocked?.position === 'GK' && !reserveKeeper} canSub={!!knocked && team.bench.some(p => knocked.position === 'GK' ? p.primaryPosition === 'GK' : p.primaryPosition !== 'GK')} onClose={() => setTriage(null)}
      onContinue={() => { if (triage) { command({minute:commandMinute(match.session),type:'triage',payload:{clubId:team.club.id,mode:'MANUAL',playerId:knockId}}); dismiss(triage); } setTriage(null); }}
      onSub={() => { if (triage) dismiss(triage); setSelectedPlayer(knockId); setDrawer(true); setTriage(null); }}/>
    {commandError && <p role="alert" className="text-critical text-sm">{commandError}</p>}
    {settlementError && <p role="alert" className="text-sm text-critical">{settlementError}</p>}
    </div><aside className="space-y-3">
    <Card className="space-y-2"><h2 className="font-medium">{fa ? 'رویدادها' : 'Match events'}</h2>
      <div ref={feed} className="max-h-64 overflow-y-auto space-y-1 text-sm" role="log" aria-live="off">
        {result.events.map(event => <div key={event.id} className="flex gap-2 border-b border-border py-1"><span className="w-10 shrink-0 text-muted">{event.minute}′</span><span className="min-w-0 flex-1">{label(event.type)} {lookup(event.playerId)}</span>{event.clubId && <span className="text-muted">{world.clubs[event.clubId]?.shortName}</span>}</div>)}
        {!result.events.length && <p className="text-muted">{fa ? 'مسابقه هنوز شروع نشده' : 'Awaiting kickoff'}</p>}
      </div>
    </Card>
    <Card className="space-y-2"><h2 className="font-medium">{fa ? 'استقامت ترکیب' : 'XI stamina'}</h2>
      {team.xi.map(a => <div key={a.player.id} className="flex items-center gap-2"><PlayerPortrait player={a.player} world={world} resolved={portraits.get(a.player.id)} className="w-9"/><div className="flex-1"><StatBar label={a.position + ' · ' + a.player.name} value={Math.round(a.stamina)} tone={a.stamina <= 40 ? 'critical' : a.stamina <= 55 ? 'tactical' : 'neutral'}/></div></div>)}
    </Card>
    </aside></div>
  </section>;
}
export function MatchLiveScreen({ store = gameStore, onFinished }: { store?: GameStore; onFinished?: (result: MatchResult) => void }) {
  const { world, deferred } = useGameStore(store), fa = getLocale() === 'fa';
  if (!world || !deferred) return <EmptyState title={fa ? 'مسابقه زنده‌ای وجود ندارد' : 'No live fixture'} />;
  return <MatchPanel key={world.careerSeed + ':' + deferred.id} world={world} fixture={deferred} store={store} {...(onFinished ? { onFinished } : {})}/>;
}
