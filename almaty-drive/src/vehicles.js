import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { patch } from "./materials.js";

const lerp = (a, b, t) => a + (b - a) * t,
  sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
// z: forward. L length, W width, H height, wb wheelbase, belt line, cabin stations (rear glass base, rear roof, front roof, cowl)
export const SPECS = {
  sedan: {
    L: 4.85,
    W: 1.84,
    H: 1.45,
    wb: 2.82,
    wr: 0.34,
    belt: 0.95,
    hood: 0.94,
    trunk: 1.02,
    cab: [-1.78, -1.0, 0.32, 1.12],
    clr: 0.2,
    power: 7.2,
    top: 62,
    grip: 1.0,
    mass: 1,
    name: ["Седан", "Седан"],
  },
  suv: {
    L: 4.95,
    W: 1.96,
    H: 1.86,
    wb: 2.85,
    wr: 0.4,
    belt: 1.2,
    hood: 1.16,
    trunk: 1.2,
    cab: [-2.38, -2.12, 0.42, 1.1],
    clr: 0.28,
    power: 6.6,
    top: 56,
    grip: 0.95,
    mass: 1.4,
    off: 1,
    name: ["Жол талғамайтын", "Внедорожник"],
  },
  sport: {
    L: 4.36,
    W: 2.0,
    H: 1.15,
    wb: 2.8,
    wr: 0.384,
    belt: 0.84,
    hood: 0.8,
    trunk: 0.94,
    cab: [-1.9, -0.62, 0.12, 1.0],
    clr: 0.14,
    power: 12.5,
    top: 90,
    grip: 1.3,
    mass: 0.95,
    name: ["Спорткар", "Спорткар"],
  },
  hatch: {
    L: 4.05,
    W: 1.74,
    H: 1.5,
    wb: 2.55,
    wr: 0.31,
    belt: 0.95,
    hood: 0.95,
    trunk: 0.97,
    cab: [-1.96, -1.62, 0.3, 1.05],
    clr: 0.19,
    power: 6,
    top: 52,
    grip: 1,
    mass: 0.85,
    name: ["Хэтчбек", "Хэтчбек"],
  },
  van: {
    L: 5.3,
    W: 2.0,
    H: 2.25,
    wb: 3.2,
    wr: 0.35,
    belt: 1.25,
    hood: 1.2,
    trunk: 1.25,
    cab: [-2.58, -2.5, 1.0, 1.9],
    clr: 0.24,
    power: 5,
    top: 45,
    grip: 0.9,
    mass: 1.6,
    name: ["Фургон", "Фургон"],
  },
  bus: {
    L: 11.8,
    W: 2.52,
    H: 3.05,
    wb: 6.1,
    wr: 0.48,
    belt: 1.15,
    hood: 1.15,
    trunk: 1.15,
    cab: [-5.86, -5.82, 5.55, 5.84],
    clr: 0.3,
    power: 3.6,
    top: 28,
    grip: 0.9,
    mass: 5,
    name: ["Автобус", "Автобус"],
  },
  moto: {
    L: 2.1,
    W: 0.75,
    H: 1.2,
    wb: 1.42,
    wr: 0.32,
    power: 11,
    top: 72,
    grip: 1.15,
    mass: 0.3,
    name: ["Мотоцикл", "Мотоцикл"],
  },
  horse: {
    L: 2.3,
    W: 0.7,
    H: 1.7,
    wb: 1.3,
    wr: 0.3,
    power: 5,
    top: 17,
    grip: 1.4,
    mass: 0.5,
    off: 1,
    name: ["Ат", "Конь"],
  },
  heli: {
    L: 9,
    W: 2.4,
    H: 3.1,
    wb: 3,
    wr: 0.2,
    power: 9,
    top: 72,
    grip: 1,
    mass: 2,
    name: ["Тікұшақ", "Вертолёт"],
  },
};

