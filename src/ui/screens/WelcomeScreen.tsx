import { useState } from 'react';
import { getLocale } from '@/i18n';
import { Button, Card } from '../components';
import { NewCareerModal } from './NewCareerModal';
import { SaveSlotsModal } from './SaveSlotsModal';
import { gameStore, type GameStore } from '../hooks/useGameStore';
export function WelcomeScreen({ store = gameStore }: { store?: GameStore }) {
  const [dialog, setDialog] = useState<'new' | 'saves' | null>(null);
  const fa = getLocale() === 'fa';
  return (
    <div className="mx-auto flex min-h-[65dvh] max-w-md flex-col justify-center gap-6">
      <header>
        <p className="text-sm text-muted">{fa ? 'مدیریت فوتبال آفلاین' : 'Offline football management'}</p>
        <h1 className="mt-2 text-3xl font-semibold">Football Manager</h1>
      </header>
      <Card className="space-y-3">
        <Button className="w-full" onClick={() => setDialog('new')}>
          {fa ? 'شروع بازی جدید' : 'New career'}
        </Button>
        <Button className="w-full" variant="secondary" onClick={() => setDialog('saves')}>
          {fa ? 'بارگذاری بازی' : 'Load career'}
        </Button>
      </Card>
      {dialog === 'new' && <NewCareerModal open onClose={() => setDialog(null)} store={store} />}
      {dialog === 'saves' && <SaveSlotsModal open onClose={() => setDialog(null)} store={store} />}
    </div>
  );
}
