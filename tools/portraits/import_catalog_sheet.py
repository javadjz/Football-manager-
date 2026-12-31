"""Pack an owner-catalog PNG into a local WebP atlas; no game-state media."""
import argparse
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
CAT = ROOT / "assets/portraits/catalog"
SIZE = 256

def crop_sprite(image):
    alpha = image.getchannel("A")
    # Ignore tiny isolated low-alpha edge pixels from the transparent generation.
    mask = alpha.point(lambda a: 255 if a >= 160 else 0)
    box = mask.getbbox()
    if box is None:
        raise ValueError("Empty sprite")
    x0,y0,x1,y1=box
    if (x1-x0)*(y1-y0)<image.width*image.height*.02:
        raise ValueError("Sprite too small")
    return image.crop(box)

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
    for i,cell in enumerate(sheet["cells"]):
        col,row=i%5,i//5
        raw=image.crop((round(col*image.width/5),round(row*image.height/2),round((col+1)*image.width/5),round((row+1)*image.height/2)))
        sprite=crop_sprite(raw)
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