// body shape per type: tum tumblehome, rr roof edge radius, cf/cr plan corner radius front/rear, tn/tr top rounding front/rear
const SHAPE = {
  sedan: { tum: 0.25, rr: 0.1, cf: 0.5, cr: 0.36, tn: 0.34, tr: 0.13, drop: 0.13 },
  suv: { tum: 0.16, rr: 0.09, cf: 0.36, cr: 0.2, tn: 0.18, tr: 0.1, drop: 0.05 },
  hatch: { tum: 0.2, rr: 0.1, cf: 0.5, cr: 0.3, tn: 0.34, tr: 0.12, drop: 0.14 },
  van: { tum: 0.1, rr: 0.1, cf: 0.34, cr: 0.14, tn: 0.3, tr: 0.08, drop: 0.1 },
  bus: { tum: 0.04, rr: 0.1, cf: 0.22, cr: 0.16, tn: 0.05, tr: 0.05, drop: 0 },
  sport: { tum: 0.3, rr: 0.1, cf: 0.6, cr: 0.4, tn: 0.34, tr: 0.13, drop: 0.14 },
};
const round = (d, r) => {
  // how far a rounded corner of radius r has receded, d metres from the end
  const e = Math.max(0, 1 - d / r);
  return r * (1 - Math.sqrt(1 - e * e * 0.985));
};
function bodyGeo(s, key, seg = 72) {
  const c = SHAPE[key],
    hl = s.L / 2,
    hw = s.W / 2,
    [zr0, zr1, zf1, zf0] = s.cab,
    bus = key === "bus",
    zs = new Set([zr0, zr1, zf1, zf0]);
  for (let i = 0; i <= seg; i++) zs.add(s.L * (-0.5 * Math.cos((Math.PI * i) / seg)));
  for (const d of seg > 20 ? [0.01, 0.03, 0.06] : [0.03]) zs.add(hl - d).add(d - hl);
  const Z = [...zs].sort((a, b) => a - b),
    pos = [],
    ix = [],
    M = 24,
    CUT = new Set([1, 8, 11]); // no faces between j and j + 1 here: the two points coincide, which keeps the crease sharp
  for (const z of Z) {
    const front = z > 0,
      d = hl - Math.abs(z),
      w =
        hw -
        round(d, front ? c.cf : c.cr) * 0.62 -
        (front ? 0.03 : 0.015) * sm(hl * 0.4, hl, Math.abs(z)),
      top0 =
        z > zf0
          ? lerp(s.belt, s.hood, sm(zf0, zf0 + 0.3, z)) - c.drop * Math.pow(sm(zf0, hl, z), 1.6)
          : z < zr0
            ? s.trunk
            : lerp(s.trunk, s.belt, sm(zr0, zr1 + 0.5, z)),
      belt = top0 - round(d, front ? c.tn : c.tr) * (front ? 0.55 : 0.6),
      k =
        z <= zr0 || z >= zf0
          ? 0
          : z < zr1
            ? (z - zr0) / (zr1 - zr0)
            : z > zf1
              ? (zf0 - z) / (zf0 - zf1)
              : 1,
      mid = (zr1 + zf1) / 2,
      crown = k === 1 ? 0.045 * Math.pow((z - mid) / ((zf1 - zr1) / 2 + 0.01), 2) : 0.045,
      up = k
        ? Math.max(
            0,
            (s.H - 0.03 - top0) * (k * 0.9 + 0.1 * Math.sin((k * Math.PI) / 2)) -
              (bus ? 0 : crown) * Math.min(1, k * 2),
          )
        : 0,
      yb = s.clr + round(d, 0.3) * 0.35 + (z < 0 && !bus ? 0.09 * sm(s.wb / 2 + s.wr, hl, -z) : 0),
      h = belt - yb,
      wb = w - 0.05,
      cr = bus ? 0.02 : 0.05;
    const P = [
      [0, yb],
      [w - 0.13, yb],
      [w - 0.13, yb],
      [w - 0.05, yb + 0.025],
      [w - 0.018, yb + 0.09],
      [w - 0.004, yb + h * 0.3],
      [w, yb + h * 0.52],
      [w - 0.002, yb + h * 0.66],
      [w - 0.006, yb + h * 0.77],
      [w - 0.006, yb + h * 0.77],
      [w - 0.03, yb + h * 0.82],
      [wb + 0.006, belt - 0.03],
      [wb + 0.006, belt - 0.03],
    ];
    for (const p of P.slice(3, 11))
      for (const zw of [s.wb / 2 + 0.06, -s.wb / 2 + 0.06]) {
        const q = Math.hypot(z - zw, p[1] - s.wr);
        p[0] += (bus ? 0.008 : 0.032) * (1 - sm(s.wr + 0.07, s.wr + 0.24, q));
      }
    if (up > 0.02) {
      const wt = wb - c.tum * Math.min(1, up / (s.H - s.belt)),
        rr = Math.min(c.rr, up * 0.45),
        yt = belt + up,
        gx = (t) => lerp(wb - 0.012, wt, t);
      P.push(
        [wb - 0.012, belt],
        [gx(0.35), belt + (up - rr) * 0.35],
        [gx(0.72), belt + (up - rr) * 0.72],
        [gx(1), yt - rr],
        [wt - rr * 0.16, yt - rr * 0.55],
        [wt - rr * 0.5, yt - rr * 0.18],
        [wt - rr * 1.05, yt],
        [wt * 0.72, yt + cr * 0.45],
        [wt * 0.45, yt + cr * 0.8],
        [wt * 0.2, yt + cr * 0.96],
        [0, yt + cr],
      );
    } else
      for (let q = 0; q <= 10; q++) {
        const t = q / 10,
          e = Math.min(1, t / 0.16);
        // rounded edge, then a slightly crowned lid with one raised line
        P.push([
          (wb - 0.006) * (1 - t),
          belt -
            0.03 * (1 - Math.sqrt(1 - (1 - e) * (1 - e))) +
            cr * (1 - (1 - t) * (1 - t)) * 1.2 +
            (t > 0.35 && !bus ? 0.012 : 0),
        ]);
      }
    for (let j = 0; j < M; j++) pos.push(P[j][0], P[j][1], z);
  }
  for (let i = 0; i < Z.length - 1; i++)
    for (let j = 0; j < M - 1; j++) {
      if (CUT.has(j)) continue;
      const a = i * M + j;
      ix.push(a, a + 1, a + M, a + 1, a + M + 1, a + M);
    }
  // flat end caps with their own vertices
  for (const i of [0, Z.length - 1]) {
    const o = pos.length / 3;
    for (let j = 0; j < M; j++) pos.push(pos[3 * (i * M + j)], pos[3 * (i * M + j) + 1], Z[i]);
    for (let j = 1; j < M - 1; j++) {
      if (i) ix.push(o, o + j, o + j + 1);
      else ix.push(o, o + j + 1, o + j);
    }
  }
  const n = pos.length / 3,
    m = ix.length,
    all = pos.slice();
  for (let i = 0; i < n; i++) all.push(-pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
  for (let i = 0; i < m; i += 3) ix.push(ix[i] + n, ix[i + 2] + n, ix[i + 1] + n);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(all, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  const nn = g.attributes.normal;
  for (let i = 0; i < 2 * n; i++)
    if (Math.abs(all[3 * i]) < 1e-5) {
      const l = Math.hypot(nn.getY(i), nn.getZ(i)) || 1;
      nn.setXYZ(i, 0, nn.getY(i) / l, nn.getZ(i) / l);
    }
  return g;
}

// ---------- small parts shared by the player's car and traffic: one mesh, coloured per vertex, plate from a tiny texture
let plateTex;
function trimMat() {
  if (!plateTex) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = "#111";
    g.lineWidth = 5;
    g.strokeRect(4, 20, 504, 104);
    g.fillStyle = "#00afca";
    g.fillRect(14, 32, 44, 30);
    g.fillStyle = "#ffd400";
    g.beginPath();
    g.arc(36, 47, 9, 0, 7);
    g.fill();
    g.fillStyle = "#111";
    g.font = "bold 27px Arial, sans-serif";
    g.fillText("KZ", 16, 104);
    g.font = "bold 88px Arial, sans-serif";
    g.textAlign = "center";
    g.fillText("777 ALM", 242, 104, 350);
    g.fillText("02", 462, 104, 78);
    g.fillRect(420, 20, 4, 104);
    plateTex = new THREE.CanvasTexture(c);
    plateTex.colorSpace = THREE.SRGBColorSpace;
    plateTex.anisotropy = 8;
  }
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: plateTex,
    roughness: 0.38,
    metalness: 0.25,
  });
}
const CHROME = [0.62, 0.64, 0.66],
  BLACK = [0.012, 0.012, 0.014];
