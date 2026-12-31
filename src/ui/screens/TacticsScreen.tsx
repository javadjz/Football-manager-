import { useMemo, useState } from 'react';
import { FORMATIONS } from '@/engine/config/formations';
import { POSITION_ROLES, POSITION_ROLE_IDS } from '@/engine/config/roles';
import { TACTICAL_COUNTER_MATRIX, TACTICAL_STYLES, TACTICAL_STYLE_IDS } from '@/engine/config/tactics';
import { TRAINING_MODE_CONFIG, INDIVIDUAL_FOCUS_XP_BONUS } from '@/engine/config/ageCurve';
import { calculateTacticalFit } from '@/engine/math/tactics';
import { calculatePenaltyScore, pickCaptain, pickFreeKickTaker, pickCornerLeftTaker, pickCornerRightTaker } from '@/engine/math/rating';
import { SKILL_CATEGORIES } from '@/engine/math/skills';
import { defaultClubTactics } from '@/engine/rules/clubSelection';
import { TRAINING_MODES, type Club, type ClubTactics, type Player, type TeamRoles, type WorldState, type PositionRoleId, type SkillCategory, type TacticalStyleId, type TrainingMode } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card, EmptyState, StatBar, Tabs } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
import { lineupFixture } from './LineupScreen';

const stylesFa: Record<TacticalStyleId, string> = {
  possession_control: 'کنترل مالکیت', gegenpress: 'پرس شدید', low_block_counter: 'دفاع فشرده و ضدحمله',
  wing_play: 'بازی از کناره‌ها', direct_route: 'بازی مستقیم', balanced_midblock: 'بلوک میانی متعادل',
};
const rolesFa: Record<PositionRoleId, string> = {
  default: 'پیش‌فرض', sweeper_keeper: 'دروازه‌بان پوششی', traditional_shot_stopper: 'دروازه‌بان واکنشی',
  ball_playing_cb: 'مدافع بازی‌ساز', stopper_cb: 'مدافع توپ‌گیر', cover_cb: 'مدافع پوششی',
  attacking_overlap: 'مدافع کناری نفوذی', inverted_fb: 'مدافع کناری معکوس', stay_back_fb: 'مدافع کناری دفاعی',
  anchor_man: 'هافبک لنگر', deep_lying_playmaker: 'بازی‌ساز عقب', ball_winning_mid: 'هافبک توپ‌گیر',
  box_to_box: 'هافبک رفت‌وبرگشتی', mezzala_runner: 'هافبک نفوذی', holding_controller: 'هافبک کنترل‌گر',
  classic_no10: 'شماره ده کلاسیک', shadow_striker: 'مهاجم سایه', inside_forward: 'مهاجم متمایل به داخل',
  traditional_winger: 'وینگر کلاسیک', tracking_wide_mid: 'هافبک کناری پوششی',
  poacher: 'مهاجم فرصت‌طلب', target_man: 'مهاجم هدف', false_nine: 'نه کاذب',
};
const categoriesFa: Record<SkillCategory, string> = {
  pace: 'سرعت', physical: 'بدنی', shooting: 'شوت', passing: 'پاس', dribbling: 'دریبل',
  defending: 'دفاع', mental: 'ذهنی', goalkeeping: 'دروازه‌بانی',
};
const modeFa: Record<TrainingMode, string> = { recovery: 'ریکاوری', balanced: 'متعادل', intense: 'پرفشار' };
const teamRoles: readonly [keyof TeamRoles, string, string][] = [
  ['captain', 'Captain', 'کاپیتان'], ['viceCaptain', 'Vice captain', 'نایب کاپیتان'],
  ['penaltyTaker', 'Penalty taker', 'پنالتی‌زن'], ['freeKickTaker', 'Free kicks', 'ضربه آزاد'],
  ['cornerLeftTaker', 'Left corners', 'کرنر چپ'], ['cornerRightTaker', 'Right corners', 'کرنر راست'],
];
const title = (id: string) => id.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
const selectClass = 'min-h-11 w-full rounded-md border border-border bg-background ps-3 pe-2 text-sm disabled:opacity-45';
type Tab = 'styles' | 'roles' | 'team' | 'training';

