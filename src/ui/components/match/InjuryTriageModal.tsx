import type { StaffAdviceEvent, StaffLevel } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Button, Modal } from '..';
export function InjuryTriageModal({ advice, playerName, medicalLevel, goalkeeperCrisis, canSub, onContinue, onSub, onClose }: {
  advice: StaffAdviceEvent | null; playerName: string; medicalLevel: StaffLevel; goalkeeperCrisis: boolean; canSub: boolean;
  onContinue: () => void; onSub: () => void; onClose: () => void;
}) {
  const fa = getLocale() === 'fa';
  const range = (n: unknown) => typeof n === 'number' ? Math.round(n*100) + '%' : '—';
  return <Modal open={!!advice} onClose={onClose} title={fa ? 'ضرب‌دیدگی بازیکن' : 'Yellow knock'} dismissible={false}>
    <div className="space-y-3">
      <p>{playerName}</p>
      <p className="text-muted text-sm">{fa ? 'برآورد ریسک پزشک' : 'Medical risk estimate'} L{medicalLevel}: {range(advice?.payload.minRisk)} – {range(advice?.payload.maxRisk)}</p>
      {goalkeeperCrisis && <p className="text-critical text-sm" role="alert">{fa ? 'دروازه‌بان ذخیره در دسترس نیست؛ بازیکن غیرتخصصی ممکن است وارد دروازه شود.' : 'No reserve keeper; an outfield goalkeeper may be required.'}</p>}
      <div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={onContinue}>{fa ? 'ادامه بازی' : 'Continue'}</Button><Button disabled={!canSub} onClick={onSub}>{fa ? 'تعویض' : 'Sub'}</Button></div>
    </div>
  </Modal>;
}
