import { audioAdapter } from '@/audio/audioAdapter';
import { useMemo, useState } from 'react';
import { POSITION_LINE } from '@/engine/config/ovrWeights';
import { calculateOVR } from '@/engine/math/ovr';
import { recentlySignedLock } from '@/engine/rules/squadGuards';
import { getCareerAbsoluteDay } from '@/engine/rules/transfersLoans';
import { LineupScreen } from './LineupScreen';
import { TacticsScreen } from './TacticsScreen';
import { PlayerProfileModal } from './PlayerProfileModal';
import { getLocale } from '@/i18n';
import type { Player, WorldState } from '@/engine/types';
import { Badge, Button, Card, Chip, EmptyState, StatBar, PlayerPortrait, resolvePlayerPortraits } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
const filters = ['All', 'GK', 'DEF', 'MID', 'ATK', 'U21', 'Expiring'] as const;
type Filter = (typeof filters)[number];
type Sort = 'ovr' | 'age' | 'wage' | 'stamina' | 'name';
export function recentForm(world: WorldState) {
  const games = [
    ...Object.values(world.competitions.leagues),
    ...Object.values(world.competitions.cups),
    ...(world.competitions.ucl ? [world.competitions.ucl] : []),
  ]
    .flatMap((c) =>
      c.fixtures
        .filter((f) => f.homeClubId === world.playerClubId || f.awayClubId === world.playerClubId)
        .flatMap((f) => (c.results[f.id] ? [{ day: f.dayIndex, result: c.results[f.id]! }] : [])),
    )
    .sort((a, b) => b.day - a.day)
    .slice(0, 5);
  const values: Record<string, number[]> = {};
  for (const g of games)
    for (const l of g.result.playerLines) if (l.minutesPlayed > 0) (values[l.playerId] ??= []).push(l.rating);
  return Object.fromEntries(
    Object.entries(values).map(([id, a]) => [id, a.reduce((x, y) => x + y, 0) / a.length]),
  );
}
export function SquadScreen({
  store = gameStore,
  onLineup,
  onPlayer,
}: {
  store?: GameStore;
  onLineup?: () => void;
  onPlayer?: (id: string) => void;
}) {
  const { world } = useGameStore(store),
    fa = getLocale() === 'fa';
  const [showLineup, setShowLineup] = useState(false);
  const [showTactics, setShowTactics] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('All'),
    [sort, setSort] = useState<Sort>('ovr'),
    [ascending, setAscending] = useState(false);
  const form = useMemo(() => (world ? recentForm(world) : {}), [world]);
  if (showTactics) return <TacticsScreen store={store} onBack={() => setShowTactics(false)} />;
  if (showLineup) return <LineupScreen store={store} onBack={() => setShowLineup(false)} />;
  if (!world) return <EmptyState title={fa ? 'بازی فعال نیست' : 'No active career'} />;
  const club = world.clubs[world.playerClubId]!,
    day = getCareerAbsoluteDay(world);
  const score = (p: Player) =>
    sort === 'ovr'
      ? calculateOVR(p.skills, p.primaryPosition)
      : sort === 'age'
        ? p.age
        : sort === 'wage'
          ? p.contract.wage
          : sort === 'stamina'
            ? (p.staminaNow ?? 100)
            : 0;
  const list = club.squadIds
    .map((id) => world.players[id]!)
    .filter(
      (p) =>
        filter === 'All' ||
        (filter === 'U21'
          ? p.age < 21
          : filter === 'Expiring'
            ? p.contract.expiresJuneYear <= world.calendar.utcYear + 1
            : POSITION_LINE[p.primaryPosition] === filter),
    )
    .sort(
      (a, b) =>
        (ascending ? 1 : -1) * (sort === 'name' ? a.name.localeCompare(b.name) : score(a) - score(b)) ||
        a.id.localeCompare(b.id),
    );
  const portraits=resolvePlayerPortraits(world,list);
  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{fa ? 'ترکیب تیم' : 'Squad'}</h1>
          <p className="text-sm text-muted">{club.squadIds.length}/28</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onLineup ?? (() => setShowLineup(true))}>
            {fa ? 'زمین بازی' : 'Lineup'}
          </Button>
          <Button variant="secondary" onClick={() => setShowTactics(true)}>
            {fa ? 'تاکتیک' : 'Tactics'}
          </Button>
        </div>
      </header>
      <div
        className="flex gap-2 overflow-x-auto pb-1"
        role="group"
        aria-label={fa ? 'فیلتر پست' : 'Position filters'}
      >
        {filters.map((f) => (
          <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>
            {f === 'All' && fa ? 'همه' : f === 'Expiring' && fa ? 'پایان قرارداد' : f}
          </Chip>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label className="text-sm text-muted" htmlFor="squad-sort">
          {fa ? 'مرتب‌سازی' : 'Sort'}
        </label>
        <select
          id="squad-sort"
          className="min-h-11 flex-1 rounded border border-border bg-surface px-2 text-sm"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
        >
          {(['ovr', 'age', 'wage', 'stamina', 'name'] as const).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <Button
          variant="secondary"
          aria-label={fa ? 'تغییر ترتیب' : 'Reverse order'}
          onClick={() => setAscending(!ascending)}
        >
          {ascending ? '↑' : '↓'}
        </Button>
      </div>
      {!list.length && <EmptyState title={fa ? 'بازیکنی یافت نشد' : 'No players match this filter'} />}
      <div className="grid gap-3 min-[700px]:grid-cols-2 min-[1050px]:grid-cols-3">
      {list.map((p) => {
        const statuses = [
          ...(p.injury && p.injury.recoveryDayIndex > world.calendar.dayIndex
            ? [fa ? 'مصدوم' : 'Injured']
            : []),
          ...(Object.values(p.discipline ?? {}).some((d) => d.suspensionMatches > 0)
            ? [fa ? 'محروم' : 'Suspended']
            : []),
          ...(p.contract.loan ? [fa ? 'قرضی' : 'Loaned'] : []),
          ...(recentlySignedLock(p, day) ? [fa ? 'قفل انتقال' : 'Signed lock'] : []),
          ...(p.linePerkId ? [fa ? 'مهارت ویژه' : 'Perk'] : []),
          ...(p.contract.hasPendingTransfer ? [fa ? 'انتقال در انتظار' : 'Pending'] : []),
        ];
        return (
          <Card key={p.id} className="space-y-2 p-3">
            <button
              type="button"
              onClick={() => { audioAdapter.playSfx('ui_tap'); if(onPlayer)onPlayer(p.id);else setProfileId(p.id); }}
              className="flex min-h-11 w-full items-center gap-3 text-start"
            >
              <PlayerPortrait player={p} world={world} resolved={portraits.get(p.id)} className="w-12" />
              <Badge>{p.primaryPosition}</Badge>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-medium">{p.name}</h3>
                <span className="text-xs text-muted">
                  {p.age} · €{p.contract.wage.toFixed(2)}M/yr
                </span>
              </div>
              <span className="text-lg font-semibold">{calculateOVR(p.skills, p.primaryPosition)}</span>
            </button>
            <div className="grid grid-cols-2 gap-3">
              <StatBar label={fa ? 'استقامت' : 'Stamina'} value={p.staminaNow ?? 100} />
              <div className="text-xs text-muted">
                {fa ? 'فرم' : 'Form'}{' '}
                <span className="text-foreground tabular-nums">{form[p.id]?.toFixed(1) ?? '—'}</span>
                <StatBar label={fa ? 'روحیه' : 'Morale'} value={p.morale ?? 50} />
              </div>
            </div>
            {statuses.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {statuses.map((s) => (
                  <Badge key={s} tone="tactical">
                    {s}
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        );
      })}
      </div>
      <PlayerProfileModal store={store} playerId={profileId} onClose={() => setProfileId(null)} />
    </section>
  );
}
