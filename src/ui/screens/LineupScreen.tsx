import { useMemo, useState } from 'react';
import { FORMATIONS } from '@/engine/config/formations';
import { calculateEffectiveOVR, calculateOVR } from '@/engine/math/ovr';
import { calculatePerkScale, resolveActiveLineLeaders } from '@/engine/math/tactics';
import { autoFixLineup } from '@/engine/rules/squadGuards';
import { defaultClubTactics, selectClubLineup } from '@/engine/rules/clubSelection';
import {
  FORMATION_IDS,
  type ClubTactics,
  type FormationId,
  type MatchFixture,
  type WorldState,
} from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, PlayerPortrait, resolvePlayerPortraits } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
import { nextClubFixture } from './DashboardScreen';
export function lineupFixture(world: WorldState): MatchFixture {
  const fixture = nextClubFixture(world);
  if (fixture) return fixture;
  const club = world.clubs[world.playerClubId]!;
  return {
    id: 'training-preview',
    competitionId: club.leagueId,
    competitionType: 'league',
    season: world.calendar.season,
    slot: 'A',
    dayIndex: world.calendar.dayIndex,
    homeClubId: club.id,
    awayClubId: world.competitions.leagues[club.leagueId]!.clubIds.find((id) => id !== club.id)!,
  };
}
export function LineupScreen({ store = gameStore, onBack }: { store?: GameStore; onBack?: () => void }) {
  const { world, busy, actions } = useGameStore(store),
    fa = getLocale() === 'fa';
  const base = useMemo(
    () =>
      world
        ? (world.clubs[world.playerClubId]!.tactics ??
          defaultClubTactics(world.clubs[world.playerClubId]!, world.players, lineupFixture(world)))
        : null,
    [world],
  );
  const [draft, setDraft] = useState<ClubTactics | null>(null),
    [selected, setSelected] = useState<string | null>(null);
  if (!world || !base) return <EmptyState title={fa ? 'بازی فعال نیست' : 'No active career'} />;
  const club = world.clubs[world.playerClubId]!,
    fixture = lineupFixture(world),
    tactics = draft ?? base,
    formation = FORMATIONS[tactics.formationId];
  const selection = selectClubLineup(club, world.players, fixture, tactics);
  const leaders = resolveActiveLineLeaders(
    selection.xi.map(({ player, slotPosition }) => ({
      playerId: player.id,
      primaryPosition: player.primaryPosition,
      slotPosition,
      ovr: calculateOVR(player.skills, player.primaryPosition),
      leadership: player.skills.leadership,
      apps: 0,
      linePerkId: player.linePerkId,
    })),
  );
  const swap = (id: string) => {
    if (!selected) {
      setSelected(id);
      return;
    }
    if (selected === id) {
      setSelected(null);
      return;
    }
    const first = selected;
    setSelected(null);
    const replace = (pid: string) => (pid === id ? first : pid === first ? id : pid);
    setDraft({
      ...tactics,
      startingXI: tactics.startingXI.map((slot) => ({
        ...slot,
        playerId: replace(slot.playerId),
        roleId: slot.playerId === id || slot.playerId === first ? 'default' : slot.roleId,
      })),
      benchIds: tactics.benchIds.map(replace),
    });
  };
  const autoFix = () => {
    const result = autoFixLineup(club, selection.xi, selection.bench, fixture, world.players);
    const slots =
      result.xi.length === 11 && result.xi.every((x, i) => x.slotPosition === formation.slots[i]!.position)
        ? tactics.formationId
        : '4-4-2-flat';
    setDraft({
      ...tactics,
      formationId: slots,
      startingXI: result.xi.map((x) => ({
        playerId: x.player.id,
        position: x.slotPosition,
        roleId: 'default',
      })),
      benchIds: result.bench.map((p) => p.id),
    });
  };
  const save = () =>
    void actions
      .update('lineup', (s) => {
        const c = s.clubs[s.playerClubId]!;
        c.tactics = {
          ...tactics,
          linePerks: Object.fromEntries(Object.entries(leaders).map(([line, l]) => [line, l.linePerkId])),
        };
        return s;
      })
      .then(() => setDraft(null))
      .catch(() => {});
  const bench = tactics.benchIds.map((id) => world.players[id]).filter((p) => p !== undefined);
  const reserves = club.squadIds.filter(
    (id) => !tactics.startingXI.some((s) => s.playerId === id) && !tactics.benchIds.includes(id),
  );
  const portraits=resolvePlayerPortraits(world,club.squadIds.flatMap(id=>world.players[id]?[world.players[id]!]:[]));
  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{fa ? 'ترکیب اصلی' : 'Lineup'}</h1>
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            {fa ? 'بازگشت' : 'Back'}
          </Button>
        )}
      </header>
      <select
        aria-label={fa ? 'آرایش' : 'Formation'}
        className="min-h-11 w-full rounded border border-border bg-surface px-3"
        value={tactics.formationId}
        onChange={(e) => {
          setDraft(defaultClubTactics(club, world.players, fixture, e.target.value as FormationId));
          setSelected(null);
        }}
      >
        {FORMATION_IDS.map((id) => (
          <option key={id} value={id}>
            {FORMATIONS[id].name}
          </option>
        ))}
      </select>
      <div className="grid items-start gap-3 min-[700px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div
        className="football-pitch relative mx-auto min-h-[350px] w-full aspect-[4/3] max-w-3xl rounded-lg border border-border"
        dir="ltr"
      >
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full text-white opacity-60"
          viewBox="0 0 300 400"
          preserveAspectRatio="none"
          fill="none"
          stroke="currentColor"
        >
          <rect x="7" y="7" width="286" height="386" />
          <path d="M7 200H293M75 7V64H225V7M75 393V336H225V393M115 7V27H185V7M115 393V373H185V393" />
          <circle cx="150" cy="200" r="36" />
          <circle cx="150" cy="200" r="2" fill="currentColor" />
        </svg>
        {formation.slots.map((slot, i) => {
          const p = world.players[tactics.startingXI[i]?.playerId ?? ''];
          const eff = p ? calculateEffectiveOVR(p, slot.position) : null;
          return (
            <button
              key={slot.slotId}
              type="button"
              disabled={!p}
              aria-pressed={selected === p?.id}
              aria-label={slot.position + ' ' + (p?.name ?? 'Empty')}
              onClick={() => p && swap(p.id)}
              style={{ left: (6 + slot.x * 88) + '%', top: (5 + (1 - slot.y) * 90) + '%' }}
              className={
                'pitch-player absolute flex min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center px-1 pb-1 text-[10px] leading-tight ' +
                (selected === p?.id
                  ? 'outline-2 outline-offset-2 outline-white'
                  : '')
              }
            >
              {p&&<PlayerPortrait player={p} world={world} resolved={portraits.get(p.id)} className="w-7" cardFrame/>}
              <span className="font-bold">
                {slot.position} {eff?.ovr ?? '—'}
              </span>
              <span className="max-w-14 truncate">{p?.name.split(' ').at(-1)}</span>
              {!!eff?.penalty && <span className="text-tactical">−{Math.round(eff.penalty * 100)}%</span>}
            </button>
          );
        })}
      </div>
      <div className="space-y-3">
      <Card role="status" className={selection.valid ? '' : 'border-critical'}>
        <div className="flex items-center justify-between gap-2">
          <span className={selection.valid ? 'text-info' : 'text-critical'}>
            {selection.valid
              ? fa
                ? 'ترکیب معتبر'
                : 'Pre-kickoff valid'
              : fa
                ? 'ترکیب نامعتبر'
                : 'Pre-kickoff guard'}
          </span>
          <Button variant="secondary" onClick={autoFix}>
            {fa ? 'اصلاح خودکار' : 'Auto-Fix'}
          </Button>
        </div>
        {!selection.valid && (
          <p className="text-xs text-critical">{selection.issues.map((i) => i.code).join(' · ')}</p>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-2">
        {(['GK', 'DEF', 'MID', 'ATK'] as const).map((line) => {
          const leader = leaders[line];
          return (
            <Card key={line} className="p-2 text-xs">
              <Badge>{line}</Badge>
              <p className="mt-1 truncate">{leader ? world.players[leader.playerId]?.name : '—'}</p>
              {leader && (
                <Badge tone="info">
                  {leader.linePerkId} · {calculatePerkScale(leader.leadership).toFixed(2)}×
                </Badge>
              )}
            </Card>
          );
        })}
      </div>
      <Card>
        <h2 className="mb-2 font-medium">
          {fa ? 'نیمکت' : 'Bench'} · {bench.length}/9
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {bench.map((p) => (
            <Button
              variant={selected === p.id ? 'primary' : 'secondary'}
              key={p.id}
              onClick={() => swap(p.id)}
              className="justify-start px-2 text-xs"
            >
              <PlayerPortrait player={p} world={world} resolved={portraits.get(p.id)} className="w-7" cardFrame/>
              <span>{p.primaryPosition}</span>
              <span className="truncate">{p.name}</span>
            </Button>
          ))}
        </div>
        {reserves.length > 0 && (
          <>
            <h3 className="mt-3 text-sm text-muted">{fa ? 'ذخیره‌ها' : 'Reserves'}</h3>
            <div className="grid grid-cols-2 gap-2">
              {reserves.map((id) => (
                <Button
                  key={id}
                  variant={selected === id ? 'primary' : 'secondary'}
                  onClick={() => swap(id)}
                  className="justify-start px-2 text-xs truncate"
                >
                  {world.players[id]?.name}
                </Button>
              ))}
            </div>
          </>
        )}
      </Card>
      <Button className="w-full" busy={busy} disabled={!selection.valid} onClick={save}>
        {fa ? 'ذخیره ترکیب' : 'Save lineup'}
      </Button>
      </div></div>
    </section>
  );
}
