# Arka & Alina Character Assets

Reusable character library for the Remotion/3D storytelling pipeline.

## Layout
- `arka/`: Arka profile, outfit catalog and animation manifest.
- `alina/`: Alina profile, outfit catalog and animation manifest.
- `pipeline/scene.schema.example.json`: sample scene configuration referencing character asset paths.
- `tools/generate_characters.py`: Blender procedural starter generator.

## Build
Requires Blender 3.6+ (Blender 4.x recommended). From this directory:

```bash
./tools/generate_with_blender.sh
# or
blender --background --python tools/generate_characters.py
```

Expected generated outputs:
- `arka/3d-model/arka_master.blend`, `arka/3d-model/arka.glb`
- `alina/3d-model/alina_master.blend`, `alina/3d-model/alina.glb`

The generated meshes are procedural starter models, not final studio-grade sculpts. Inspect and refine anatomy, topology, clothing, UVs, PBR textures, skin weights, facial shape keys and animation before production use. Outfit catalog entries are wardrobe slots, not separate garment meshes yet.

Visual reference sheets and the original design references remain in the supplied `character-production-pack-gas.zip` bundle; binary image assets are not copied by this GitHub text-file commit.
