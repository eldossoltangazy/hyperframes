#!/bin/sh
# Downloads the Khronos "Car Concept" model (CC BY 4.0) and writes public/car.glb.
set -e; cd "$(dirname "$0")/.."; W=.cache/car; mkdir -p $W
[ -f $W/CarConcept.glb ] || curl -fsSL -o $W/CarConcept.glb https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb
npm install --no-save --no-audit --no-fund @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.3.0
node tools/concept-car.mjs $W/CarConcept.glb public/car.glb
