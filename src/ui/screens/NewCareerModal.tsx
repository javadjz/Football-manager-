import { useEffect, useMemo, useState } from 'react';
import { loadOptionFiles, type OptionFiles } from '@/data/dataLoader';
import { initializeWorld } from '@/engine/rules/worldInit';
import { LEAGUE_CONFIG } from '@/engine/config/competitions';
import type { LeagueId, SaveSlotMeta } from '@/engine/types';
import { SAVE_SLOTS, type CareerSlot } from '@/storage/indexedDbStore';
import { getLocale } from '@/i18n';
import { Button, Modal, Card } from '../components';
import { gameStore, useGameStore, type GameStore } from '../hooks/useGameStore';
export function NewCareerModal({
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
  const [files, setFiles] = useState<OptionFiles | null>(null),
    [slots, setSlots] = useState<SaveSlotMeta[]>([]);
  const [error, setError] = useState(''),
    [league, setLeague] = useState<LeagueId>('IRN_1'),
    [name, setName] = useState(''),
    [shortName, setShortName] = useState('');
  const [primary, setPrimary] = useState('#15151A'),
    [secondary, setSecondary] = useState('#F5F5F7'),
    [slot, setSlot] = useState<CareerSlot>('slot-1');
  const [seed] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]!);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all([loadOptionFiles(), store.listSlots()])
      .then(([data, meta]) => {
        if (active) {
          setFiles(data);
          setSlots(meta);
          setSlot(SAVE_SLOTS.find((s) => !meta.some((m) => m.slotId === s)) ?? 'slot-1');
        }
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [open, store]);
  const weakest = useMemo(
    () =>
      files?.clubs
        .filter((c) => c.leagueId === league)
        .sort((a, b) => a.reputation - b.reputation || (a.id < b.id ? -1 : 1))[0],
    [files, league],
  );
  const preview = useMemo(() => {
    if (!files || !weakest) return null;
    return initializeWorld(files, {
      saveVersion: 1,
      dataSeason: files.dataSeason,
      startYear: files.dataSeason,
      careerSeed: seed,
      playerClub: {
        id: 'career-' + seed,
        name: 'Preview',
        shortName: 'PRE',
        leagueId: league,
        colors: { primary: '#15151A', secondary: '#F5F5F7' },
      },
    });
  }, [files, weakest, league, seed]);
  const inherited =
    files?.players.filter(
      (p) => (p.contract.loan?.fromClubId ?? p.clubId) === weakest?.id && p.portrait.portraitType === 'real',
    ).length ?? 0;
  const owner = preview?.clubs[preview.playerClubId];
  const occupied = slots.some((m) => m.slotId === slot);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview || !name.trim() || !shortName.trim() || occupied) return;
    try {
      const next = structuredClone(preview);
      const club = next.clubs[next.playerClubId]!;
      club.name = name.trim();
      club.shortName = shortName.trim();
      club.colors = { primary, secondary };
      await store.writeSlot(slot, next);
      onClose();
    } catch (e) {
      setError(String(e));
    }
  };
  const field = 'min-h-11 w-full rounded-md border border-border bg-background px-3 text-foreground';
  return (
    <Modal open={open} onClose={onClose} dismissible={!busy} title={fa ? 'ساخت باشگاه' : 'Create club'}>
      <form className="space-y-4" onSubmit={submit}>
        <label className="block space-y-1 text-sm">
          {fa ? 'لیگ' : 'League'}
          <select className={field} value={league} onChange={(e) => setLeague(e.target.value as LeagueId)}>
            {LEAGUE_CONFIG.map((l) => (
              <option key={l.id} value={l.id}>
                {files?.leagues.find((x) => x.id === l.id)?.name ?? l.id} · {l.clubCount}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          {fa ? 'نام باشگاه' : 'Club name'}
          <input
            required
            maxLength={40}
            className={field}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block space-y-1 text-sm">
          {fa ? 'نام کوتاه' : 'Short name'}
          <input
            required
            maxLength={10}
            className={field}
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {[
            [fa ? 'رنگ اصلی' : 'Primary', primary, setPrimary],
            [fa ? 'رنگ دوم' : 'Secondary', secondary, setSecondary],
          ].map(([label, value, setter]) => (
            <label key={String(label)} className="space-y-1 text-sm">
              {String(label)}
              <input
                type="color"
                className={field}
                value={String(value)}
                onChange={(e) => (setter as (v: string) => void)(e.target.value)}
              />
            </label>
          ))}
        </div>
        <Card className="space-y-2 text-sm">
          <p>
            {fa ? 'جایگزین' : 'Replaces'}: {weakest?.name ?? '—'}
          </p>
          <p>
            {fa ? 'بازیکنان واقعی' : 'Inherited real players'}: {inherited}
          </p>
          <p>
            {fa ? 'نقدینگی' : 'Starting cash'}: €{owner?.cash.toFixed(2) ?? '—'}M
          </p>
          <p>
            {fa ? 'بودجه استعدادیابی' : 'Restricted scouting'}: €
            {owner?.restrictedScoutingBudget.toFixed(2) ?? '—'}M
          </p>
        </Card>
        <label className="block space-y-1 text-sm">
          {fa ? 'اسلات' : 'Save slot'}
          <select className={field} value={slot} onChange={(e) => setSlot(e.target.value as CareerSlot)}>
            {SAVE_SLOTS.map((s) => (
              <option key={s} disabled={slots.some((m) => m.slotId === s)}>
                {s}
              </option>
            ))}
          </select>
        </label>
        {occupied && (
          <p role="alert" className="text-critical text-sm">
            {fa
              ? 'اسلات خالی نیست. ابتدا ذخیره‌ای را حذف کنید.'
              : 'No empty slot. Delete a career in Save slots first.'}
          </p>
        )}
        {error && (
          <p role="alert" className="text-critical text-sm">
            {error}
          </p>
        )}
        <Button
          type="submit"
          className="w-full"
          busy={busy}
          disabled={!owner || occupied || !name.trim() || !shortName.trim()}
        >
          {fa ? 'شروع فصل' : 'Start season'}
        </Button>
      </form>
    </Modal>
  );
}
