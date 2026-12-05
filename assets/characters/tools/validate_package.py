#!/usr/bin/env python3
from pathlib import Path
import json, sys
ROOT = Path(__file__).resolve().parents[1]
required = [
    "arka/character.json", "arka/outfits/catalog.json", "arka/animations/animation_manifest.json",
    "alina/character.json", "alina/outfits/catalog.json", "alina/animations/animation_manifest.json",
    "pipeline/scene.schema.example.json", "tools/generate_characters.py"
]
missing = [p for p in required if not (ROOT / p).is_file()]
if missing:
    print("MISSING:", *missing, sep="\n- ")
    sys.exit(1)
for name in ("arka", "alina"):
    json.loads((ROOT / name / "character.json").read_text())
    json.loads((ROOT / name / "outfits/catalog.json").read_text())
    json.loads((ROOT / name / "animations/animation_manifest.json").read_text())
    for rel in (f"{name}/3d-model/{name}_master.blend", f"{name}/3d-model/{name}.glb"):
        if not (ROOT / rel).exists():
            print("NOT GENERATED YET:", rel)
print("Character source package validated.")