const tcache = {};
export function trimGeo(key) {
  if (tcache[key]) return tcache[key];
  const s = SPECS[key],
    hl = s.L / 2,
    hw = s.W / 2,
    out = [],
    suv = key === "suv" || key === "van";
  const add = (g, col) => {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count,
      c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(col, 3 * i);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    if (!g.userData.plate) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) uv.set([0.5, 0.96], 2 * i);
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    out.push(g);
  };
  const b = (w, h, d, x, y, z, col, rx = 0, ry = 0, rz = 0) =>
    add(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), col);
  const plate = (y, z, back) => {
    const g = new THREE.PlaneGeometry(0.52, 0.112).toNonIndexed(),
      u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setY(i, u.getY(i) * 0.82 + 0.02);
    if (back) g.rotateY(Math.PI);
    g.translate(0, y, z);
    g.userData.plate = true;
    add(g, [0.85, 0.85, 0.85]);
    b(0.54, 0.13, 0.02, 0, y, z + (back ? 0.012 : -0.012), BLACK);
  };
  if (key === "bus") {
    plate(0.62, hl + 0.02);
    plate(0.72, -hl - 0.02, true);
    for (const x of [1, -1]) {
      b(0.07, 0.42, 0.2, x * (hw + 0.2), 2.25, hl - 0.05, BLACK);
      b(0.22, 0.03, 0.03, x * (hw + 0.08), 2.46, hl - 0.05, BLACK);
    }
    b(1.5, 0.22, 2.4, 0, s.H + 0.1, -1.6, [0.7, 0.7, 0.7]);
    return (tcache[key] = mergeGeometries(out));
  }
  // front: grille with slats, intake, lip
  const gy = s.hood * (suv ? 0.7 : 0.6),
    gw = hw * (suv ? 0.98 : 0.84),
    gh = suv ? 0.27 : 0.15,
    gz = hl - 0.005;
  b(gw, gh, 0.03, 0, gy, gz, BLACK);
  const ns = suv ? 4 : 3;
  for (let i = 0; i < ns; i++)
    b(
      gw - 0.04,
      suv ? 0.022 : 0.01,
      0.03,
      0,
      gy - gh / 2 + ((i + 0.5) * gh) / ns,
      gz + 0.012,
      suv ? CHROME : [0.1, 0.1, 0.11],
    );
  for (const t of [1, -1]) {
    b(gw + 0.03, 0.02, 0.045, 0, gy + (t * gh) / 2, gz + 0.008, CHROME);
    b(0.022, gh, 0.045, (t * gw) / 2, gy, gz + 0.008, CHROME);
  }
  add(
    new THREE.CylinderGeometry(0.062, 0.062, 0.03, 20)
      .rotateX(Math.PI / 2)
      .translate(0, gy, gz + 0.03),
    CHROME,
  );
  b(hw * 1.02, 0.1, 0.03, 0, s.clr + 0.15, hl - 0.005, BLACK);
  b(hw * 1.16, 0.035, 0.09, 0, s.clr + 0.05, hl - 0.045, suv ? CHROME : BLACK);
  plate(s.clr + 0.265, hl + 0.022);
  // rear: plate recess, strip, lower valance
  const ry = suv ? s.trunk * 0.66 : s.trunk * 0.6;
  plate(ry, -hl - 0.022, true);
  b(suv ? 0.92 : 0.62, 0.028, 0.03, 0, ry + 0.095, -hl - 0.008, CHROME);
  b(hw * 1.4, 0.13, 0.05, 0, s.clr + 0.17, -hl + 0.012, BLACK);
  if (suv) b(hw * 1.4, 0.028, 0.03, 0, s.clr + 0.25, -hl, CHROME);
  for (const x of [1, -1]) {
    add(
      new THREE.CylinderGeometry(0.035, 0.035, 0.14, 14, 1, true)
        .rotateX(Math.PI / 2)
        .translate(x * hw * 0.62, s.clr + 0.09, -hl),
      CHROME,
    );
    b(0.2, 0.03, 0.02, x * hw * 0.74, s.clr + 0.29, -hl + 0.0, [0.4, 0.01, 0.01]);
    // mirrors
    const mz = s.cab[3] - 0.42,
      my = s.belt + 0.07;
    b(0.16, 0.03, 0.06, x * (hw - 0.02), my - 0.05, mz + 0.01, BLACK);
    add(
      new THREE.SphereGeometry(0.12, 14, 10)
        .scale(0.95, 0.68, 0.62)
        .translate(x * (hw + 0.1), my + 0.02, mz),
      key === "van" ? BLACK : [0.05, 0.05, 0.055],
    );
    b(0.15, 0.1, 0.005, x * (hw + 0.1), my + 0.02, mz - 0.07, [0.45, 0.5, 0.55]);
    // door handles
    const [a, rb, rf] = s.cab;
    for (const z of [(rb + rf) / 2 - 0.27, a + 0.7])
      if (Math.abs(z + s.wb / 2 - 0.06) > 0.1 || suv)
        b(0.03, 0.022, 0.17, x * (hw + 0.012), s.belt - 0.17, z, suv ? CHROME : [0.2, 0.2, 0.21]);
    if (key === "suv") {
      add(
        new THREE.CylinderGeometry(0.018, 0.018, 2.3, 8)
          .rotateX(Math.PI / 2)
          .translate(x * 0.66, s.H + 0.05, -0.85),
        CHROME,
      );
      for (const z of [-1.95, -0.85, 0.25]) b(0.03, 0.06, 0.08, x * 0.66, s.H + 0.015, z, BLACK);
      b(0.14, 0.045, 1.75, x * (hw + 0.0), s.clr + 0.03, 0.06, [0.09, 0.09, 0.095]);
    }
  }
  if (key === "suv" || key === "hatch")
    b(s.W * 0.64, 0.03, 0.24, 0, s.H - 0.035, s.cab[1] - 0.14, [0.03, 0.03, 0.033], -0.08);
  add(
    new THREE.ConeGeometry(0.035, 0.1, 8)
      .scale(0.5, 1, 2)
      .translate(0, s.H + 0.05, s.cab[1] + 0.25),
    BLACK,
  );
  // wipers
  const [, , f1, f0] = s.cab,
    slope = Math.atan2(s.H - s.belt, f0 - f1);
  for (const x of [0.32, -0.28])
    b(
      0.62,
      0.012,
      0.016,
      x,
      s.belt + 0.075 + Math.sin(slope) * 0.02,
      f0 - 0.065,
      BLACK,
      0,
      0,
      0.05,
    );
  return (tcache[key] = mergeGeometries(out));
}

