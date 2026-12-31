#!/usr/bin/env python3
"""Audit existing real/fictional portrait pairs; no faces are generated."""
from __future__ import annotations
import argparse
import json
from pathlib import Path

def safe_path(root: Path, relative: str) -> Path:
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError("Pair path must stay inside the approved input directory")
    return path

def build(pairs_file: Path, root: Path, output: Path, cell_w: int = 132, cell_h: int = 152) -> int:
    from PIL import Image, ImageDraw, ImageOps
    pairs = json.loads(pairs_file.read_text(encoding="utf-8"))
    if not isinstance(pairs, list):
        raise ValueError("Expected [{id, real, fictional}]")
    approved = []
    for pair in pairs:
        real, fictional = safe_path(root,pair["real"]), safe_path(root,pair["fictional"])
        if not real.is_file() or not fictional.is_file():
            print(f"Skipped missing pair: {pair['id']}")
            continue
        approved.append((str(pair["id"]), real, fictional))
    if not approved:
        print("No approved image pairs available; no contact sheet written")
        return 0
    output.mkdir(parents=True, exist_ok=True)
    gap, label = 8, 24
    pair_w, pair_h = cell_w * 2 + gap * 3, cell_h + label + gap * 2
    for page, offset in enumerate(range(0,len(approved),20),1):
        sheet = Image.new("RGB",(4*pair_w,5*pair_h),"#0D0D10")
        draw = ImageDraw.Draw(sheet)
        for i,(ident,real,fictional) in enumerate(approved[offset:offset+20]):
            x,y=(i%4)*pair_w,(i//4)*pair_h
            for j,path in enumerate((real,fictional)):
                with Image.open(path) as src:
                    image=ImageOps.contain(ImageOps.exif_transpose(src).convert("RGB"),(cell_w,cell_h))
                    xx=x+gap+j*(cell_w+gap)+(cell_w-image.width)//2
                    yy=y+gap+(cell_h-image.height)//2
                    sheet.paste(image,(xx,yy))
                draw.text((x+gap+j*(cell_w+gap), y+cell_h+gap), "Real" if j==0 else "Catalog", fill="#F5F5F7")
            draw.text((x+gap,y+cell_h+gap+11),ident[:30],fill="#8E8E96")
        sheet.save(output/f"audit_{page:03d}.png")
    return len(approved)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pairs",type=Path,required=True,help="JSON array of approved relative file pairs")
    parser.add_argument("--input-dir",type=Path,required=True)
    parser.add_argument("--output-dir",type=Path,required=True)
    args=parser.parse_args()
    print(f"Audited {build(args.pairs,args.input_dir,args.output_dir)} pairs")

if __name__=="__main__":
    main()
