import { stadiumVisualOptions } from '@/engine/rules/visualCatalog';
import type { StadiumLevel, StadiumVisualSelection } from '@/engine/types';
import { stadiumArtwork } from '../artwork';

export function StadiumDesignPicker({level,value,onChange}: {
  level: StadiumLevel;
  value: StadiumVisualSelection;
  onChange: (selection: StadiumVisualSelection)=>void;
}) {
  const {models,pitches}=stadiumVisualOptions(level);
  const preview=stadiumArtwork({stadiumLevel:level,stadiumVisual:value});
  return <div className="space-y-3">
    <img src={preview.url} alt={'Stadium model '+preview.modelId} className="h-40 w-full object-contain rounded-md bg-background"/>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="space-y-1"><span className="text-sm">Stadium design</span>
        <select className="min-h-11 w-full rounded border border-border bg-background" value={value.modelId}
          onChange={e=>onChange({...value,modelId:e.target.value})}>
          {models.map(id=><option key={id} value={id}>{id}</option>)}
        </select>
      </label>
      <label className="space-y-1"><span className="text-sm">Pitch design</span>
        <select className="min-h-11 w-full rounded border border-border bg-background" value={value.pitchId}
          onChange={e=>onChange({...value,pitchId:e.target.value})}>
          {pitches.map(id=><option key={id} value={id}>{id}</option>)}
        </select>
      </label>
    </div>
    <img src={preview.pitchUrl} alt={'Pitch model '+value.pitchId} className="h-24 w-full object-contain rounded-md bg-background"/>
    <p className="text-xs text-muted">The selected stadium becomes your home background after July 1 completion. Only illustrated designs are available; pitch art is shown separately.</p>
  </div>;
}