// ---------- the sports car: Khronos "Car Concept" (CC BY 4.0), prepared by tools/concept-car.mjs
let concept = null;
export async function loadCar(url = "car.glb") {
  const r = await fetch(url);
  const g = await new GLTFLoader().parseAsync(await r.arrayBuffer(), "");
  concept = g.scene;
}

// Paint, glass, lamps, seams and arches are regions in object space, so one mesh looks detailed up close
export function carMat(key, { physical = true, kit = 0 } = {}) {
  const s = SPECS[key],
    [a, b, c, d] = s.cab,
    hl = s.L / 2,
    f = (x) => x.toFixed(3),
    bus = s.L > 8;
  const m = physical
    ? new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.35,
        roughness: 0.42,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
      })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.25 });
  const u = { uBrake: { value: 0 }, uRev: { value: 0 }, uHead: { value: 0 }, uSiren: { value: 0 } };
  m.userData.u = u;
  const uns = Object.fromEntries(Object.entries(u));
  patch(
    m,
    {
      vs: "varying vec3 vO; varying vec3 vON;",
      vsMain: "vO = position; vON = normal;",
      uniforms: uns,
      fs: `varying vec3 vO; varying vec3 vON; uniform float uBrake, uRev, uHead, uSiren; float cR, cM, cG; vec3 cE;
    float seam(float x, float w){ float a = fwidth(x) + .0015; return 1. - smoothstep(w, w + a, abs(x)); }
    float ss(float a, float b, float x){ return smoothstep(a, b, x); }`,
      color: `{
      vec3 o = vO; float ax = abs(o.x), zn = o.z / ${f(hl)}; cR = .4; cM = .35; cG = 0.; cE = vec3(0.); vec3 c = diffuseColor.rgb;
      float wz = min(abs(o.z - ${f(s.wb / 2 + 0.06)}), abs(o.z + ${f(s.wb / 2 - 0.06)})), wd = length(vec2(wz, o.y - ${f(s.wr)}));
      if (wd < ${f(s.wr + 0.055)} && ax > ${f(s.W / 2 - 0.36)}) discard;
      float belt = o.z > ${f(d)} ? 9. : o.z < ${f(a)} ? 9. : mix(${f(s.trunk)}, ${f(s.belt)}, ss(${f(a)}, ${f(b + 0.5)}, o.z));
      float side = step(.55, abs(vON.x)); float low = ${f(s.clr)};
      // black sills and bumper inserts
      float trim = 1. - ss(low + .1, low + .115, o.y); trim = max(trim, (1. - ss(${f(s.wr + 0.085)}, ${f(s.wr + 0.095)}, wd)) * ${s.off ? "1." : "0."} * side);
      c = mix(c, vec3(.018), trim); cR = mix(cR, .7, trim); cM *= 1. - trim;
      // doors
      float mid = ${f((b + c) / 2 - 0.05)}; float ds = 0.;
      ${
        bus
          ? ""
          : `float inD = step(low + .13, o.y) * step(o.y, belt) * step(ax * 0. + .5, abs(vON.x));
      ds = max(seam(o.z - mid, .003), max(seam(o.z - ${f(d - 0.12)}, .003), seam(o.z - ${f(a + 0.55)}, .003) * step(${f(s.wr + 0.07)}, wd))) * inD;
      ds = max(ds, seam(o.y - ${f(s.hood - 0.06)}, .003) * step(${f(d)}, o.z) * step(.3, ax) * step(o.z, ${f(hl - 0.25)}));
      float hd = max(step(abs(o.z - mid - .0 + .2), .085), step(abs(o.z - ${f(a + 0.55)} - .16), .085)) * step(abs(o.y - ${f(s.belt - 0.13)}), .014) * side; c = mix(c, vec3(.55), hd); cM = mix(cM, 1., hd);`
      }
      c *= 1. - .85 * ds;
      // glass
      float g = 0.; 
      float pil = min(abs(o.z - mid) , min(abs(o.z - ${f(a + 0.32)}) + step(.5, ${bus ? "1." : "0."}), 9.));
      if (o.y > belt + .035 && vON.y < .75 && abs(vON.x) > .45) { g = step(.035, pil) * ss(0., .01, ${f(s.H - 0.075)} - o.y) * step(${f(a + 0.12)}, o.z) * step(o.z, ${f(d - 0.1)}); ${bus ? "g *= step(.05, abs(fract(o.z / 1.45) - .5) * 1.45 * 0. + abs(mod(o.z, 1.45) - .7));" : ""} if (g < .5 && vON.y < .6) { c = mix(c, vec3(.02), .0); } }
      float scr = 0.; if (abs(vON.x) <= .45 && o.y > ${f(s.belt + 0.02)}) { scr = o.z > ${f(c - 0.0)} ? 1. : 0.; if (o.z < ${f(b + 0.0)} && o.z > ${f(a)}) scr = ${s.cab[0] < -hl + 0.2 && bus ? "1." : "1."}; scr *= step(o.y, ${f(s.H - 0.03)}); }
      g = max(g, scr);
      c = mix(c, vec3(.012, .016, .018), g); cR = mix(cR, .04, g); cM = mix(cM, 0., g); cG = g;
      // lamps and grille
      { float bk = step(.5, -vON.z) * step(o.z, 0.); float lid = max(seam(o.y - ${f(s.trunk * 0.5)}, .004) * step(ax, ${f(s.W * 0.4)}), seam(ax - ${f(s.W * 0.4)}, .004) * step(${f(s.trunk * 0.5)}, o.y)) * bk; c *= 1. - .85 * lid; float dif = bk * (1. - ss(${f(s.clr + 0.24)}, ${f(s.clr + 0.25)}, o.y)); c = mix(c, vec3(.02), dif); cR = mix(cR, .6, dif); float ex = dif * (1. - ss(.04, .047, length(vec2(ax - ${f(s.W * 0.33)}, o.y - ${f(s.clr + 0.18)})))); c = mix(c, vec3(.09), ex); }
      float front = ss(${f(hl - 0.42)}, ${f(hl - 0.4)}, o.z), back = ss(${f(hl - 0.3)}, ${f(hl - 0.28)}, -o.z); float ly = ${f(s.hood * 0.73)};
      float hl_ = front * step(${f(s.W * 0.27)}, ax) * step(abs(o.y - ly - (ax - ${f(s.W * 0.3)}) * .12), ${s.H > 1.7 ? ".075" : ".056"}) * step(${f(s.clr + 0.1)}, o.y);
      float tl = back * step(${f(s.W * (bus ? 0.4 : 0.22))}, ax) * step(abs(o.y - ${f(s.trunk * 0.79)}), ${bus ? ".22" : s.H > 1.7 ? ".125" : ".082"}), bar = back * step(abs(o.y - ${f(s.trunk * 0.79)}), .016) * ${bus ? "0." : "1."};
      { float hy = o.y - ly - (ax - ${f(s.W * 0.3)}) * .12; float lens = 1. - ss(.03, .036, min(length(vec2(ax - ${f(s.W * 0.33)}, hy)), length(vec2(ax - ${f(s.W * 0.4)}, hy)))); float drl = step(hy, -.026);
      c = mix(c, mix(vec3(.05), vec3(.8), lens), hl_); cR = mix(cR, .06, hl_); cE += hl_ * vec3(1., .97, .9) * (lens * uHead * 6. + drl * (.5 + uHead * 2.)); }
      float t_ = max(tl, bar); c = mix(c, vec3(.42, .008, .01), t_); cR = mix(cR, .12, t_); c *= 1. - t_ * .6 * step(.8, fract(o.y * 22.)); cE += t_ * vec3(1., .03, .015) * (.2 + uHead * .5 + uBrake * 1.5); cE += back * step(abs(ax - ${f(s.W * 0.2)}), .05) * step(abs(o.y - ${f(s.trunk * 0.79)}), .05) * uRev * 3.;
      ${kit === 1 ? `float ck = step(.5, abs(vON.x)) * step(abs(o.y - ${f(s.belt - 0.24)}), .055) * step(abs(o.z), 1.5); c = mix(c, vec3(.03) + .8 * step(.5, mod(floor(o.z / .055) + floor(o.y / .055), 2.)), ck);` : ""}
      ${kit === 2 ? `float pb = side * (1. - g) * step(low + .12, o.y); c = mix(c, vec3(.02, .09, .42), pb * step(abs(o.y - ${f(s.belt - 0.28)}), .12)); c = mix(c, vec3(.9, .72, .05), pb * step(abs(o.y - ${f(s.belt - 0.13)}), .012));` : ""}
      ${bus ? "c = mix(c, vec3(.9), side * (1. - g) * step(2.5, o.y)); " : ""}
      c = mix(c, vec3(.85, .88, .93), uSnow * .0 * vON.y);
      diffuseColor.rgb = c;
    }`,
      rough: "roughnessFactor = cR;",
      emis: "totalEmissiveRadiance += cE; metalnessFactor = cM;",
    },
    "car" + key + physical + kit,
  );
  return m;
}

