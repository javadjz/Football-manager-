import { useState } from 'react';
import { calculateOVR } from '@/engine/math/ovr';
import { computeSectionAverages, SKILL_CATEGORIES, SKILLS_BY_CATEGORY } from '@/engine/math/skills';
import { applyProfileAction, profileBids, profileDepartureBlock, profileReleaseFee, profileRenewalQuote, profileTraits, type ProfileAction } from '@/engine/rules/playerProfileActions';
import { recentlySignedLock } from '@/engine/rules/squadGuards';
import { getCareerAbsoluteDay } from '@/engine/rules/transfersLoans';
import { portraitResolver } from '@/game/portraits/portraitResolver';
import { FictionalPortrait } from '@/game/portraits/FictionalPortrait';
import type { Player, PortraitRef, SkillCategory, WorldState } from '@/engine/types';
import { dir, getLocale } from '@/i18n';
import { Badge, Button, Card, Modal, StatBar } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';

const categoryNames: Record<SkillCategory, string> = {
  pace: 'سرعت', physical: 'بدنی', shooting: 'شوت', passing: 'پاس', dribbling: 'دریبل',
  defending: 'دفاع', mental: 'ذهنی', goalkeeping: 'دروازه‌بانی',
};
const traitNames = {
  bigMatches: 'بازی‌های بزرگ', consistency: 'ثبات', discipline: 'انضباط', injuryProneness: 'ریسک مصدومیت',
  teamwork: 'کار تیمی', ambition: 'جاه‌طلبی', loyalty: 'وفاداری', adaptability: 'سازگاری',
} as const;
const ambitionNames = { low: 'کم', medium: 'متوسط', high: 'زیاد', very_high: 'بسیار زیاد' } as const;
const humanize = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
const money = (value: number) => '€' + value.toFixed(3) + 'M';
type ActionKind = 'renew' | 'transfer' | 'loan' | 'farewell' | 'release';

export interface PlayerProfileModalProps {
  playerId: string | null;
  onClose: () => void;
  store?: GameStore;
  /** Resolve only locally installed, approved catalog assets; never generate a face here. */
  resolvePortraitUrl?: (ref: PortraitRef) => string | undefined;
}

