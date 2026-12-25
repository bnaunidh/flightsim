#!/bin/bash
# The sea animals, from the downloads to assets/models/real/sealife/<kind>.glb.
#   bash tools/sealife/build.sh            (from the repo root or a worktree)
# Needs Blender (the app), and the packers in .claude/devtools/gltf (gltf-transform, ktx).
# The downloads are in ~/Desktop/flightsim-models-inbox/<folder>/model.glb (see assets/models/LICENSES.md);
# the working files go to ~/Downloads/Blender Projects/flightsim-assets/sealife/.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
case "$ROOT" in */.claude/worktrees/*) DEV="$ROOT/../../devtools/gltf" ;; *) DEV="$ROOT/.claude/devtools/gltf" ;; esac
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
INBOX="${INBOX:-$HOME/Desktop/flightsim-models-inbox}"
WORK="${WORK:-$HOME/Downloads/Blender Projects/flightsim-assets/sealife}"
OUT="$ROOT/assets/models/real/sealife"
GT="$DEV/node_modules/.bin/gltf-transform"
export PATH="$DEV/ktx/bin:/opt/homebrew/bin:$PATH"
export DYLD_LIBRARY_PATH="$DEV/ktx/lib"
mkdir -p "$WORK" "$OUT"
for pair in whale:whale-quaternius dolphin:dolphin-polygoogle; do
  kind="${pair%%:*}"
  nice -n 10 "$BLENDER" -b --factory-startup -P "$HERE/build_models.py" -- "$kind" "$INBOX/${pair##*:}/model.glb" "$WORK" "$@" 2>&1 | grep -E "BUILT|Error|Traceback" || true
  "$GT" etc1s "$WORK/$kind-raw.glb" "$WORK/$kind-a.glb" --slots baseColorTexture --quality 220 > /dev/null
  "$GT" meshopt "$WORK/$kind-a.glb" "$WORK/$kind-b.glb" --level medium > /dev/null
  cp "$WORK/$kind-b.glb" "$OUT/$kind.glb"
  ls -l "$OUT/$kind.glb" | awk '{print $5 " B  " $9}'
done