const darkM = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.9 }),
  rimM = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.22, metalness: 0.95 }),
  tireM = new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.92 });
function wheelGeos(r, w) {
  const t = new THREE.LatheGeometry(
      [
        [r * 0.66, -w / 2],
        [r * 0.93, -w / 2],
        [r * 0.99, -w * 0.38],
        [r, -w * 0.2],
        [r, w * 0.2],
        [r * 0.99, w * 0.38],
        [r * 0.93, w / 2],
        [r * 0.66, w / 2],
      ].map((p) => new THREE.Vector2(...p)),
      32,
    ).rotateZ(Math.PI / 2),
    parts = [
      new THREE.LatheGeometry(
        [
          [r * 0.67, -w * 0.48],
          [r * 0.6, -w * 0.3],
          [r * 0.6, w * 0.3],
          [r * 0.67, w * 0.48],
          [r * 0.62, w * 0.49],
        ].map((p) => new THREE.Vector2(...p)),
        32,
      ).rotateZ(Math.PI / 2),
    ];
  for (const sd of [1, -1]) {
    for (let i = 0; i < 5; i++)
      for (const k of [-0.12, 0.12])
        parts.push(
          new THREE.BoxGeometry(0.025, r * 0.56, r * 0.09)
            .translate(sd * w * 0.38, r * 0.34, 0)
            .rotateX((i * 6.2832) / 5 + k),
        );
    parts.push(
      new THREE.CylinderGeometry(r * 0.13, r * 0.13, 0.04, 16)
        .rotateZ(Math.PI / 2)
        .translate(sd * w * 0.4, 0, 0),
    );
  }
  const disc = new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.03, 24).rotateZ(Math.PI / 2);
  return [t, mergeGeometries(parts.map((g) => g.toNonIndexed())), disc];
}
let TRIM;
export const trimMaterial = () => (TRIM ??= trimMat());
const geoCache = {};
export const carGeo = (k, lo) => (geoCache[k + lo] ??= bodyGeo(SPECS[k], k, lo ? 14 : 96));
export function carLoGeo(k) {
  // body + wheels in one geometry for instanced traffic (wheels flagged by a far-away normal trick are avoided: plain dark boxes inside arches)
  return carGeo(k, true);
}
export function wheelsGeo(k) {
  const s = SPECS[k],
    out = [];
  for (const z of [s.wb / 2 + 0.06, -s.wb / 2 + 0.06])
    for (const x of [1, -1])
      out.push(
        new THREE.CylinderGeometry(s.wr, s.wr, 0.2, 14)
          .rotateZ(Math.PI / 2)
          .translate(x * (s.W / 2 - 0.14), s.wr, z)
          .toNonIndexed(),
        new THREE.CylinderGeometry(s.wr * 0.62, s.wr * 0.62, 0.215, 10)
          .rotateZ(Math.PI / 2)
          .translate(x * (s.W / 2 - 0.14), s.wr, z)
          .toNonIndexed(),
      );
  const g = mergeGeometries(out),
    n = g.attributes.position.count,
    c = new Float32Array(n * 3);
  let o = 0;
  for (let q = 0; q < out.length; q++) {
    const k2 = out[q].attributes.position.count,
      v = q % 2 ? 0.5 : 0.02;
    for (let i = 0; i < k2; i++) c.fill(v, 3 * (o + i), 3 * (o + i) + 3);
    o += k2;
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  const w = mergeGeometries([
      g,
      paint(new THREE.BoxGeometry(s.W - 0.34, 0.5, s.L * 0.86).translate(0, s.clr + 0.28, 0), 0.01),
    ]),
    uv = w.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.96);
  return mergeGeometries([w, trimGeo(k)]);
}
function paint(g, v) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count;
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3));
  return g;
}

