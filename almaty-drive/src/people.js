// Pedestrians on the pavements around the player: one instanced mesh, the walk cycle runs in the vertex shader.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WALK } from "./geo.js";

// limb: 0 body, 1/2 legs, 3/4 arms. part: 0 skin, 1 top, 2 trousers, 3 hair, 4 shoes
function person() {
  const out = [];
  const add = (g, limb, part, pivot) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute("uv");
    const n = g.attributes.position.count,
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([limb, part, pivot], 3 * i);
    g.setAttribute("aP", new THREE.BufferAttribute(a, 3));
    out.push(g);
  };
  const cap = (r, l, x, y, z, sx = 1, sz = 1) =>
    new THREE.CapsuleGeometry(r, l, 2, 8).scale(sx, 1, sz).translate(x, y, z);
  add(new THREE.SphereGeometry(0.1, 10, 8).scale(0.88, 1.15, 1).translate(0, 1.62, 0.01), 0, 0, 0);
  add(
    new THREE.SphereGeometry(0.108, 10, 8).scale(0.92, 1.05, 1.02).translate(0, 1.655, -0.018),
    0,
    3,
    0,
  );
  add(cap(0.045, 0.06, 0, 1.49, 0), 0, 0, 0);
  add(cap(0.15, 0.3, 0, 1.23, 0, 1.18, 0.74), 0, 1, 0);
  add(cap(0.14, 0.08, 0, 0.98, 0, 1.12, 0.82), 0, 1, 0);
  for (const s of [1, -1]) {
    const leg = s > 0 ? 1 : 2,
      arm = s > 0 ? 3 : 4;
    add(cap(0.078, 0.3, s * 0.09, 0.72, 0), leg, 2, 0.92);
    add(cap(0.06, 0.32, s * 0.09, 0.28, 0), leg, 2, 0.92);
    add(new THREE.BoxGeometry(0.09, 0.08, 0.25).translate(s * 0.09, 0.04, 0.045), leg, 4, 0.92);
    add(cap(0.048, 0.22, s * 0.225, 1.27, 0), arm, 1, 1.42);
    add(cap(0.04, 0.2, s * 0.235, 1.01, 0.02), arm, 1, 1.42);
    add(new THREE.SphereGeometry(0.045, 8, 6).translate(s * 0.235, 0.86, 0.035), arm, 0, 1.42);
  }
  return mergeGeometries(out);
}
const TOP = [
    0x1f2937, 0x8b1e22, 0xd8d2c4, 0x2f5d50, 0x24408e, 0x6b7280, 0x111216, 0xc99a3b, 0x7b4b94,
    0xe7e5e0,
  ],
  LOW = [0x1c2333, 0x2b2b2e, 0x3d4a63, 0x5a4a3a, 0x14161a];

