import { useState } from 'react';
import { POSITION_ROLES, POSITION_ROLE_IDS } from '@/engine/config/roles';
import { TACTICAL_STYLE_IDS } from '@/engine/config/tactics';
import { recordSubstitution, startExtraTime } from '@/engine/rules/disciplineSubs';
import type { AppliedMatchCommand, PositionRoleId, TacticalStyleId } from '@/engine/types';
import type { Side } from '@/engine/match/context';
import type { LiveSession } from '@/ui/screens/MatchLiveScreen';
import { getLocale } from '@/i18n';
import { Badge, BottomSheet, Button } from '..';

export function commandMinute(session: LiveSession) {
  const minute = session.engine.minute;
  return minute === 45 ? 45 : Math.min(120, minute+1);
}
export function MatchSubsTacticsDrawer({ open, session, side, onClose, onCommand, initialPlayerId }: {
  open: boolean; session: LiveSession; side: Side; onClose: () => void; onCommand: (command: AppliedMatchCommand) => void; initialPlayerId?: string;
}) {
  const fa = getLocale() === 'fa', e = session.engine, team = e.ctx[side], minute = commandMinute(session);
  const [out, setOut] = useState(initialPlayerId ?? ''), [incoming, setIncoming] = useState('');
  const pending = session.pendingCommands().filter(c => c.payload.clubId === team.club.id);
  let tracker = e.trackers[side];
  if (minute === 91 && !tracker.extraTime) tracker = startExtraTime(tracker);
  for (const cmd of pending) if (cmd.type === 'sub') { const result = recordSubstitution(tracker, cmd.payload.outPlayerId, cmd.payload.inPlayerId, cmd.minute); if (result.ok) tracker = result.tracker; }
  const eligible = team.xi.filter(a => !tracker.usedOutIds.includes(a.player.id));
  const selected = eligible.find(a => a.player.id === out) ?? eligible[0];
  const bench = team.bench.filter(p => !tracker.usedInIds.includes(p.id) && (selected?.position === 'GK' ? p.primaryPosition === 'GK' : p.primaryPosition !== 'GK'));
  const selectedIn = bench.find(p => p.id === incoming) ?? bench[0];
  const legal = !!selected && !!selectedIn && recordSubstitution(tracker, selected.player.id, selectedIn.id, minute).ok;
  const select = 'min-h-11 w-full rounded border border-border bg-background px-2 text-sm';
  return <BottomSheet open={open} onClose={onClose} title={fa ? 'تعویض و تاکتیک' : 'Subs & tactics'}>
    <div className="space-y-4">
      <div className="flex gap-2"><Badge>{tracker.substitutions}/{tracker.extraTime ? 6 : 5} {fa ? 'تعویض' : 'subs'}</Badge><Badge>{tracker.windows}/{tracker.extraTime ? 4 : 3} {fa ? 'پنجره' : 'windows'}</Badge></div>
      <p className="text-xs text-muted">{fa ? 'نیمه‌وقت و بین دقیقه ۹۰–۹۱ پنجره مصرف نمی‌شود. وقت اضافه: +۱ تعویض و +۱ پنجره.' : 'HT and 90′–91′ are free windows. ET adds one sub and one window.'}</p>
      <label className="block space-y-1"><span>{fa ? 'خروج' : 'Out'}</span><select className={select} value={selected?.player.id ?? ''} onChange={event => { setOut(event.target.value); setIncoming(''); }}>{eligible.map(a => <option key={a.player.id} value={a.player.id}>{a.player.name} · {a.position} · {Math.round(a.stamina)}%</option>)}</select></label>
      <label className="block space-y-1"><span>{fa ? 'ورود' : 'In'}</span><select className={select} value={selectedIn?.id ?? ''} onChange={event => setIncoming(event.target.value)}>{bench.map(p => <option key={p.id} value={p.id}>{p.name} · {p.primaryPosition}</option>)}</select></label>
      <Button className="w-full" disabled={!legal || !session.canAdvance()} onClick={() => { if (selected && selectedIn) onCommand({ minute, type:'sub', payload:{ clubId:team.club.id,outPlayerId:selected.player.id,inPlayerId:selectedIn.id } }); }}>{fa ? 'ثبت تعویض' : 'Queue substitution'} · {minute}′</Button>
      <label className="block space-y-1"><span>{fa ? 'سبک' : 'Style'}</span><select className={select} disabled={!session.canAdvance()} value={pending.filter(c=>c.type==='style').at(-1)?.payload.styleId ?? team.style} onChange={event => onCommand({ minute,type:'style',payload:{clubId:team.club.id,styleId:event.target.value as TacticalStyleId} })}>{TACTICAL_STYLE_IDS.map(id => <option key={id}>{id}</option>)}</select></label>
      {selected && <label className="block space-y-1"><span>{fa ? 'نقش بازیکن' : 'Player role'}</span><select className={select} disabled={!session.canAdvance()} value={pending.filter(c=>c.type==='role' && c.payload.playerId===selected.player.id).map(c=>c.type==='role'?c.payload.roleId:'default').at(-1) ?? selected.role} onChange={event => onCommand({minute,type:'role',payload:{clubId:team.club.id,playerId:selected.player.id,roleId:event.target.value as PositionRoleId}})}>{POSITION_ROLE_IDS.filter(id=>POSITION_ROLES[id].positions.includes(selected.position)).map(id => <option key={id}>{id}</option>)}</select></label>}
    </div>
  </BottomSheet>;
}