const box = (w, h, d, x, y, z, m) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = true;
  return b;
};
const caps = (r, l, m, x, y, z, rx = 0, rz = 0) => {
  const b = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14), m);
  b.position.set(x, y, z);
  b.rotation.set(rx, 0, rz);
  b.castShadow = true;
  return b;
};
function rider(seatY, lean, kit) {
  const g = new THREE.Group(),
    coat = new THREE.MeshStandardMaterial({ color: kit ? 0x14486e : 0x1b1c20, roughness: 0.7 }),
    pants = new THREE.MeshStandardMaterial({ color: 0x23242a, roughness: 0.9 }),
    skin = new THREE.MeshStandardMaterial({ color: 0xc08a62, roughness: 0.7 });
  const t = caps(0.17, 0.34, coat, 0, seatY + 0.36, 0.02 + lean * 0.2, lean);
  g.add(t);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.135, 20, 16),
    kit ? skin : new THREE.MeshPhysicalMaterial({ color: 0xd8dde2, roughness: 0.2, clearcoat: 1 }),
  );
  head.position.set(0, seatY + 0.79, 0.08 + lean * 0.42);
  head.castShadow = true;
  g.add(head);
  if (kit) {
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.17, 0.3, 18),
      new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.9 }),
    );
    hat.position.set(0, seatY + 1.0, 0.08 + lean * 0.42);
    g.add(hat);
  }
  for (const s of [1, -1]) {
    g.add(caps(0.055, 0.42, coat, s * 0.25, seatY + 0.4, 0.3 + lean * 0.2, 1.05 + lean * 0.3));
    g.add(caps(0.08, 0.36, pants, s * 0.22, seatY - 0.02, 0.2, 1.25));
    g.add(caps(0.065, 0.38, pants, s * 0.27, seatY - 0.32, 0.34, 0.15));
  }
  return g;
}

