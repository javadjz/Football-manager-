#!/usr/bin/env python3
"""Build deterministic catalog assembly jobs. Never invokes an image generator."""
from __future__ import annotations
import argparse
import json
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
STYLE = ("Assemble only the listed owner-approved transparent catalog cells with their original anchors. "
         "Front-facing 85mm portrait framing, #0D0D10 dark matte studio backdrop, neutral even lighting, "
         "plain charcoal crew-neck presentation, natural skin pores and hair texture. Preserve the supplied "
         "skin and facial geometry. If a required cell is absent, mark missing; do not invent a face or kit.")

def cell(prefix: str, index: int) -> str:
    if not 1 <= index <= 40:
        raise ValueError(f"Invalid {prefix} cell: {index}")
    return f"{prefix}_{(index - 1) // 10 + 1:02d}:{(index - 1) % 10 + 1:02d}"

def allocate(weights: list[int], total: int) -> list[int]:
    if sum(weights) != 100:
        raise ValueError("Subgroup weights must sum to 100")
    values = [total * w // 100 for w in weights]
    order = sorted(range(len(weights)), key=lambda i: (-(total * weights[i] % 100), i))
    for i in order[:total - sum(values)]:
        values[i] += 1
    return values

def jobs(config: dict, mode: str, seed: int):
    rng = random.Random(seed)
    per_country = config["quotas"]["perCountryTest" if mode == "test" else "perCountryFull"]
    seen: set[tuple] = set()
    for bucket in config["buckets"]:
        countries = [c for c in bucket["countries"] for _ in range(per_country)]
        rng.shuffle(countries)
        groups = bucket["subgroups"]
        if any("countryIds" in group for group in groups):
            assignments = [next(g for g in groups if c in g["countryIds"]) for c in countries]
        else:
            assignments = [g for g, count in zip(groups, allocate([g["weight"] for g in groups], len(countries))) for _ in range(count)]
            rng.shuffle(assignments)
        if len(countries) != bucket["quota"][mode]:
            raise ValueError(f"Incorrect quota for {bucket['id']}")
        for index, (country, group) in enumerate(zip(countries, assignments), 1):
            for _ in range(500):
                detail = rng.choice(group["minorDetails"]) if rng.random() < 0.12 else 0
                # Sixteen-year-old scouts use only subtle or absent facial hair.
                detail = detail if detail in (0, 1, 23) else 0
                layers = {
                    "skin": cell("SKIN_BASE", rng.choice(group["skin"])),
                    "faceShape": cell("FACE_SHAPE", rng.randint(1, 40)),
                    "ears": cell("EAR", rng.randint(1, 40)),
                    "nose": cell("NOSE", rng.randint(1, 40)),
                    "eyes": cell("EXPR", rng.choice(group["eyes"])),
                    "mouth": cell("MOUTH", rng.randint(1, 40)),
                    "hair": cell("HAIR", rng.choice(group["hair"])),
                    "facialHair": cell("BEARD", detail) if detail else None,
                }
                signature = tuple(layers.values())
                if signature not in seen:
                    seen.add(signature)
                    break
            else:
                raise RuntimeError("Catalog combinations exhausted")
            yield {
                "id": f"fictional:{bucket['id']}:{index:04d}", "country": country,
                "regionBucket": bucket["id"], "subgroup": group["id"], "age": 16,
                "variantGroupId": "youth_16_20", "portraitType": "fictional",
                "layers": layers, "kitPolicy": "owner-catalog-neutral-shirt-or-no-kit",
                "framePolicy": "owner-approved-frame-only", "prompt": STYLE,
                "requiresApprovedAssets": True,
            }

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch", choices=["test", "full"], default="test")
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--config", type=Path, default=HERE / "buckets_config.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    rows = list(jobs(config, args.batch, args.seed))
    if len(rows) != config["quotas"][args.batch]:
        raise ValueError("Invalid total quota")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as file:
        for row in rows:
            file.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    print(f"{len(rows)} catalog assembly jobs; no images generated: {args.output}")

if __name__ == "__main__":
    main()
