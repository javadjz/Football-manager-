import { useState } from 'react';
import { AcademyScreen } from './AcademyScreen';
import { dayIndexToUtcDate, COMPETITION_CALENDAR } from '@/engine/calendar';
import { getAcademyPromotionQueue } from '@/engine/rules/scoutingAcademy';
import { countSquadGoalkeepers } from '@/engine/rules/squadGuards';
import type { WorldState, MatchFixture } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, Chip, EmptyState } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
import type { AppRoute } from '../AppShell';
export function nextClubFixture(world: WorldState): MatchFixture | undefined {
  return [
    ...Object.values(world.competitions.leagues),
    ...Object.values(world.competitions.cups),
    ...(world.competitions.ucl ? [world.competitions.ucl] : []),
  ]
    .flatMap((c) =>
      c.fixtures.filter(
        (f) =>
          f.season === world.calendar.season &&
          f.dayIndex >= world.calendar.dayIndex &&
          !c.results[f.id] &&
          (f.homeClubId === world.playerClubId || f.awayClubId === world.playerClubId),
      ),
    )
    .sort((a, b) => a.dayIndex - b.dayIndex || a.id.localeCompare(b.id))[0];
}
export interface DashboardScreenProps {
  store?: GameStore;
  navigate?: (route: AppRoute) => void;
  onAcademyQueue?: () => void;
}
export function DashboardScreen({ store = gameStore, navigate, onAcademyQueue }: DashboardScreenProps) {
  const { world, busy, navigationBlocked, paused, deferred, actions } = useGameStore(store),
    fa = getLocale() === 'fa';
  const [resolveQueue,setResolveQueue]=useState(false);
  if(resolveQueue)return <AcademyScreen store={store} initialQueue onBack={()=>setResolveQueue(false)}/>;
  if (!world) return <EmptyState title={fa ? 'بازی فعال نیست' : 'No active career'} />;
  const c = world.clubs[world.playerClubId]!,
    date = dayIndexToUtcDate(world.calendar.utcYear, world.calendar.dayIndex);
  const week = COMPETITION_CALENDAR.find(
    (w) => world.calendar.dayIndex >= w.startDay && world.calendar.dayIndex <= w.endDay,
  );
  const fixture = deferred ?? nextClubFixture(world),
    home = fixture?.homeClubId === c.id,
    opponent = fixture ? world.clubs[home ? fixture.awayClubId : fixture.homeClubId] : undefined;
  const youth = getAcademyPromotionQueue(c, world.players);
  const gks = countSquadGoalkeepers(c, world.players);
  const blockers = [
    ...(youth.length
      ? [
          {
            label: (fa ? 'آکادمی ۲۱ سال' : 'Academy 21+') + ' · ' + youth.length,
            action: onAcademyQueue ?? (() => setResolveQueue(true)),
          },
        ]
      : []),
    ...(c.squadIds.length > 28 || c.squadIds.length < 18
      ? [
          {
            label: (fa ? 'تعداد بازیکنان' : 'Squad size') + ' · ' + c.squadIds.length,
            action: () => setResolveQueue(true),
          },
        ]
      : []),
    ...(gks < 3 ? [{ label: 'GK · ' + gks + '/3', action: () => setResolveQueue(true) }] : []),
  ];
  const alerts = (world.inbox ?? []).filter((a) => !a.read);
  const advance = async () => {
    if (deferred) {
      navigate?.('match');
      return;
    }
    try {
      const result = await actions.advance();
      if (result.deferred) navigate?.('match');
    } catch {
      /* Store exposes the error to AppShell. */
    }
  };
  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{c.name}</h1>
          <p className="mt-1 text-sm text-muted tabular-nums" dir="ltr">
            {String(date.year)}-{String(date.month).padStart(2, '0')}-{String(date.day).padStart(2, '0')} UTC
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          <Badge>CW{world.calendar.currentCW}</Badge>
          {week?.week && <Badge>W{week.week}</Badge>}
          <Badge>{fixture ? 'Slot ' + fixture.slot : fa ? 'استراحت' : 'Rest'}</Badge>
        </div>
      </header>
      <Card className="space-y-3">
        <h2 className="text-sm text-muted">{fa ? 'مسابقه بعدی' : 'Next match'}</h2>
        {fixture && opponent ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-semibold">{opponent.name}</h3>
              <Badge>
                {fixture.isNeutralFinal
                  ? fa
                    ? 'بی‌طرف'
                    : 'Neutral'
                  : home
                    ? fa
                      ? 'خانه'
                      : 'Home'
                    : fa
                      ? 'خارج'
                      : 'Away'}
              </Badge>
            </div>
            <p className="text-sm text-muted">
              {fixture.competitionId} · {fa ? 'روز' : 'Day'} {fixture.dayIndex}
            </p>
          </>
        ) : (
          <p>{fa ? 'مسابقه‌ای برنامه‌ریزی نشده' : 'No scheduled match'}</p>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-sm text-muted">{fa ? 'موجودی' : 'Cash'}</p>
          <p className={'mt-2 text-xl font-semibold ' + (c.cash < 0 ? 'text-critical' : '')}>
            €{c.cash.toFixed(2)}M
          </p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{fa ? 'بودجه اختصاصی استعدادیابی' : 'Restricted scouting'}</p>
          <p className="mt-2 text-xl font-semibold">€{c.restrictedScoutingBudget.toFixed(2)}M</p>
        </Card>
      </div>
      {c.cash < 0 && (
        <Card role="alert" className="border-critical text-critical text-sm">
          {fa
            ? 'بدهی: خرید، مأموریت و ارتقا مسدود است.'
            : 'Debt lock: purchases, missions and upgrades are blocked.'}
        </Card>
      )}
      {!!blockers.length && (
        <Card role="alert">
          <h2 className="text-sm font-medium text-critical">
            {fa ? 'موارد ضروری پیش از ادامه' : 'Resolve before advancing'}
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {blockers.map((b) => (
              <Chip key={b.label} tone="critical" onClick={b.action}>
                {b.label}
              </Chip>
            ))}
          </div>
        </Card>
      )}
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="font-medium">{fa ? 'صندوق پیام‌ها' : 'Inbox'}</h2>
          <Badge tone={alerts.length ? 'info' : 'neutral'}>{alerts.length}</Badge>
        </div>
        {alerts.map((a) => (
          <div
            key={a.id}
            className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2"
          >
            <span className="text-sm">{a.message}</span>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void actions
                  .update('read:' + a.id, (s) => ({
                    ...s,
                    inbox: s.inbox?.map((x) => (x.id === a.id ? { ...x, read: true } : x)),
                  }))
                  .catch(() => {})
              }
            >
              {fa ? 'خوانده شد' : 'Read'}
            </Button>
          </div>
        ))}
      </Card>
      <Button
        className="w-full"
        busy={busy}
        disabled={navigationBlocked || paused || blockers.length > 0}
        onClick={() => void advance()}
      >
        {deferred ? (fa ? 'ورود به مسابقه' : 'Enter match') : fa ? 'ادامه' : 'Advance'}
      </Button>
    </div>
  );
}