export class Vehicle {
  constructor(key, color = 0xb01217, q = {}) {
    this.key = key;
    this.s = SPECS[key];
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.wheels = [];
    this.u = null;
    this.t = 0;
    const s = this.s;
    if (key === "moto") this.moto(color);
    else if (key === "horse") this.horse();
    else if (key === "heli") this.heli(color);
    else if (key === "sport" && concept) this.concept(color);
    else {
      const mat = carMat(key, { physical: q.physical !== false, kit: q.kit || 0 });
      mat.color.set(color);
      this.u = mat.userData.u;
      const b = new THREE.Mesh(carGeo(key, false), mat);
      b.castShadow = b.receiveShadow = true;
      this.body.add(b);
      this.paint = mat;
      this.body.add(box(s.W - 0.42, 0.42, s.L * 0.9, 0, s.clr + 0.3, 0, darkM));
      const tr = new THREE.Mesh(trimGeo(key), (TRIM ??= trimMat()));
      tr.castShadow = true;
      this.body.add(tr);
      if (q.kit === 1) {
        const t = box(
          0.5,
          0.17,
          0.2,
          0,
          s.H + 0.11,
          -0.3,
          new THREE.MeshStandardMaterial({
            color: 0xffc21a,
            emissive: 0xffa400,
            emissiveIntensity: 0.9,
          }),
        );
        this.body.add(t);
      }
      if (q.kit === 2) {
        this.siren = [0x1030ff, 0xff1010].map((c, i) => {
          const t = box(
            0.5,
            0.11,
            0.24,
            i ? -0.3 : 0.3,
            s.H + 0.09,
            -0.3,
            new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0 }),
          );
          this.body.add(t);
          return t;
        });
      }
      const wg = wheelGeos(s.wr, key === "sport" ? 0.27 : 0.23);
      for (const z of [s.wb / 2 + 0.06, -s.wb / 2 + 0.06])
        for (const x of [1, -1]) {
          const h = new THREE.Group(),
            r = new THREE.Group();
          h.position.set(x * (s.W / 2 - 0.15), s.wr, z);
          const a = new THREE.Mesh(wg[0], tireM),
            b2 = new THREE.Mesh(wg[1], rimM),
            d = new THREE.Mesh(wg[2], darkM);
          a.castShadow = true;
          r.add(a, b2, d);
          h.add(r);
          this.root.add(h);
          this.wheels.push({ h, r, front: z > 0, y0: s.wr });
        }
    }
  }
  concept(color) {
    const P = (c, r) =>
        new THREE.MeshPhysicalMaterial({
          color: c,
          metalness: 0.45,
          roughness: r,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
        }),
      D = (c, r, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }),
      lamp = (c) =>
        new THREE.MeshStandardMaterial({
          color: 0x101010,
          emissive: c,
          emissiveIntensity: 0.3,
          roughness: 0.2,
        });
    const paint = P(color, 0.3),
      u = { uBrake: { value: 0 }, uRev: { value: 0 }, uHead: { value: 0 }, uSiren: { value: 0 } },
      tail = lamp(0xff0805),
      head = lamp(0xcfe2ff),
      M = {
        "Paint 1": paint,
        "Paint 2": P(0x16171a, 0.35),
        Glass: new THREE.MeshPhysicalMaterial({
          color: 0x0a0e10,
          roughness: 0.03,
          metalness: 0,
          transparent: true,
          opacity: 0.62,
          clearcoat: 1,
        }),
        Mechanical: D(0x1a1a1b, 0.7),
        "Interior 1": D(0x0c0c0d, 0.7),
        "Interior 2": D(0x17181a, 0.7),
        "Interior 3": D(0x7a1a14, 0.6),
        Floormat: D(0x080808, 0.9),
        "Panel Sides": D(0x0c0c0d, 0.5),
        Dashboard: lamp(0xff6010),
        Hardware: D(0xa0a4a8, 0.3, 0.9),
        Signallight: D(0x8a3a04, 0.3),
        Brakelight: tail,
        Headlight: head,
        Mirror: D(0xbfc8d0, 0.03, 1),
        Rim1: D(0x17181a, 0.35, 0.6),
        Rim2: D(0xc9ccd0, 0.18, 1),
        Disc: D(0x8a8c8e, 0.35, 0.9),
        Tireside: tireM,
        Tiretread: tireM,
      };
    this.paint = paint;
    this.u = u;
    this.lamps = [tail, head];
    const spin = {};
    concept.updateMatrixWorld(true);
    concept.traverse((o) => {
      if (!o.isMesh) return;
      const mn = o.material.name,
        m = new THREE.Mesh(o.geometry, M[mn] || darkM),
        // GLTFLoader strips "|" from names; quantised meshes carry their scale in the node
        w =
          /^Wheel(Front|Rear)([LR])/.exec(o.name) ||
          /^Wheel(Front|Rear)([LR])/.exec(o.parent?.name || "");
      m.castShadow = mn !== "Glass";
      m.receiveShadow = true;
      m.applyMatrix4(o.matrixWorld);
      if (!w) return this.body.add(m);
      if (w[1] === "Front") return;
      (spin[w[2]] ??= []).push(m);
    });
    const r = 0.384;
    for (const z of [1.485, -1.314])
      for (const sd of ["L", "R"]) {
        const x = sd === "L" ? 1 : -1,
          h = new THREE.Group(),
          g = new THREE.Group();
        h.position.set(x * 0.985, r, z);
        for (const m of spin[sd] || []) {
          const c = m.clone();
          c.position.x -= x * 0.985;
          c.position.y -= r;
          c.position.z += 1.314;
          g.add(c);
        }
        h.add(g);
        this.root.add(h);
        this.wheels.push({ h, r: g, front: z > 0, y0: r });
      }
  }
  moto(color) {
    const P = new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0.4,
        roughness: 0.3,
        clearcoat: 1,
      }),
      B = this.body,
      wg = wheelGeos(0.32, 0.14);
    for (const z of [0.72, -0.7]) {
      const h = new THREE.Group(),
        r = new THREE.Group();
      h.position.set(0, 0.32, z);
      wg.forEach((g, i) => r.add(new THREE.Mesh(g, [tireM, rimM, darkM][i])));
      h.add(r);
      this.body.add(h);
      this.wheels.push({ h, r, front: z > 0, y0: 0.32, lean: 1 });
    }
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 16), P);
    tank.scale.set(0.72, 0.72, 1.35);
    tank.position.set(0, 0.86, 0.12);
    tank.castShadow = true;
    B.add(tank);
    const fr = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), P);
    fr.scale.set(0.95, 1.2, 1);
    fr.position.set(0, 0.92, 0.6);
    B.add(fr);
    B.add(
      box(0.22, 0.09, 0.62, 0, 0.84, -0.4, darkM),
      box(0.17, 0.12, 0.32, 0, 0.9, -0.72, P),
      box(0.3, 0.32, 0.42, 0, 0.5, 0.05, rimM),
      box(0.06, 0.1, 0.9, 0.09, 0.42, -0.35, rimM),
      box(0.66, 0.03, 0.03, 0, 1.08, 0.5, darkM),
    );
    for (const s of [1, -1]) B.add(caps(0.025, 0.62, rimM, s * 0.1, 0.62, 0.65, -0.28));
    B.add(caps(0.05, 0.5, rimM, -0.17, 0.45, -0.5, 1.35));
    this.lamp = box(
      0.18,
      0.1,
      0.03,
      0,
      0.92,
      0.8,
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 2 }),
    );
    this.tail = box(
      0.14,
      0.05,
      0.03,
      0,
      0.92,
      -0.89,
      new THREE.MeshStandardMaterial({ color: 0x600, emissive: 0xff0800, emissiveIntensity: 1 }),
    );
    B.add(this.lamp, this.tail, rider(0.9, 0.5, 0));
  }
  horse() {
    const c = new THREE.MeshStandardMaterial({ color: 0x5a3219, roughness: 0.75 }),
      d = new THREE.MeshStandardMaterial({ color: 0x1a100a, roughness: 0.9 }),
      B = this.body;
    const loft = (pts, m) => {
      const pos = [],
        ix = [],
        K = 16;
      pts.forEach(([x, y, z, rx, ry, tx = 0], i) => {
        for (let k = 0; k <= K; k++) {
          const t = (k / K) * 6.28318;
          pos.push(
            x + Math.cos(t) * rx,
            y + Math.sin(t) * ry * Math.cos(tx),
            z + Math.sin(t) * ry * Math.sin(tx),
          );
        }
        if (i)
          for (let k = 0; k < K; k++) {
            const a = (i - 1) * (K + 1) + k,
              b = a + 1,
              e = a + K + 1,
              f = e + 1;
            ix.push(a, b, e, b, f, e);
          }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      const M = new THREE.Mesh(g, m.clone());
      M.material.side = THREE.DoubleSide;
      M.castShadow = true;
      return M;
    };
    B.add(
      loft(
        [
          [0, 1.22, -0.84, 0.02, 0.02],
          [0, 1.22, -0.8, 0.17, 0.2],
          [0, 1.23, -0.62, 0.28, 0.31],
          [0, 1.2, -0.3, 0.28, 0.3],
          [0, 1.16, 0.05, 0.3, 0.32],
          [0, 1.2, 0.4, 0.27, 0.34],
          [0, 1.24, 0.62, 0.21, 0.29],
          [0, 1.27, 0.74, 0.1, 0.15],
          [0, 1.27, 0.77, 0.01, 0.01],
        ],
        c,
      ),
    );
    this.neck = new THREE.Group();
    this.neck.position.set(0, 1.32, 0.56);
    this.neck.add(
      loft(
        [
          [0, -0.02, -0.02, 0.17, 0.27, -0.75],
          [0, 0.22, 0.18, 0.13, 0.2, -0.75],
          [0, 0.45, 0.36, 0.1, 0.15, -0.7],
          [0, 0.6, 0.46, 0.09, 0.12, -0.5],
        ],
        c,
      ),
      loft(
        [
          [0, 0.63, 0.36, 0.02, 0.03],
          [0, 0.63, 0.4, 0.09, 0.13],
          [0, 0.6, 0.52, 0.1, 0.14, 0.3],
          [0, 0.5, 0.7, 0.075, 0.1, 0.4],
          [0, 0.4, 0.87, 0.06, 0.075, 0.4],
          [0, 0.37, 0.93, 0.02, 0.02, 0.4],
        ],
        c,
      ),
    );
    for (const s of [1, -1]) {
      const e = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 8), c);
      e.position.set(s * 0.06, 0.8, 0.42);
      this.neck.add(e);
    }
    for (let i = 0; i < 7; i++)
      this.neck.add(caps(0.035, 0.16, d, 0, 0.18 + i * 0.09, 0.0 + i * 0.065, -0.9));
    B.add(this.neck);
    const tail = caps(0.06, 0.55, d, 0, 1.0, -0.95, 0.25);
    this.tailM = tail;
    B.add(tail);
    this.legs = [];
    for (const [x, z, ph] of [
      [0.15, 0.48, 0],
      [-0.15, 0.48, 0.12],
      [0.16, -0.58, 0.5],
      [-0.16, -0.58, 0.62],
    ]) {
      const u = new THREE.Group(),
        l = new THREE.Group();
      u.position.set(x, 1.08, z);
      u.add(caps(0.085, 0.36, c, 0, -0.2, 0));
      l.position.y = -0.48;
      l.add(caps(0.05, 0.36, c, 0, -0.22, 0), box(0.12, 0.09, 0.14, 0, -0.52, 0.02, d));
      u.add(l);
      B.add(u);
      this.legs.push({ u, l, ph, back: z < 0 });
    }
    B.add(
      box(
        0.5,
        0.06,
        0.55,
        0,
        1.5,
        -0.05,
        new THREE.MeshStandardMaterial({ color: 0x8c1d1d, roughness: 0.9 }),
      ),
      rider(1.55, 0.1, 1),
    );
  }
  heli(color) {
    const P = new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0.3,
        roughness: 0.3,
        clearcoat: 1,
      }),
      G = new THREE.MeshPhysicalMaterial({ color: 0x0b1418, roughness: 0.04, clearcoat: 1 }),
      B = this.body;
    const a = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), P);
    a.scale.set(1.0, 1.05, 2.1);
    a.position.set(0, 1.65, 0.3);
    const g = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 28, Math.PI * 1.0, Math.PI, 0.35, 1.35),
      G,
    );
    g.rotation.y = Math.PI;
    g.scale.set(1.02, 1.07, 2.13);
    g.position.copy(a.position);
    const tail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.5, 4.6, 20).rotateX(-Math.PI / 2),
      P,
    );
    tail.position.set(0, 2.0, -3.4);
    B.add(
      a,
      g,
      tail,
      box(0.08, 1.2, 0.7, 0, 2.5, -5.6, P),
      box(1.7, 0.06, 0.4, 0, 2.05, -4.9, P),
      box(0.7, 0.5, 1.5, 0, 2.75, -0.1, P),
    );
    for (const s of [1, -1]) {
      B.add(caps(0.05, 3, darkM, s * 1.0, 0.1, 0.1, Math.PI / 2));
      for (const z of [1, -0.9]) B.add(caps(0.035, 0.9, darkM, s * 0.8, 0.5, z, 0, s * 0.5));
    }
    this.rotor = new THREE.Group();
    this.rotor.position.set(0, 3.2, -0.05);
    for (let i = 0; i < 4; i++) {
      const b = box(0.24, 0.035, 5, 0, 0, 2.6, darkM),
        h = new THREE.Group();
      h.add(b);
      h.rotation.y = (i * Math.PI) / 2;
      this.rotor.add(h);
    }
    this.rotor.add(box(0.12, 0.5, 0.12, 0, -0.2, 0, darkM));
    this.blur = new THREE.Mesh(
      new THREE.CircleGeometry(5.1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x222222,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.rotor.add(this.blur);
    this.tr = new THREE.Group();
    this.tr.position.set(0.16, 2.5, -5.6);
    this.tr.add(box(0.03, 1.5, 0.1, 0, 0, 0, darkM), box(0.03, 0.1, 1.5, 0, 0, 0, darkM));
    B.add(this.rotor, this.tr);
    this.nav = box(
      0.1,
      0.1,
      0.1,
      0,
      3.15,
      -5.6,
      new THREE.MeshStandardMaterial({ color: 0x400, emissive: 0xff1500, emissiveIntensity: 3 }),
    );
    B.add(this.nav);
  }
  animate(dt, st) {
    this.t += dt;
    const v = st.vf;
    for (const w of this.wheels) {
      w.r.rotation.x += (v * dt) / this.s.wr;
      if (w.front) w.h.rotation.y = -st.steer;
    }
    if (this.u) {
      this.u.uBrake.value = st.brake ? 1 : 0;
      this.u.uRev.value = st.rev ? 1 : 0;
      this.u.uHead.value = st.lights ? 1 : 0.06;
    }
    if (this.lamps) {
      this.lamps[0].emissiveIntensity = st.brake ? 7 : st.lights ? 1.6 : 0.25;
      this.lamps[1].emissiveIntensity = st.lights ? 7 : 0.9;
    }
    if (this.siren) {
      const on = st.siren ? 1 : 0;
      this.siren[0].material.emissiveIntensity = on * (Math.sin(this.t * 18) > 0 ? 9 : 0);
      this.siren[1].material.emissiveIntensity = on * (Math.sin(this.t * 18) > 0 ? 0 : 9);
    }
    if (this.tail) this.tail.material.emissiveIntensity = st.brake ? 6 : 1;
    if (this.legs) {
      const sp = Math.abs(v),
        a = Math.min(0.85, sp * 0.11),
        f = sp < 0.2 ? 0 : 1.1 + sp * 0.11;
      this.gait = (this.gait || 0) + f * dt * (v < 0 ? -1 : 1);
      for (const l of this.legs) {
        const p = (this.gait + l.ph) * 6.28318;
        l.u.rotation.x = -Math.sin(p) * a;
        l.l.rotation.x = Math.max(0, Math.cos(p)) * a * 1.5;
      }
      this.body.position.y = Math.abs(Math.sin(this.gait * 6.28318)) * 0.08 * Math.min(1, sp / 5);
      this.neck.rotation.x =
        Math.sin(this.gait * 6.28318) * 0.12 * Math.min(1, sp / 6) + Math.min(0.3, sp * 0.02);
      this.tailM.rotation.x = 0.25 + Math.min(0.8, sp * 0.06);
    }
    if (this.rotor) {
      const r = st.rotor ?? 1;
      this.rotor.rotation.y += dt * 32 * r;
      this.tr.rotation.x += dt * 50 * r;
      this.blur.material.opacity = 0.16 * r;
      this.nav.material.emissiveIntensity = this.t % 1.2 < 0.15 ? 12 : 0.3;
    }
  }
}
