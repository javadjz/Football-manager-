"""Pack an owner-catalog PNG into a local WebP atlas; no game-state media."""
import argparse
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
CAT = ROOT / "assets/portraits/catalog"
SIZE = 256

def crop_sprite(image, min_fraction=.02):
    alpha = image.getchannel("A")
    # Ignore tiny isolated low-alpha edge pixels from the transparent generation.
    mask = alpha.point(lambda a: 255 if a >= 160 else 0)
    box = mask.getbbox()
    if box is None:
        raise ValueError("Empty sprite")
    x0,y0,x1,y1=box
    if (x1-x0)*(y1-y0)<image.width*image.height*min_fraction:
        raise ValueError("Sprite too small")
    return image.crop(box)

def split_gutters(alpha, count, axis):
    """Choose real transparent gutters near each nominal grid boundary.

    Generators may shift sprites a few pixels off the nominal grid. Refuse
    sheets without a clear gutter instead of silently assigning cut fragments
    to the next catalog cell.
    """
    length = alpha.width if axis == "x" else alpha.height
    mask = alpha.point(lambda a: 255 if a >= 160 else 0)
    cuts = [0]
    for i in range(1, count):
        expected = round(i * length / count)
        radius = max(1, round(length / count * .20))
        candidates = []
        for pos in range(max(1, expected-radius), min(length-1, expected+radius)+1):
            strip = (pos-1, 0, pos+1, mask.height) if axis == "x" else (0, pos-1, mask.width, pos+1)
            if mask.crop(strip).getbbox() is None:
                candidates.append(pos)
        if not candidates:
            raise ValueError(f"No transparent {axis} gutter near boundary {i}")
        cuts.append(min(candidates, key=lambda pos: abs(pos-expected)))
    return cuts + [length]


def pack(sheet_id, source):
    spec=json.loads((CAT/"specification.json").read_text())
    sheet=next((s for g in spec["groups"] for s in g["sheets"] if s["id"]==sheet_id),None)
    if not sheet: raise ValueError("Unknown owner catalog sheet")
    image=Image.open(source)
    if "A" not in image.getbands(): raise ValueError("True alpha is required")
    image=image.convert("RGBA")
    if image.getchannel("A").getextrema()[0] != 0:
        raise ValueError("Sheet has no transparent region")
    atlas=Image.new("RGBA",(SIZE*5,SIZE*2))
    bounds={}
    row_cuts = split_gutters(image.getchannel("A"), 2, "y")
    column_cuts = [
        split_gutters(image.crop((0, row_cuts[r], image.width, row_cuts[r+1])).getchannel("A"), 5, "x")
        for r in range(2)
    ]
    for i,cell in enumerate(sheet["cells"]):
        col,row=i%5,i//5
        raw=image.crop((column_cuts[row][col],row_cuts[row],column_cuts[row][col+1],row_cuts[row+1]))
        sprite=crop_sprite(raw, .001 if sheet_id.startswith("BEARD_") else .02)
        sprite.thumbnail((SIZE-4,SIZE-4),Image.Resampling.LANCZOS)
        x=col*SIZE+(SIZE-sprite.width)//2
        y=row*SIZE+(SIZE-sprite.height)//2
        atlas.alpha_composite(sprite,(x,y))
        bounds[cell]=[x,y,sprite.width,sprite.height]
    output=CAT/"atlases"
    output.mkdir(exist_ok=True)
    atlas.save(output/(sheet_id+".webp"),quality=83,method=6)
    (output/(sheet_id+".json")).write_text(json.dumps({"id":sheet_id,"cells":bounds},indent=2)+"\n")
    print(f"{sheet_id}: {len(bounds)} catalog cells")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("sheet_id")
    parser.add_argument("png",type=Path)
    args=parser.parse_args()
    pack(args.sheet_id,args.png)
