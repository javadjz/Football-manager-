import type { StaffAdviceEvent } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Badge, Button, Card } from '..';

const messages: Record<string, [string, string]> = {
  YELLOW_KNOCK: ['Medical knock: assess risk', 'ضرب‌دیدگی: بررسی ریسک'],
  exhausted: ['Player exhausted', 'بازیکن خسته است'], fatigue: ['Stamina below 55%', 'استقامت زیر ۵۵٪'],
  second_yellow_risk: ['Second yellow risk', 'ریسک کارت زرد دوم'], shield: ['Youth struggling', 'بازیکن جوان تحت فشار'],
  penalty_rank: ['Penalty order ready', 'ترتیب پنالتی آماده است'], golden_minutes: ['Opportunity for youth minutes', 'فرصت بازی جوانان'],
  extra_time_tempo: ['Manage extra-time tempo', 'مدیریت ریتم وقت اضافه'], standout: ['Opponent standout', 'بازیکن برجسته حریف'],
  weak_link: ['Opponent weak link', 'نقطه ضعف حریف'], lost_perk: ['Line perk lost', 'مهارت ویژه خط از دست رفت'], style_mismatch: ['Style mismatch', 'عدم تطابق سبک'],
};
export function adviceLabel(advice: StaffAdviceEvent) {
  const kind = String(advice.payload.kind ?? advice.dept);
  return messages[kind]?.[getLocale() === 'fa' ? 1 : 0] ?? kind.replaceAll('_', ' ');
}
export function visibleAdvice(notes: readonly StaffAdviceEvent[], minute: number, dismissed: Readonly<Record<string, number>>) {
  const current = notes.filter(n => n.minute <= minute && minute - n.minute < n.dismissLockMinutes && n.minute >= (dismissed[n.id] ?? -1));
  const distinct = new Map(current.map(n => [n.id, n]));
  const unique = [...distinct.values()].sort((a,b) => b.minute-a.minute);
  return [...unique.filter(n => n.priority === 'CRITICAL'), ...unique.filter(n => n.priority !== 'CRITICAL').slice(0,1)];
}
export function StaffAdviceChip({ advice, playerName, onApply, onDismiss }: {
  advice: StaffAdviceEvent; playerName?: string; onApply: () => void; onDismiss: () => void;
}) {
  const fa = getLocale() === 'fa';
  const tone = advice.priority === 'CRITICAL' ? 'critical' : advice.priority === 'TACTICAL' ? 'tactical' : 'info';
  return <Card className={'space-y-2 p-3 ' + (tone === 'critical' ? 'border-critical' : '')}>
    <div className="flex items-center justify-between gap-2"><Badge tone={tone}>{advice.dept} · {advice.minute}′</Badge><Badge tone={tone}>{advice.priority}</Badge></div>
    <p className="text-sm">{adviceLabel(advice)}{playerName ? ' · ' + playerName : ''}</p>
    <div className="flex gap-2"><Button className="flex-1" variant="secondary" onClick={onApply}>{fa ? 'اعمال' : 'Apply'}</Button><Button className="flex-1" variant="ghost" onClick={onDismiss}>{fa ? 'نادیده گرفتن' : 'Dismiss'} · 20′</Button></div>
  </Card>;
}
