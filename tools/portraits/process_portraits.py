"""Normalize explicitly approved catalog images; never fetch or generate faces."""
import argparse
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
MODES = {"real": "real", "fictional": "catalog", "silhouettes": "silhouettes"}
MATTE = (13, 13, 16)
SIZE = (384, 440)


def process(source, target, key, mode):
    import cv2
    import numpy as np
    from PIL import Image, ImageOps, ImageEnhance
    from io import BytesIO

    flags = []
    with Image.open(source) as raw:
        image = ImageOps.exif_transpose(raw).convert("RGBA")
    rgb = np.asarray(image.convert("RGB"))
    h, w = rgb.shape[:2]
    alpha = np.asarray(image.getchannel("A"))
    if alpha.min() == 255:
        if min(w, h) < 10:
            raise ValueError("image too small")
        mask = np.zeros((h, w), np.uint8)
        border = max(1, round(min(w, h) * .025))
        cv2.grabCut(rgb, mask, (border, border, w - 2*border, h - 2*border),
                    np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64),
                    5, cv2.GC_INIT_WITH_RECT)
        alpha = np.where((mask == 1) | (mask == 3), 255, 0).astype(np.uint8)
        if alpha.max() == 0:
            raise ValueError("background segmentation found no foreground")
        image.putalpha(Image.fromarray(alpha))
        flags.append("review_background_segmentation")
    cx, eye_y, face_h = w/2, h*.35, h*.5
    found = False
    if mode != "silhouettes":
        try:
            import mediapipe as mp
            with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1) as mesh:
                faces = mesh.process(rgb).multi_face_landmarks
            if faces:
                points = faces[0].landmark
                cx = (points[33].x + points[263].x)*w/2
                eye_y = (points[33].y + points[263].y)*h/2
                face_h = (max(p.y for p in points) - min(p.y for p in points))*h
                found = True
        except (ImportError, AttributeError, RuntimeError):
            flags.append("mediapipe_unavailable")
        if not found:
            gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            detector = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
            faces = detector.detectMultiScale(gray, 1.1, 4)
            if len(faces):
                x, y, fw, fh = max(faces, key=lambda f: f[2]*f[3])
                cx, eye_y, face_h = x+fw/2, y+fh*.40, fh
                flags.append("haar_alignment")
            else:
                flags.append("center_alignment_review")
    scale = SIZE[1]*.50/max(1, face_h)
    aligned = image.transform(SIZE, Image.Transform.AFFINE,
        (1/scale, 0, cx-SIZE[0]/2/scale, 0, 1/scale, eye_y-SIZE[1]*.40/scale),
        resample=Image.Resampling.BICUBIC, fillcolor=(0, 0, 0, 0))
    canvas = Image.new("RGBA", SIZE, (*MATTE, 255))
    canvas.alpha_composite(aligned)
    result = ImageEnhance.Color(canvas.convert("RGB")).enhance(.88)
    arr = np.asarray(result).astype(np.float32)
    lut = np.clip((np.arange(256)-128)*1.025+128, 0, 255).astype(np.uint8)
    arr = lut[arr.astype(np.uint8)].astype(np.float32)
    fade = np.clip((np.arange(SIZE[1])/SIZE[1]-.88)/.12, 0, 1)[:,None,None]
    arr = arr*(1-fade)+np.array(MATTE)*fade
    rng = np.random.default_rng(int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "big"))
    arr += rng.normal(0, 255*.015, (SIZE[1], SIZE[0], 1))*(1-fade)
    result = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    candidates = []
    for quality in range(95, 29, -5):
        buffer = BytesIO()
        result.save(buffer, format="WEBP", quality=quality, method=6)
        payload = buffer.getvalue()
        candidates.append(payload)
        if 18*1024 <= len(payload) <= 28*1024:
            break
    payload = min(candidates, key=lambda p: abs(len(p)-23*1024))
    if not 18*1024 <= len(payload) <= 28*1024:
        flags.append("outside_size_target")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(payload)
    return len(payload), flags


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=[*MODES, "all"], default="all")
    parser.add_argument("--input-dir", type=Path, default=ROOT/"assets/portraits/catalog")
    parser.add_argument("--index", type=Path, default=ROOT/"assets/portraits/catalog/index.json",
                        help="Approved JSON array of id, mode, source, regionBucket, optional ageBand/variantGroupId/playerId")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    base = args.input_dir.resolve()
    rows = json.loads(args.index.read_text()) if args.index.is_file() else []
    if not isinstance(rows, list):
        parser.error("index must be an array")
    selected = []
    ids = set()
    targets = set()
    for row in rows:
        mode = row["mode"]
        if mode not in MODES:
            parser.error("invalid mode")
        if args.mode not in ("all", mode):
            continue
        key = row["id"]
        safe = re.sub(r"[^a-zA-Z0-9_-]", "_", key)
        source = (base/row["source"]).resolve()
        relative = f"{MODES[mode]}/{safe}.webp"
        if not safe or key in ids or relative in targets or not source.is_relative_to(base) or not source.is_file():
            parser.error(f"invalid or duplicate approved record: {key}")
        ids.add(key)
        targets.add(relative)
        selected.append((row,source,relative))
    print(f"{len(selected)} approved input(s); mode={args.mode}; dry_run={args.dry_run}")
    if args.dry_run:
        return
    if not selected:
        parser.error("no approved inputs; supply catalog sheets/assembled images and index")
    manifest = ROOT/"assets/portraits/manifest.json"
    old = json.loads(manifest.read_text()) if manifest.exists() else {"schemaVersion":1,"entries":[]}
    entries = {entry["id"]:entry for entry in old["entries"]}
    flagged = []
    for row, source, relative in selected:
        key = row["id"]
        try:
            length, flags = process(source, manifest.parent/relative, key, row["mode"])
            entries[key] = {k:row[k] for k in ("id","mode","regionBucket","ageBand","variantGroupId","playerId") if k in row}
            entries[key].update(path=relative, bytes=length, sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest())
            if flags:
                flagged.append({"id":key,"flags":flags})
        except (ValueError, OSError, RuntimeError) as error:
            flagged.append({"id":key,"flags":[str(error)]})
    manifest.write_text(json.dumps({"schemaVersion":1,"entries":sorted(entries.values(), key=lambda e:e["id"])}, indent=2)+"\n")
    report = ROOT/"reports/flagged.json"
    report.parent.mkdir(parents=True,exist_ok=True)
    report.write_text(json.dumps(flagged,indent=2)+"\n")

if __name__ == "__main__":
    main()