function currentTactics(world: WorldState, club: Club) {
  return club.tactics ?? defaultClubTactics(club, world.players, lineupFixture(world));
}
export function autoPickTeamRoles(players: readonly Player[], analyst: Club['staffLevels']['analyst']): TeamRoles {
  const captain = pickCaptain(players);
  const penaltyTaker = [...players].sort((a, b) =>
    calculatePenaltyScore(b, b.staminaNow ?? 100, analyst) - calculatePenaltyScore(a, a.staminaNow ?? 100, analyst)
    || a.id.localeCompare(b.id))[0]?.id ?? null;
  return { captain, viceCaptain: pickCaptain(players.filter(p => p.id !== captain)), penaltyTaker,
    freeKickTaker: pickFreeKickTaker(players), cornerLeftTaker: pickCornerLeftTaker(players), cornerRightTaker: pickCornerRightTaker(players) };
}
export function previewTeamFit(world: WorldState, club: Club, tactics: ClubTactics, style: TacticalStyleId): number | null {
  const fits = tactics.startingXI.flatMap(slot => {
    const player = world.players[slot.playerId];
    if (!player) return [];
    const role = POSITION_ROLES[slot.roleId].positions.includes(slot.position) ? slot.roleId : 'default';
    return [{ fit: calculateTacticalFit(player, style, role, club.staffLevels.analyst, 0).fit, gk: player.primaryPosition === 'GK' }];
  });
  const average = (a: typeof fits) => a.reduce((sum, f) => sum + f.fit, 0) / a.length;
  if (!fits.length) return null;
  const gk = fits.filter(f => f.gk), field = fits.filter(f => !f.gk), share = TACTICAL_STYLES[style].teamStyleFit.goalkeeperShare;
  return gk.length && field.length ? average(gk) * share + average(field) * (1 - share) : average(fits);
}
export function TacticsScreen({ store = gameStore, onBack, initialTab = 'styles' }: { store?: GameStore; onBack?: () => void; initialTab?: Tab }) {
  const { world, busy, navigationBlocked, actions } = useGameStore(store), fa = getLocale() === 'fa';
  const [tab, setTab] = useState<Tab>(initialTab), [slotIndex, setSlotIndex] = useState(0);
  const tactics = useMemo(() => world ? currentTactics(world, world.clubs[world.playerClubId]!) : null, [world]);
  if (!world || !tactics) return <EmptyState title={fa ? 'بازی فعال نیست' : 'No active career'} />;
  const club = world.clubs[world.playerClubId]!, locked = busy || navigationBlocked;
  const roster = club.squadIds.flatMap(id => world.players[id] ? [world.players[id]!] : []);
  const trainees = [...roster, ...club.academyIds.flatMap(id => world.players[id] ? [world.players[id]!] : [])];
  const start = tactics.startingXI[slotIndex], player = start ? world.players[start.playerId] : undefined;
  const styleLabel = (id: TacticalStyleId) => fa ? stylesFa[id] : title(id);
  const roleLabel = (id: PositionRoleId) => fa ? rolesFa[id] : title(id);
  const update = (fn: (c: Club, s: WorldState) => void) => {
    if (locked) return;
    void actions.update('tactics', s => { fn(s.clubs[s.playerClubId]!, s); return s; }).catch(() => {});
  };
  const stylesPanel = <div className="grid gap-3 min-[700px]:grid-cols-2">
    {TACTICAL_STYLE_IDS.map(style => {
      const fit = previewTeamFit(world, club, tactics, style), chosen = tactics.styleId === style;
      const counters = TACTICAL_STYLE_IDS.filter(id => id !== style);
      return <Card key={style} className={'space-y-3 ' + (chosen ? 'border-muted' : '')}>
        <div className="flex items-center justify-between gap-2"><h3 className="font-medium">{styleLabel(style)}</h3>
          <Badge>{TACTICAL_STYLES[style].tempoMult.toFixed(2)}× {fa ? 'ریتم' : 'tempo'}</Badge></div>
        {fit !== null && <StatBar label={fa ? 'تناسب تیم' : 'Team tactical fit'} value={Math.round(fit)} max={100} displayValue={Math.round(fit) + '%'} />}
        <div className="flex flex-wrap gap-1">{counters.map(id => { const points = TACTICAL_COUNTER_MATRIX[style][id]; return <Badge key={id} tone={points > 0 ? 'info' : points < 0 ? 'tactical' : 'neutral'}>{styleLabel(id)} · {points > 0 ? '+' : ''}{points}</Badge>; })}</div>
        {style === 'gegenpress' && <p className="text-xs text-muted">{fa ? 'از دقیقه ۷۵ با میانگین استقامت ۵۰ یا کمتر، پاداش پرس نصف می‌شود.' : 'From 75′, pressing bonus halves at average pressing stamina ≤ 50.'}</p>}
        <Button className="w-full" variant={chosen ? 'primary' : 'secondary'} disabled={locked || chosen} aria-pressed={chosen} onClick={() => update((c, s) => { c.tactics = { ...currentTactics(s, c), styleId: style }; })}>{chosen ? (fa ? 'فعال' : 'Active') : (fa ? 'انتخاب' : 'Select')}</Button>
      </Card>;
    })}
  </div>;
  const rolesPanel = <div className="space-y-3">
    <label className="block space-y-2"><span className="text-sm text-muted">{fa ? 'جایگاه در ترکیب' : 'Lineup slot'}</span>
      <select className={selectClass} value={slotIndex} onChange={e => setSlotIndex(Number(e.target.value))}>
        {FORMATIONS[tactics.formationId].slots.map((slot, i) => <option key={slot.slotId} value={i}>{slot.position} · {world.players[tactics.startingXI[i]?.playerId ?? '']?.name ?? '—'}</option>)}
      </select>
    </label>
    {start && player ? POSITION_ROLE_IDS.filter(id => POSITION_ROLES[id].positions.includes(start.position)).map(id => {
      const fit = calculateTacticalFit(player, tactics.styleId, id, club.staffLevels.analyst, 0), delta = POSITION_ROLES[id].staminaDelta, chosen = start.roleId === id;
      return <Card key={id} className="space-y-3">
        <h3 className="font-medium">{roleLabel(id)}</h3>
        <StatBar label={fa ? 'تناسب نهایی' : 'Combined fit'} value={Math.round(fit.fit)} displayValue={Math.round(fit.fit) + '%'} />
        <p className="text-xs text-muted">{id === 'default' ? '100%' : '65%'} {fa ? 'سبک' : 'Style'}: {Math.round(fit.teamStyleFit)} {id !== 'default' && <span> · 35% {fa ? 'نقش' : 'Role'}: {Math.round(fit.roleFit)}</span>}</p>
        <p className="text-xs text-muted">{fa ? 'مصرف اضافه استقامت در ۹۰ دقیقه' : 'Extra stamina drain / 90′'}: {delta > 0 ? '+' : ''}{delta} pp</p>
        <Button className="w-full" variant={chosen ? 'primary' : 'secondary'} disabled={locked || chosen} aria-pressed={chosen} onClick={() => update((c, s) => {
          const t = currentTactics(s, c), row = t.startingXI[slotIndex];
          if (!row || row.playerId !== start.playerId || !POSITION_ROLES[id].positions.includes(row.position)) throw Error('Lineup changed');
          c.tactics = { ...t, startingXI: t.startingXI.map((x, i) => i === slotIndex ? { ...x, roleId: id } : x) };
        })}>{chosen ? (fa ? 'فعال' : 'Active') : (fa ? 'انتخاب نقش' : 'Assign role')}</Button>
      </Card>;
    }) : <EmptyState title={fa ? 'جایگاه خالی است' : 'Slot is empty'} />}
  </div>;
  const teamPanel = <Card className="space-y-4">
    <Button className="w-full" disabled={locked} onClick={() => update((c, s) => {
      const xi = currentTactics(s, c).startingXI.flatMap(x => s.players[x.playerId] ? [s.players[x.playerId]!] : []);
      c.teamRoles = autoPickTeamRoles(xi.filter(p => c.squadIds.includes(p.id)), c.staffLevels.analyst);
    })}>{fa ? 'انتخاب خودکار از ترکیب اصلی' : 'Auto-pick from starting XI'}</Button>
    {teamRoles.map(([key, en, persian]) => <label key={key} className="block space-y-2">
      <span className="text-sm text-muted">{fa ? persian : en}</span>
      <select className={selectClass} disabled={locked} value={roster.some(p => p.id === club.teamRoles[key]) ? club.teamRoles[key] ?? '' : ''} onChange={e => {
        const id = e.target.value || null;
        update(c => {
          if (id && !c.squadIds.includes(id)) throw Error('Player no longer in squad');
          c.teamRoles[key] = id;
          if (id && key === 'captain' && c.teamRoles.viceCaptain === id) c.teamRoles.viceCaptain = null;
          if (id && key === 'viceCaptain' && c.teamRoles.captain === id) c.teamRoles.captain = null;
        });
      }}><option value="">{fa ? 'بدون انتخاب' : 'Unassigned'}</option>{roster.map(p => <option value={p.id} key={p.id}>{p.name} · {p.primaryPosition}</option>)}</select>
    </label>)}
  </Card>;
  const trainingPanel = <div className="grid gap-3 min-[700px]:grid-cols-3">
    {TRAINING_MODES.map(mode => { const config = TRAINING_MODE_CONFIG[mode]; return <Card key={mode} className="space-y-2">
      <h3 className="font-medium">{fa ? modeFa[mode] : title(mode)}</h3>
      <p className="text-sm text-muted">XP {config.xpMultiplier.map(v => Math.round(v * 100) + '%').filter((v,i,a) => i === 0 || v !== a[i-1]).join('–')} · {fa ? 'خستگی' : 'Fatigue'} {config.fatigueMultiplier}× · {fa ? 'ریسک مصدومیت' : 'Injury risk'} {config.injuryRiskMultiplier}×</p>
      <Button className="w-full" disabled={locked || club.trainingMode === mode} variant={club.trainingMode === mode ? 'primary' : 'secondary'} onClick={() => update(c => { c.trainingMode = mode; })}>{club.trainingMode === mode ? (fa ? 'فعال' : 'Active') : (fa ? 'انتخاب' : 'Select')}</Button>
    </Card>; })}
    <Card className="space-y-3 min-[700px]:col-span-3">
      <h3 className="font-medium">{fa ? 'تمرکز فردی' : 'Individual focus'} (+{Math.round(INDIVIDUAL_FOCUS_XP_BONUS * 100)}% XP)</h3>
      {trainees.map(p => <label key={p.id} className="block space-y-1">
        <span className="text-sm">{p.name} · {p.primaryPosition}</span>
        <select className={selectClass} disabled={locked} value={club.individualFocusMap[p.id] ?? ''} onChange={e => {
          const category = e.target.value as SkillCategory | '';
          update(c => {
            if (![...c.squadIds, ...c.academyIds].includes(p.id)) throw Error('Player no longer in club');
            if (category) c.individualFocusMap[p.id] = category; else delete c.individualFocusMap[p.id];
          });
        }}><option value="">{fa ? 'بدون تمرکز' : 'No focus'}</option>{SKILL_CATEGORIES.map(category => <option key={category} value={category}>{fa ? categoriesFa[category] : title(category)}</option>)}</select>
      </label>)}
    </Card>
  </div>;
  return <section className="space-y-3">
    <header className="flex items-center justify-between gap-2"><h1 className="text-xl font-semibold text-gold">{initialTab==='training'?(fa?'تمرین تیمی':'Team training'):(fa?'تاکتیک':'Tactics')}</h1>{onBack && <Button variant="ghost" onClick={onBack}>{fa ? 'بازگشت' : 'Back'}</Button>}</header>
    <Tabs<Tab> label={fa ? 'تنظیمات تاکتیک' : 'Tactics settings'} value={tab} onChange={setTab} items={[
      { id:'styles', label:fa?'سبک‌ها':'Styles', panel:stylesPanel }, { id:'roles', label:fa?'نقش‌ها':'Roles', panel:rolesPanel },
      { id:'team', label:fa?'وظایف':'Team roles', panel:teamPanel }, { id:'training', label:fa?'تمرین':'Training', panel:trainingPanel },
    ]}/>
  </section>;
}
