import { FITNESS_LEVELS, MEDICAL_LEVELS } from '@/engine/config/staff';
import type { LiveSession } from '@/ui/screens/MatchLiveScreen';
import type { Side } from '@/engine/match/context';
import { getLocale } from '@/i18n';
import { Badge, Button, Card } from '..';
import { adviceLabel } from './StaffAdviceChip';
export function HalftimePanel({ session, side, onReview, onResume }: { session: LiveSession; side: Side; onReview: (playerId?: string) => void; onResume: () => void }) {
  const fa = getLocale() === 'fa', e = session.engine, team = e.ctx[side], staff = team.club.staffLevels;
  const tired = [...team.xi].sort((a,b) => a.stamina-b.stamina)[0];
  const cards = e.result.staffNotes.filter(n => n.minute === 45).slice(-2);
  return <Card className="space-y-3">
    <h2 className="font-semibold">{fa ? 'بین دو نیمه' : 'Half-time'}</h2>
    <div className="space-y-2">
      <Card className="space-y-2 p-2"><Badge>Fitness L{staff.fitness}</Badge><p className="text-sm">{fa ? 'ریکاوری نیمه' : 'HT recovery'} +{Math.round(FITNESS_LEVELS[staff.fitness].halfTimeRecoveryBonus*100)}% · {tired?.player.name} {Math.round(tired?.stamina ?? 100)}%</p><Button variant="secondary" className="w-full" onClick={()=>onReview(tired?.player.id)}>{fa?'بررسی تعویض':'Review subs'}</Button></Card>
      <Card className="space-y-2 p-2"><Badge>Medical L{staff.medical}</Badge><p className="text-sm">{fa?'ضرب‌دیدگی':'Knocks'}: {team.xi.filter(a=>e.knocks.has(a.player.id)).length} · {fa?'جریمه':'Penalty'} {Math.round(MEDICAL_LEVELS[staff.medical].halfTimeKnockPenalty*100)}%</p><Button variant="secondary" className="w-full" onClick={()=>onReview(team.xi.find(a=>e.knocks.has(a.player.id))?.player.id)}>{fa?'بررسی پزشکی':'Review players'}</Button></Card>
      {cards.map(note => <Card className="space-y-2 p-2" key={note.id}><Badge>{note.dept}</Badge><p className="text-sm">{adviceLabel(note)}</p><Button variant="secondary" className="w-full" onClick={()=>onReview(typeof note.payload.playerId==='string'?note.payload.playerId:undefined)}>{fa?'بررسی':'Review'}</Button></Card>)}
    </div>
    <Button className="w-full" onClick={onResume}>{fa?'شروع نیمه دوم':'Resume second half'}</Button>
  </Card>;
}
