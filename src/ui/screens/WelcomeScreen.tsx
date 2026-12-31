import { useState } from 'react';
import { ScreenScene } from '../components/SceneArtwork';
import { menuArtwork } from '../artwork';
import { getLocale } from '@/i18n';
import { Button, Card } from '../components';
import { NewCareerModal } from './NewCareerModal';
import { SaveSlotsModal } from './SaveSlotsModal';
import { gameStore, type GameStore } from '../hooks/useGameStore';
export function WelcomeScreen({ store = gameStore }: { store?: GameStore }) {
  const [dialog, setDialog] = useState<'new' | 'saves' | null>(null);
  const fa = getLocale() === 'fa';
  return (
    <ScreenScene src={menuArtwork('tunnel')}><div className="mx-auto grid min-h-[75dvh] max-w-5xl content-center gap-6 min-[640px]:grid-cols-2 min-[640px]:items-center">
      <header>
        <p className="text-sm text-muted">{fa ? 'مدیریت فوتبال آفلاین' : 'Offline football management'}</p>
        <h1 className="mt-2 text-4xl font-semibold text-gold-strong">Football Manager</h1>
      </header>
      <Card className="fixture-banner space-y-3 p-6">
        <Button className="w-full" onClick={() => setDialog('new')}>
          {fa ? 'شروع بازی جدید' : 'New career'}
        </Button>
        <Button className="w-full" variant="secondary" onClick={() => setDialog('saves')}>
          {fa ? 'بارگذاری بازی' : 'Load career'}
        </Button>
      </Card>
      {dialog === 'new' && <NewCareerModal open onClose={() => setDialog(null)} store={store} />}
      {dialog === 'saves' && <SaveSlotsModal open onClose={() => setDialog(null)} store={store} />}
    </div></ScreenScene>
  );
}