function PortraitSlot({ player, world, resolvePortraitUrl }: {
  player: Player; world: WorldState; resolvePortraitUrl?: PlayerProfileModalProps['resolvePortraitUrl'];
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const colors = (player.clubId ? world.clubs[player.clubId]?.colors : undefined) ?? { primary: '#15151a', secondary: '#8e8e96' };
  const roster = Object.values(world.players).filter(p => player.clubId ? p.clubId === player.clubId : !p.clubId && p.nationality === player.nationality && p.portrait.isPortraitRevealed);
  const resolved = portraitResolver.resolveRoster([...roster, player], player.clubId ?? player.nationality, colors).get(player.id);
  const url = (player.portrait.isPortraitRevealed ? resolvePortraitUrl?.(player.portrait) : undefined) ?? resolved?.url;
  return <div className="w-24 shrink-0 overflow-hidden rounded-md border border-border bg-background">
    {url && failedUrl !== url
      ? <img src={url} alt={player.name} onError={() => setFailedUrl(url)} className="aspect-[100/112] w-full object-contain" />
      : <FictionalPortrait player={{ ...player, portrait: { ...player.portrait, isPortraitRevealed: false } }} colors={colors} number={resolved?.number} className="w-full" />}
  </div>;
}

function ProfileContent({ player, world, store, onClose, resolvePortraitUrl }: {
  player: Player; world: WorldState; store: GameStore; onClose: () => void; resolvePortraitUrl?: PlayerProfileModalProps['resolvePortraitUrl'];
}) {
  const { busy, navigationBlocked, actions } = useGameStore(store), fa = getLocale() === 'fa';
  const [expanded, setExpanded] = useState<SkillCategory[]>([]);
  const [confirmation, setConfirmation] = useState<ActionKind | null>(null);
  const [buyer, setBuyer] = useState('');
  const [message, setMessage] = useState('');
  const club = world.clubs[world.playerClubId]!;
  const owned = player.clubId === club.id && [...club.squadIds, ...club.academyIds].includes(player.id);
  const isLocked = busy || navigationBlocked;
  const pending = player.contract.hasPendingTransfer || Object.values(world.offers).some(o => o.playerId === player.id && o.status === 'pending');
  const contractLocked = !!player.contract.loan || pending;
  const departureBlock = owned ? profileDepartureBlock(world, club, player) : 'Not your player';
  const quote = profileRenewalQuote(world, player), releaseFee = profileReleaseFee(world, player);
  const averages = computeSectionAverages(player.skills), traits = profileTraits(world, player);
  const bids = confirmation === 'transfer' || confirmation === 'loan' ? profileBids(world, player, confirmation) : [];
  const selectedBid = bids.find(bid => bid.toClubId === buyer) ?? bids[0];
  const apply = (action: ProfileAction) => {
    setMessage('');
    void actions.update('player-profile:' + player.id, state => applyProfileAction(state, player.id, action))
      .then(() => {
        setConfirmation(null);
        if (action.kind === 'release') onClose();
        else setMessage(action.kind === 'transfer' || action.kind === 'loan' ? (fa ? 'پیشنهاد در صف پایان روز ثبت شد.' : 'Offer queued for end-of-day resolution.') : (fa ? 'ذخیره شد.' : 'Saved.'));
      }).catch(error => setMessage(error instanceof Error ? error.message : String(error)));
  };
  const labels: Record<ActionKind, string> = { renew: fa ? 'تمدید' : 'Renew', transfer: fa ? 'فروش' : 'Sell', loan: fa ? 'قرضی' : 'Loan', farewell: fa ? 'قرارداد خداحافظی' : 'Farewell', release: fa ? 'آزادسازی' : 'Release' };

  return <div dir={dir()} className="space-y-3">
    <Card className="flex items-start gap-3 p-3">
      <PortraitSlot player={player} world={world} {...(resolvePortraitUrl ? { resolvePortraitUrl } : {})} />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2"><Badge>{player.primaryPosition}</Badge><span className="text-2xl font-semibold tabular-nums">{calculateOVR(player.skills, player.primaryPosition)}</span><Badge>{player.nationality}</Badge></div>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-muted">{fa ? 'سن' : 'Age'}</dt><dd>{player.age}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">{fa ? 'پا' : 'Foot'}</dt><dd>{fa ? (player.preferredFoot === 'left' ? 'چپ' : 'راست') : humanize(player.preferredFoot)}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">{fa ? 'پای ضعیف' : 'Weak foot'}</dt><dd aria-label={player.weakFootStars + '/5'}>{'★'.repeat(player.weakFootStars)}{'☆'.repeat(5 - player.weakFootStars)}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">{fa ? 'قد' : 'Height'}</dt><dd>{player.heightCm ? player.heightCm + ' cm' : (fa ? 'ثبت نشده' : 'Not recorded')}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">{fa ? 'پست دوم' : 'Secondary'}</dt><dd>{player.secondaryPositions.join(' / ') || '—'}</dd></div>
        </dl>
      </div>
    </Card>
    <Card className="space-y-2 text-sm">
      <h3 className="font-medium">{fa ? 'قرارداد و ویژگی‌ها' : 'Contract & traits'}</h3>
      <p>{money(player.contract.wage)} / {fa ? 'سال' : 'yr'} · {fa ? 'تا ژوئن' : 'Until June'} {player.contract.expiresJuneYear}</p>
      <p className="text-muted">{fa ? 'باشگاه مبدأ' : 'Origin club'}: {world.clubs[player.originClubId]?.name ?? player.originClubId}</p>
      <div className="flex flex-wrap gap-1">
        {player.playerTraits.map(value => <Badge key={value}>{humanize(value)}</Badge>)}
        {player.linePerkId && <Badge tone="info">{humanize(player.linePerkId)}</Badge>}
        {recentlySignedLock(player, getCareerAbsoluteDay(world)) && <Badge tone="tactical">{fa ? 'قفل انتقال' : 'Signed lock'} · {Math.max(0, (player.recentlySignedUntilDay ?? 0) - getCareerAbsoluteDay(world))}d</Badge>}
        {pending && <Badge tone="tactical">{fa ? 'انتقال در انتظار' : 'Pending transfer'}</Badge>}
        {player.contract.loan && <Badge tone="info">{fa ? 'قرضی' : 'Loan'} · S{player.contract.loan.returnSeason}/{player.contract.loan.returnSlot}</Badge>}
        {player.contract.isOnFarewellContract && <Badge tone="tactical">{labels.farewell} · S{player.contract.farewellEndSeason ?? '—'}</Badge>}
      </div>
    </Card>
    <Card className="space-y-2">
      <h3 className="font-medium">{fa ? 'مهارت‌ها' : 'Skills'} · 48</h3>
      {SKILL_CATEGORIES.map(category => {
        const open = expanded.includes(category);
        return <div key={category} className="border-b border-border last:border-b-0">
          <button type="button" className="flex min-h-11 w-full items-center gap-3 py-2 text-start" aria-expanded={open} onClick={() => setExpanded(old => open ? old.filter(x => x !== category) : [...old, category])}>
            <div className="min-w-0 flex-1"><StatBar label={fa ? categoryNames[category] : humanize(category)} value={Math.round(averages[category])} max={99} /></div><span className="text-muted">{open ? '−' : '+'}</span>
          </button>
          {open && <div className="space-y-2 pb-3 ps-2">{SKILLS_BY_CATEGORY[category].map(skill => <StatBar key={skill} label={humanize(skill)} value={player.skills[skill]} min={1} max={99} />)}</div>}
        </div>;
      })}
    </Card>
    <Card className="space-y-2">
      <h3 className="font-medium">{fa ? 'ویژگی‌های زنده و گزارش استعداد' : 'Live traits & scouting'}</h3>
      {(Object.keys(traits) as (keyof typeof traits)[]).filter(key => key !== 'ambition').map(key => (
        <StatBar key={key} label={fa ? traitNames[key] : humanize(key)} value={Math.round(Number(traits[key]))} min={1} max={99} />
      ))}
      <div className="flex items-center justify-between gap-2 text-sm"><span className="text-muted">{fa ? 'جاه‌طلبی (تخمینی)' : 'Ambition (scouted)'}</span><Badge>{fa ? ambitionNames[traits.ambition] : humanize(traits.ambition)}</Badge></div>
    </Card>
    {owned && <Card className="space-y-3">
      <h3 className="font-medium">{fa ? 'مدیریت بازیکن' : 'Player management'}</h3>
      {departureBlock && <p className="text-sm text-tactical">{departureBlock}</p>}
      <div className="grid grid-cols-2 gap-2">
        {(['renew', 'transfer', 'loan', 'farewell', 'release'] as const).map(kind => <Button key={kind} variant={kind === 'release' ? 'danger' : 'secondary'} disabled={isLocked || contractLocked || ((kind === 'transfer' || kind === 'loan' || kind === 'release') && !!departureBlock) || ((kind === 'renew' || kind === 'farewell') && player.contract.isOnFarewellContract)}
          onClick={() => { setConfirmation(kind); setBuyer(''); setMessage(''); }}>{labels[kind]}</Button>)}
      </div>
      <label className="block space-y-2">
        <span className="text-sm text-muted">{fa ? 'تمرکز فردی' : 'Individual focus'}</span>
        <select disabled={isLocked} value={club.individualFocusMap[player.id] ?? ''} className="min-h-11 w-full rounded border border-border bg-background px-2 text-sm" onChange={e => apply({ kind: 'focus', category: (e.target.value || null) as SkillCategory | null })}>
          <option value="">{fa ? 'بدون تمرکز' : 'None'}</option>
          {SKILL_CATEGORIES.map(category => <option key={category} value={category}>{fa ? categoryNames[category] : humanize(category)}</option>)}
        </select>
      </label>
      {confirmation && <Card className="space-y-3 bg-background p-3">
        <h4 className="font-medium">{labels[confirmation]}?</h4>
        {confirmation === 'renew' && <p className="text-sm">{fa ? 'قرارداد تا ژوئن' : 'Expires June'} {quote.expiresJuneYear} · {money(quote.wage)}/yr · {fa ? 'پاداش امضا' : 'Signing bonus'} {money(quote.bonus)}</p>}
        {confirmation === 'farewell' && <p className="text-sm text-tactical">{fa ? 'بازیکن در پایان فصل تعیین‌شده بازنشسته و ریجن جایگزین می‌شود.' : 'The player retires at the scheduled season end and is replaced by a regen.'}</p>}
        {confirmation === 'release' && <p className="text-sm text-critical">{fa ? 'پرداخت غرامت و انتقال به بازیکنان آزاد:' : 'Severance to release into free agents:'} {money(releaseFee)}</p>}
        {(confirmation === 'transfer' || confirmation === 'loan') && (selectedBid ? <label className="block space-y-2 text-sm">
          <span className="text-muted">{fa ? 'پیشنهاد باشگاه' : 'Club bid'}</span>
          <select className="min-h-11 w-full rounded border border-border bg-background px-2" value={selectedBid.toClubId} onChange={e => setBuyer(e.target.value)}>
            {bids.map(bid => <option key={bid.id} value={bid.toClubId}>{world.clubs[bid.toClubId]?.name} · {money(bid.fee)}</option>)}
          </select>
          <span>{confirmation === 'loan' ? (fa ? 'باشگاه مقصد ۱۰۰٪ دستمزد را پرداخت می‌کند.' : 'Borrower pays 100% of wages.') : (fa ? 'مبلغ انتقال در پایان روز تعیین می‌شود.' : 'Transfer settles at end of day.')}</span>
        </label> : <p className="text-sm text-muted">{fa ? 'در حال حاضر پیشنهاد معتبر وجود ندارد؛ پنجره انتقال و محدودیت ترکیب بررسی شدند.' : 'No eligible bids currently available (window, squad and buyer checks applied).'}</p>)}
        <div className="flex gap-2">
          <Button className="flex-1" variant="secondary" disabled={isLocked} onClick={() => setConfirmation(null)}>{fa ? 'انصراف' : 'Cancel'}</Button>
          <Button className="flex-1" disabled={isLocked || ((confirmation === 'transfer' || confirmation === 'loan') && !selectedBid) || (confirmation === 'release' && club.cash < releaseFee) || (confirmation === 'renew' && (club.cash < quote.bonus || quote.expiresJuneYear > world.calendar.utcYear + 5))} onClick={() => {
            if (confirmation === 'transfer' || confirmation === 'loan') { if (selectedBid) apply({ kind: confirmation, buyerId: selectedBid.toClubId }); }
            else apply({ kind: confirmation });
          }}>{fa ? 'تأیید' : 'Confirm'}</Button>
        </div>
      </Card>}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </Card>}
  </div>;
}

export function PlayerProfileModal({ playerId, onClose, store = gameStore, resolvePortraitUrl }: PlayerProfileModalProps) {
  const { world, busy } = useGameStore(store);
  const player = playerId ? world?.players[playerId] : undefined;
  return <Modal open={!!playerId && !!player && !!world} onClose={onClose} dismissible={!busy} title={player?.name ?? ''}>
    {world && player && <ProfileContent key={player.id} player={player} world={world} store={store} onClose={onClose} {...(resolvePortraitUrl ? { resolvePortraitUrl } : {})} />}
  </Modal>;
}