export class People {
  constructor(scene, net, n) {
    this.net = net;
    this.R = net.R;
    this.n = n;
    this.p = [];
    this.t = 0;
    const g = person(),
      st = (this.st = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)), // phase, stride, seed, -
      lo = (this.lo = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aS", st);
    g.setAttribute("aLow", lo);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const walk = `
      float an_ = 0., bd_ = 0.; if (aP.x > .5) { float sg_ = (aP.x < 1.5 || aP.x > 3.5) ? 1. : -1.; an_ = sin(aS.x) * sg_ * aS.y * (aP.x > 2.5 ? .75 : 1.);
        if (aP.x < 2.5) bd_ = max(0., cos(aS.x) * sg_) * aS.y * 1.3; else bd_ = -.25 - .3 * aS.y; }
      float kn_ = aP.x < 2.5 ? .5 : 1.13;`;
    const rot = `mat2 ra_ = mat2(cos(an_), sin(an_), -sin(an_), cos(an_)), rb_ = mat2(cos(bd_), sin(bd_), -sin(bd_), cos(bd_));`;
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec3 aP; attribute vec4 aS; attribute vec3 aLow; varying vec3 vC;",
        )
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>\n${walk}${rot} if (aP.x > .5) { if (position.y < kn_) objectNormal.yz = rb_ * objectNormal.yz; objectNormal.yz = ra_ * objectNormal.yz; }`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
      if (aP.x > .5) { if (position.y < kn_) { transformed.yz = rb_ * (transformed.yz - vec2(kn_, 0.)) + vec2(kn_, 0.); } transformed.yz = ra_ * (transformed.yz - vec2(aP.z, 0.)) + vec2(aP.z, 0.); }
      transformed.y += abs(cos(aS.x)) * .03 * aS.y;
      vec3 sk_ = mix(vec3(.55, .33, .2), vec3(.72, .48, .33), fract(aS.z * 7.3)), hr_ = mix(vec3(.012, .01, .009), vec3(.1, .05, .025), step(.75, fract(aS.z * 3.7)));
      vC = aP.y < .5 ? sk_ : aP.y < 1.5 ? vec3(1.) : aP.y < 2.5 ? aLow : aP.y < 3.5 ? hr_ : vec3(.03);`,
        )
        .replace(
          "#include <color_vertex>",
          "#include <color_vertex>\nif (aP.y < .5 || aP.y > 1.5) vColor.rgb = vec3(1.);",
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vC;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vC;");
    };
    const im = (this.im = new THREE.InstancedMesh(g, m, n));
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    im.castShadow = true;
    im.frustumCulled = false;
    im.count = 0;
    scene.add(im);
  }
  walkable = (e) => !!WALK(this.R.cls[e], this.R.fl[e]);
  spawn(pl, far) {
    const a = Math.random() * 6.283,
      r = far ? 70 + Math.random() * 45 : 8 + Math.random() * 105,
      x = pl.x + Math.cos(a) * r,
      z = pl.z + Math.sin(a) * r,
      n = this.net.nearest(x, z, 45, this.walkable);
    if (!n) return null;
    const c = new THREE.Color().set(TOP[Math.floor(Math.random() * TOP.length)]),
      l = new THREE.Color().set(LOW[Math.floor(Math.random() * LOW.length)]);
    const o = {
      e: n.e,
      k: n.k,
      f: n.f,
      dir: Math.random() < 0.5 ? 1 : -1,
      side: Math.random() < 0.5 ? 1 : -1,
      v: 1.1 + Math.random() * 0.5,
      lane: Math.random(),
      dodge: 0,
      ph: Math.random() * 6,
      sc: 0.92 + Math.random() * 0.14,
      seed: Math.random(),
      c,
      l,
      x,
      z,
      h: 0,
      wait: 0,
    };
    this.place(o);
    return Math.hypot(o.x - pl.x, o.z - pl.z) < (far ? 55 : 5) ? null : o;
  }
  place(o) {
    const p = this.R.pt,
      k = o.k,
      ax = p[2 * k] / 10,
      az = p[2 * k + 1] / 10,
      bx = p[2 * k + 2] / 10,
      bz = p[2 * k + 3] / 10,
      l = Math.hypot(bx - ax, bz - az) || 1,
      dx = (bx - ax) / l,
      dz = (bz - az) / l,
      w = WALK(this.R.cls[o.e], this.R.fl[o.e]),
      a = (w.lawn || w.kerb + 0.2) + 0.45,
      d = this.R.w(o.e) / 2 + a + (w.out - a - 0.35) * o.lane + o.dodge;
    o.len = l;
    o.tx = ax + (bx - ax) * o.f - dz * d * o.side;
    o.tz = az + (bz - az) * o.f + dx * d * o.side;
    if (!o.init) {
      o.x = o.tx;
      o.z = o.tz;
      o.init = true;
    }
    o.th = Math.atan2(dx * o.dir, dz * o.dir);
  }
  next(o) {
    // straight on along the same side if the street continues, otherwise turn round
    const R = this.R,
      nd = R.ab[2 * o.e + (o.dir > 0 ? 1 : 0)],
      hx = Math.sin(o.th),
      hz = Math.cos(o.th);
    for (let i = R.as[nd]; i < R.as[nd + 1]; i++) {
      const e = R.adj[i];
      if (e === o.e || !this.walkable(e)) continue;
      const fwd = R.ab[2 * e] === nd,
        a = fwd ? R.st[e] : R.st[e + 1] - 1,
        b = fwd ? a + 1 : a - 1,
        x = R.pt[2 * b] - R.pt[2 * a],
        z = R.pt[2 * b + 1] - R.pt[2 * a + 1];
      if ((x * hx + z * hz) / (Math.hypot(x, z) || 1) < 0.85) continue;
      const nd2 = fwd ? 1 : -1;
      if (nd2 !== o.dir) o.side = -o.side;
      o.dir = nd2;
      o.e = e;
      o.k = fwd ? R.st[e] : R.st[e + 1] - 2;
      o.f = fwd ? 0 : 1;
      return;
    }
    o.dir = -o.dir;
  }
  update(dt, pl, night) {
    this.t += dt;
    const want = Math.round(this.n * (1 - night * 0.6));
    for (let i = this.p.length - 1; i >= 0; i--)
      if (Math.hypot(this.p[i].x - pl.x, this.p[i].z - pl.z) > 135) this.p.splice(i, 1);
    for (let t = 0; t < 4 && this.p.length < want; t++) {
      const o = this.spawn(pl, this.warm);
      if (o) this.p.push(o);
    }
    if (this.t > 1.5) this.warm = true;
    const M = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0),
      P = new THREE.Vector3(),
      S = new THREE.Vector3(),
      R = this.R,
      speed = Math.hypot(pl.vx, pl.vz);
    this.g ??= {};
    let n = 0;
    for (const o of this.p) {
      const near = Math.hypot(o.x - pl.x, o.z - pl.z),
        scare = pl.alt > 3 ? 0 : near < 4 + speed * 0.35 && speed > 2;
      o.dodge += ((scare ? 3.2 : 0) - o.dodge) * Math.min(1, dt * (scare ? 6 : 0.8));
      const v = scare ? 3.4 : o.v;
      o.f += (o.dir * v * dt) / (o.len || 1);
      if (o.f > 1) {
        if (o.k < R.st[o.e + 1] - 2) {
          o.k++;
          o.f = 0;
        } else {
          o.f = 1;
          this.next(o);
        }
      } else if (o.f < 0) {
        if (o.k > R.st[o.e]) {
          o.k--;
          o.f = 1;
        } else {
          o.f = 0;
          this.next(o);
        }
      }
      this.place(o);
      const mx = o.tx - o.x,
        mz = o.tz - o.z,
        ml = Math.hypot(mx, mz),
        st = Math.min(ml, v * 1.5 * dt + (scare ? 4 * dt : 0));
      if (ml > 25) {
        o.x = o.tx;
        o.z = o.tz;
      } else if (ml > 1e-4) {
        o.x += (mx / ml) * st;
        o.z += (mz / ml) * st;
      }
      const want = ml > 0.02 ? Math.atan2(mx, mz) : o.th,
        dh = Math.atan2(Math.sin(want - o.h), Math.cos(want - o.h));
      o.h += dh * Math.min(1, dt * 6);
      o.ph += (dt * v * 4.4) / o.sc;
      const g = this.net.ground(o.x, o.z, this.net.T.y(o.x, o.z), this.g);
      M.compose(P.set(o.x, g.y, o.z), q.setFromAxisAngle(up, o.h), S.setScalar(o.sc));
      this.im.setMatrixAt(n, M);
      this.im.setColorAt(n, o.c);
      this.st.setXYZW(n, o.ph, scare ? 0.85 : 0.48, o.seed, 0);
      this.lo.setXYZ(n, o.l.r, o.l.g, o.l.b);
      n++;
    }
    this.im.count = n;
    for (const a of [this.im.instanceMatrix, this.im.instanceColor, this.st, this.lo])
      a.needsUpdate = true;
  }
}
