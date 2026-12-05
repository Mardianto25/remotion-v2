#!/usr/bin/env bash
set -euo pipefail
BLENDER_BIN="${BLENDER_BIN:-blender}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$BLENDER_BIN" --background --python "$ROOT/tools/generate_characters.py"
