import { useEffect, useRef, useState } from 'react';
import { SAVE_SLOTS, assertNoMedia, type CareerSlot } from '@/storage/indexedDbStore';
import { SKILL_KEYS } from '@/engine/math/skills';
import { LEAGUE_CONFIG } from '@/engine/config/competitions';
import type { WorldState, SaveSlotMeta } from '@/engine/types';
import { getLocale } from '@/i18n';
import { Button, Card, Modal } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';

/** Restore only this game's supported save schema; do not allow media or orphan registrations. */
export function parseCareerBackup(json: string): WorldState {
  const raw: unknown = JSON.parse(json);
  assertNoMedia(raw);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid career backup');
  const s = raw as WorldState;
  if (
    s.saveVersion !== 1 ||
    !Number.isInteger(s.dataSeason) ||
    !Number.isSafeInteger(s.careerSeed) ||
    !s.calendar ||
    !s.rolloverState ||
    !s.clubs ||
    !s.players ||
    !s.competitions ||
    !Array.isArray(s.scoutPoolIds) ||
    !Array.isArray(s.freeAgentIds) ||
    !s.scoutCountries ||
    !s.freeAgents ||
    !s.offers ||
    !s.ovrDriftBaseline ||
    !Array.isArray(s.awards) ||
    !Array.isArray(s.errorsLog)
  )
    throw Error('Unsupported or incomplete career backup');
  if (
    Object.keys(s.clubs).length !== 150 ||
    !s.clubs[s.playerClubId]?.isPlayerClub ||
    !Number.isSafeInteger(s.calendar.season) ||
    s.calendar.season < 1 ||
    !Number.isSafeInteger(s.calendar.dayIndex) ||
    s.calendar.dayIndex < 0 ||
    s.calendar.dayIndex > 365
  )
    throw Error('Invalid career calendar or clubs');
  for (const league of LEAGUE_CONFIG)
    if (
      s.competitions.leagues[league.id]?.clubIds.length !== league.clubCount ||
      Object.values(s.clubs).filter((c) => c.leagueId === league.id).length !== league.clubCount
    )
      throw Error('Invalid league membership');
  for (const country of Object.values(s.scoutCountries)) {
    const count=country.generatedTalentCount;
    if(count!==undefined&&(!Number.isSafeInteger(count)||count<0))throw Error('Invalid scouting sequence');
  }
  const ids = new Set<string>();
  const register = (id: string, clubId: string | null) => {
    if (ids.has(id) || !s.players[id] || s.players[id]!.clubId !== clubId)
      throw Error('Invalid player registration');
    ids.add(id);
  };
  for (const c of Object.values(s.clubs)) {
    if (
      !Array.isArray(c.squadIds) ||
      !Array.isArray(c.academyIds) ||
      !c.staffLevels ||
      !c.currentMonthAccrued ||
      !Array.isArray(c.monthlyLedger)
    )
      throw Error('Invalid club data');
    for (const id of [...c.squadIds, ...c.academyIds]) register(id, c.id);
  }
  for (const id of [...s.scoutPoolIds, ...s.freeAgentIds]) register(id, null);
  if (ids.size !== Object.keys(s.players).length) throw Error('Orphan players');
  for (const [id, p] of Object.entries(s.players)) {
    if (
      id !== p.id ||
      !s.clubs[p.originClubId] ||
      !p.contract ||
      !p.portrait ||
      !p.skills ||
      p.isTemporaryMatchPlayer ||
      !Number.isInteger(p.weakFootStars) ||
      p.weakFootStars < 1 ||
      p.weakFootStars > 5 ||
      SKILL_KEYS.some((k) => !Number.isFinite(p.skills[k]) || p.skills[k] < 1 || p.skills[k] > 99)
    )
      throw Error('Invalid player data: ' + id);
  }
  return s;
}
export function SaveSlotsModal({
  open,
  onClose,
  store = gameStore,
}: {
  open: boolean;
  onClose: () => void;
  store?: GameStore;
}) {
  const fa = getLocale() === 'fa',
    { busy } = useGameStore(store);
  const [slots, setSlots] = useState<SaveSlotMeta[]>([]),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState<{
      slot: CareerSlot;
      kind: 'delete' | 'import';
      world?: WorldState;
    } | null>(null);
  const importSlot = useRef<CareerSlot>('slot-1'),
    input = useRef<HTMLInputElement>(null);
  const refresh = async () => setSlots(await store.listSlots());
  useEffect(() => {
    if (open) void refresh().catch((e) => setError(String(e)));
  }, [open, store]);
  const run = async (fn: () => Promise<unknown>) => {
    try {
      setError('');
      await fn();
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  };
  const download = async (slot: CareerSlot) => {
    const json = await store.quickBackup(slot);
    if (!json) return;
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'football-manager-' + slot + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 300 * 1024 * 1024) throw Error('Backup exceeds 300 MB');
      const world = parseCareerBackup(await file.text());
      setConfirm({ slot: importSlot.current, kind: 'import', world });
    } catch (e) {
      setError(String(e));
    } finally {
      if (input.current) input.current.value = '';
    }
  };
  return (
    <>
      <Modal open={open} onClose={onClose} dismissible={!busy} title={fa ? 'ذخیره‌ها' : 'Save slots'}>
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void read(e.target.files?.[0])}
        />
        <div className="space-y-3">
          {SAVE_SLOTS.map((slot) => {
            const meta = slots.find((m) => m.slotId === slot);
            return (
              <Card key={slot} className="space-y-3">
                <div className="flex justify-between gap-2">
                  <h3 className="font-medium">{slot}</h3>
                  <span className="text-muted text-sm">{meta ? meta.clubName : fa ? 'خالی' : 'Empty'}</span>
                </div>
                {meta && (
                  <p className="text-sm text-muted">
                    S{meta.season} · D{meta.dayIndex}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {meta && (
                    <>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await store.openSlot(slot);
                            onClose();
                          })
                        }
                      >
                        {fa ? 'ادامه' : 'Load'}
                      </Button>
                      <Button
                        disabled={busy}
                        variant="secondary"
                        onClick={() => void run(() => download(slot))}
                      >
                        {fa ? 'پشتیبان' : 'Backup'}
                      </Button>
                      <Button
                        disabled={busy}
                        variant="danger"
                        onClick={() => setConfirm({ slot, kind: 'delete' })}
                      >
                        {fa ? 'حذف' : 'Delete'}
                      </Button>
                    </>
                  )}
                  <Button
                    disabled={busy}
                    variant="secondary"
                    onClick={() => {
                      importSlot.current = slot;
                      input.current?.click();
                    }}
                  >
                    {fa ? 'وارد کردن' : 'Import'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-critical text-sm">
            {error}
          </p>
        )}
      </Modal>
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        dismissible={!busy}
        title={
          confirm?.kind === 'delete'
            ? fa
              ? 'حذف ذخیره؟'
              : 'Delete save?'
            : fa
              ? 'جایگزینی ذخیره؟'
              : 'Import save?'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {fa ? 'انصراف' : 'Cancel'}
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={() => {
                if (!confirm) return;
                void run(async () => {
                  if (confirm.kind === 'delete') await store.deleteSlot(confirm.slot);
                  else if (confirm.world) await store.writeSlot(confirm.slot, confirm.world, true);
                  setConfirm(null);
                });
              }}
            >
              {fa ? 'تأیید' : 'Confirm'}
            </Button>
          </div>
        }
      >
        {fa
          ? 'این عملیات محتوای قبلی اسلات را جایگزین یا حذف می‌کند.'
          : 'This action replaces or removes the existing slot.'}
      </Modal>
    </>
  );
}
