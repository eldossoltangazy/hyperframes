// Turns Khronos "Car Concept" (CC BY 4.0) into public/car.glb: one mesh per material, wheels on their own pivots.
// Usage: node concept-car.mjs CarConcept.glb out.glb   (needs @gltf-transform/core, extensions, functions and meshoptimizer)
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { quantize, weld, simplifyPrimitive, prune } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const src = await io.read(process.argv[2]);
const DROP = /Wiper|Pedal|Engine|License|BrakePad$|Emblem|Variant/i;
const groups = new Map(),
  v0 = [0, 0, 0];
for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh(),
    nm = node.getName();
  if (!mesh || DROP.test(nm)) continue;
  const wm = node.getWorldMatrix(),
    named = /^Wheel(Front|Rear)(L|R)/.exec(nm)?.[0];
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute("POSITION"),
      nor = p.getAttribute("NORMAL"),
      ix = p.getIndices();
    const mat = p.getMaterial().getName();
    let wheel = named;
    if (!wheel && /^Tire/.test(mat)) {
      // tyres are unnamed nodes: find the corner they belong to
      pos.getElement(0, v0);
      const x = wm[0] * v0[0] + wm[4] * v0[1] + wm[8] * v0[2] + wm[12],
        z = wm[2] * v0[0] + wm[6] * v0[1] + wm[10] * v0[2] + wm[14];
      wheel = "Wheel" + (z > 0.24 ? "Front" : "Rear") + (x > 0 ? "L" : "R");
    }
    const key = (wheel ?? "Body") + "|" + mat.replace(/ Carmine$/, "");
    const g = groups.get(key) ?? { pos: [], nor: [], ix: [], wheel };
    groups.set(key, g);
    const base = g.pos.length / 3,
      v = [0, 0, 0];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      for (let r = 0; r < 3; r++)
        g.pos.push(wm[r] * v[0] + wm[4 + r] * v[1] + wm[8 + r] * v[2] + wm[12 + r]);
      nor.getElement(i, v);
      const n = [0, 1, 2].map((r) => wm[r] * v[0] + wm[4 + r] * v[1] + wm[8 + r] * v[2]),
        l = Math.hypot(...n) || 1;
      g.nor.push(n[0] / l, n[1] / l, n[2] / l);
    }
    for (let i = 0; i < ix.getCount(); i++) g.ix.push(base + ix.getScalar(i));
  }
}
const all = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
for (const g of groups.values())
  g.pos.forEach((x, i) => {
    all.lo[i % 3] = Math.min(all.lo[i % 3], x);
    all.hi[i % 3] = Math.max(all.hi[i % 3], x);
  });
console.log("bounds", all.lo, all.hi);
const doc = new Document(),
  buf = doc.createBuffer(),
  scene = doc.createScene(),
  piv = new Map();
let total = 0;
for (const g of groups.values())
  if (g.wheel) {
    const b = piv.get(g.wheel) ?? [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
    for (let i = 0; i < g.pos.length; i++) {
      const a = i % 3;
      b[2 * a] = Math.min(b[2 * a], g.pos[i]);
      b[2 * a + 1] = Math.max(b[2 * a + 1], g.pos[i]);
    }
    piv.set(g.wheel, b);
  }
for (const [key, g] of groups) {
  const b = piv.get(g.wheel),
    o = b ? [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2] : [0, 0, 0];
  const P = new Float32Array(g.pos.map((x, i) => x - o[i % 3])),
    m = doc.createMaterial(key.split("|")[1] || "None");
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(P).setBuffer(buf))
    .setAttribute(
      "NORMAL",
      doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.nor)).setBuffer(buf),
    )
    .setIndices(
      doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(g.ix)).setBuffer(buf),
    )
    .setMaterial(m);
  const mesh = doc.createMesh(key).addPrimitive(prim);
  scene.addChild(doc.createNode(key).setMesh(mesh).setTranslation(o));
}
await doc.transform(weld());
for (const m of doc.getRoot().listMeshes())
  for (const p of m.listPrimitives()) {
    const a = p.getIndices().getCount() / 3;
    if (a > 400)
      simplifyPrimitive(p, {
        simplifier: MeshoptSimplifier,
        ratio: /Paint/.test(m.getName()) ? 0.45 : 0.25,
        error: 0.0015,
      });
    const n = p.getIndices().getCount() / 3;
    total += n;
    console.log(m.getName(), a, "->", n);
  }
await doc.transform(prune(), quantize({ quantizePosition: 14, quantizeNormal: 10 }));
console.log("triangles", total, "pivots", JSON.stringify([...piv]));
await io.write(process.argv[3], doc);
