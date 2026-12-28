#!/bin/sh
# All garments, four solvers at a time.
cd "$(dirname "$0")"
printf '%s\n' "puffer tee shield strap" "coat boot oval bag" "hoodie puffpant sneaker beanie" "wide jogger shorts skirt corset balaclava headphones" |
  xargs -P4 -I{} sh -c 'OMP_NUM_THREADS=1 python3 garments.py {}' 2>&1 | grep -E '^==|^!!|Error'
cd ..
mkdir -p public/models
ls pipeline/raw/*.glb | xargs -P4 -I{} sh -c 'npx gltf-transform quantize {} public/models/$(basename {}) >/dev/null 2>&1'
