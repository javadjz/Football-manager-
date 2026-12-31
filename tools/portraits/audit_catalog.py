"""Validate complete offline catalog coverage and each atlas rectangle."""
import argparse
import json
from pathlib import Path
from PIL import Image

CAT = Path(__file__).resolve().parents[2] / 'assets/portraits/catalog'

def audit(require_complete=False):
    groups=json.loads((CAT/'specification.json').read_text())['groups']
    sheets={s['id']:s['cells'] for g in groups for s in g['sheets']}
    expected={cell for cells in sheets.values() for cell in cells}
    installed=set()
    for path in sorted((CAT/'cells').glob('*')):
        if path.suffix not in ('.png','.webp'):continue
        assert path.stem in expected, f'Unexpected cell {path.stem}'
        with Image.open(path) as image:
            assert 'A' in image.getbands() and image.getchannel('A').getbbox(), f'Blank/opaque {path.name}'
        installed.add(path.stem)
    for path in sorted((CAT/'atlases').glob('*.json')):
        index=json.loads(path.read_text()); sid=index['id']
        assert sid in sheets and sid == path.stem, f'Atlas ID mismatch {path.name}'
        assert list(index['cells']) == sheets[sid], f'Cell order mismatch {sid}'
        with Image.open(path.with_suffix('.webp')) as image:
            assert image.size==(1280,512) and 'A' in image.getbands(), f'Invalid atlas {sid}'
            alpha=image.getchannel('A')
            for i,(cell,rect) in enumerate(index['cells'].items()):
                x,y,w,h=rect; col=i%5; row=i//5
                assert x>=col*256 and y>=row*256 and x+w<=(col+1)*256 and y+h<=(row+1)*256 and w>0 and h>0, f'Invalid bounds {cell}'
                assert alpha.crop((x,y,x+w,y+h)).getbbox(), f'Blank sprite {cell}'
                assert cell not in installed, f'Duplicate installed sprite {cell}'
                installed.add(cell)
    for group in groups:
        ids={cell for sheet in group['sheets'] for cell in sheet['cells']}
        print(f"{group['category']}: {len(ids & installed)}/{len(ids)}")
    print(f'Total: {len(installed)}/{len(expected)}')
    missing=expected-installed
    if missing:
        print('Missing sheets: '+', '.join(sid for sid,cells in sheets.items() if not set(cells)<=installed))
        if require_complete: raise SystemExit(1)

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--require-complete',action='store_true'); audit(parser.parse_args().require_complete)
