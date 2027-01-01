import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { X0, Z0, CH, NC, CELL } from "./geo.js";
import { U, groundMat, midMat, roadMat, concMat, facadeMat, patch } from "./materials.js";
import { makeFlora } from "./flora.js";
import { carLoGeo, wheelsGeo, carMat } from "./vehicles.js";

const NAMES = {
  3: ["position", "normal"],
  r: ["position", "aR", "aJ"],
  f: ["position", "normal", "aF", "aS"],
};
function geo(d, names) {
  const g = new THREE.BufferGeometry();
  d.a.forEach((a, i) => g.setAttribute(names[i], new THREE.BufferAttribute(a, d.s[i])));
  g.setIndex(new THREE.BufferAttribute(d.n < 65536 ? new Uint16Array(d.ix) : d.ix, 1));
  return g;
}
const up = (g) => {
  const n = g.attributes.position.count,
    a = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) a[4 * i + 1] = 127;
  g.setAttribute("normal", new THREE.BufferAttribute(a, 4, true));
  return g;
};
const col = (g, r, gg, b, e = 0) => {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count,
    c = new Float32Array(n * 3),
    l = new Float32Array(n).fill(e);
  for (let i = 0; i < n; i++) c.set([r, gg, b], 3 * i);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  g.setAttribute("aL", new THREE.BufferAttribute(l, 1));
  g.deleteAttribute("uv");
  return g;
};
const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z),
  Cy = (a, b, h, x, y, z, n = 8) => new THREE.CylinderGeometry(a, b, h, n).translate(x, y, z);

export class World {
  constructor({ renderer, scene, terrain, mask, q, data, src }) {
    Object.assign(this, { scene, T: terrain, mask, q });
    this.chunks = new Map();
    this.pending = new Set();
    this.queue = [];
    this.cells = new Map();
    this.center = null;
    this.R = q.near;
    this.F = q.far;
    this.ready = false;
    this.mats = { road: [0, 1, 2].map(roadMat), conc: concMat(), fac: facadeMat() };
    this.flora = makeFlora(renderer);
    const prop = patch(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }),
      {
        vs: "attribute float aL; varying float vL; varying float vAx;",
        vsMain: "vL = aL; { vec3 d_ = instanceMatrix[2].xyz; vAx = step(abs(d_.x), abs(d_.z)); }",
        fs: "varying float vL; varying float vAx;",
        emis: `{ float p = mod(uTime, 36.); float ph = vAx > .5 ? p : mod(p + 18., 36.); float g = step(ph, 14.), y = step(14., ph) * step(ph, 17.), r = step(17., ph); 
        if (vL > .5 && vL < 1.5) totalEmissiveRadiance += vec3(1., .78, .5) * uNight * 9.; else if (vL > 1.5 && vL < 2.5) totalEmissiveRadiance += vec3(4.5, .12, .05) * r; else if (vL > 2.5 && vL < 3.5) totalEmissiveRadiance += vec3(4., 2., .1) * y; else if (vL > 3.5 && vL < 4.5) totalEmissiveRadiance += vec3(.1, 3.6, 1.3) * g; else if (vL > 4.5) totalEmissiveRadiance += vec3(.75, .88, 1.) * uNight * 1.3; }`,
      },
      "prop",
    );
    const lamp = mergeGeometries([
      col(Cy(0.06, 0.1, 8.4, 0, 4.2, 0), 0.22, 0.24, 0.26),
      col(
        new THREE.CylinderGeometry(0.04, 0.05, 2.3, 6)
          .rotateZ(Math.PI / 2 - 0.12)
          .translate(1.1, 8.5, 0),
        0.22,
        0.24,
        0.26,
      ),
      col(B(0.7, 0.1, 0.26, 2.3, 8.62, 0), 0.3, 0.3, 0.3),
      col(B(0.6, 0.03, 0.2, 2.3, 8.56, 0), 0.9, 0.9, 0.85, 1),
    ]);
    const head = (x, y, z) => [
      col(B(0.34, 1.02, 0.22, x, y, z), 0.03, 0.03, 0.035),
      ...[2, 3, 4].map((e, i) =>
        col(
          new THREE.CylinderGeometry(0.115, 0.115, 0.05, 14)
            .rotateX(Math.PI / 2)
            .translate(x, y + 0.31 - i * 0.31, z - 0.12),
          [0.2, 0.16, 0.02][i],
          [0.02, 0.12, 0.14][i],
          0.03,
          e,
        ),
      ),
    ];
    const signal = mergeGeometries([
      col(Cy(0.07, 0.09, 5.8, 0, 2.9, 0), 0.25, 0.26, 0.28),
      col(B(3.6, 0.09, 0.09, -1.8, 5.7, 0), 0.25, 0.26, 0.28),
      ...head(-3.4, 5.5, 0),
      ...head(0, 3, -0.15),
    ]);
    const stop = mergeGeometries([
      col(B(1.5, 0.1, 4.4, 0, 2.5, 0), 0.16, 0.18, 0.2),
      col(B(0.05, 2, 4.2, 0.65, 1.35, 0), 0.25, 0.34, 0.38, 0),
      ...[2, -2].map((z) => col(B(0.08, 2.5, 0.08, 0.6, 1.25, z), 0.12, 0.13, 0.14)),
      ...[2, -2].map((z) => col(B(0.08, 2.5, 0.08, -0.5, 1.25, z), 0.12, 0.13, 0.14)),
      col(B(0.45, 0.07, 2.8, 0.35, 0.5, 0), 0.4, 0.24, 0.12),
      col(B(1.1, 1.8, 0.1, 0, 1.3, 2.15), 0.75, 0.8, 0.85, 5),
    ]);
    this.propG = { 4: lamp, 5: signal, 6: stop };
    this.propM = prop;
    const pool = document.createElement("canvas");
    pool.width = pool.height = 64;
    const pg = pool.getContext("2d"),
      gr = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.4, "rgba(255,255,255,.45)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    pg.fillStyle = gr;
    pg.fillRect(0, 0, 64, 64);
    this.poolG = new THREE.PlaneGeometry(21, 21).rotateX(-Math.PI / 2).translate(2.6, 0.22, 0);
    this.poolM = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(pool),
      color: 0xffb060,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -40,
    });
    this.carG = [carLoGeo("sedan"), wheelsGeo("sedan"), carLoGeo("hatch"), wheelsGeo("hatch")];
    this.carM = [carMat("sedan", { physical: false }), carMat("hatch", { physical: false })];
    this.whM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    this.ix = null;
    this.buildBackdrop();
    this.w = [0, 1].slice(0, q.workers).map(() => {
      const w = new Worker(src);
      w.onmessage = (e) => (e.data.ready ? this.onReady(e.data) : this.onChunk(w, e.data));
      w.onerror = (e) => console.error("worker", e.message);
      w.postMessage({ data });
      w.busy = true;
      return w;
    });
  }
  onReady(d) {
    this.sig ??= d.sig;
    this.w.forEach((w) => (w.busy = w.up === undefined ? w.busy : w.busy));
    this.nUp = (this.nUp || 0) + 1;
    if (this.nUp === this.w.length) {
      this.w.forEach((w) => (w.busy = false));
      this.up = true;
      this.onUp?.(d.sig);
    }
  }
  buildBackdrop() {
    const mk = (n, x0, z0, step, hy, mat, dy) => {
      const m = n + 1,
        p = new Float32Array(m * m * 3),
        ix = new Uint32Array(n * n * 6);
      for (let j = 0, k = 0; j < m; j++)
        for (let i = 0; i < m; i++, k += 3) {
          p[k] = x0 + i * step;
          p[k + 1] = hy(i, j) + dy;
          p[k + 2] = z0 + j * step;
        }
      for (let j = 0, k = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = j * m + i,
            b = a + 1,
            c = a + m,
            d = c + 1;
          ix[k++] = a;
          ix[k++] = c;
          ix[k++] = b;
          ix[k++] = b;
          ix[k++] = c;
          ix[k++] = d;
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      g.computeVertexNormals();
      const o = new THREE.Mesh(g, mat);
      o.frustumCulled = false;
      this.scene.add(o);
      return o;
    };
    const k = this.q.mid,
      n = 1024 / k;
    this.midMesh = mk(n, X0, Z0, CELL * k, (i, j) => this.T.at(i * k, j * k), midMat(false), 0);
    const f = this.q.farDem,
      F = this.q.farBuf;
    mk(512 / f, -48000, -48000, 187.5 * f, (i, j) => F[j * f * 513 + i * f] / 10, midMat(true), 0);
  }
  // load everything around (x,z); the visible near window only moves once its chunks exist
  update(x, z) {
    if (!this.up) return;
    const ci = Math.min(NC - 1, Math.max(0, Math.floor((x - X0) / CH))),
      cj = Math.min(NC - 1, Math.max(0, Math.floor((z - Z0) / CH)));
    const k = cj * NC + ci;
    if (k !== this.want) {
      this.want = k;
      this.ci = ci;
      this.cj = cj;
      this.plan();
    }
    for (const w of this.w)
      if (!w.busy && this.queue.length) {
        const j = this.queue.shift();
        w.busy = true;
        w.job = j;
        w.postMessage(j);
      }
  }
  plan() {
    const { ci, cj, R, F } = this,
      need = [];
    for (let j = cj - F; j <= cj + F; j++)
      for (let i = ci - F; i <= ci + F; i++) {
        if (i < 0 || j < 0 || i >= NC || j >= NC) continue;
        const d = Math.max(Math.abs(i - ci), Math.abs(j - cj)),
          e = Math.hypot(i - ci, j - cj);
        if (d > R && e > F + 0.3) continue;
        const lod = d <= R ? 0 : 1,
          c = j * NC + i,
          h = this.chunks.get(c);
        if (!h || h.lod > lod) need.push({ c, lod, e });
      }
    need.sort((a, b) => a.lod - b.lod || a.e - b.e);
    this.queue = need.filter(
      (n) => !this.w.some((w) => w.busy && w.job && w.job.c === n.c && w.job.lod === n.lod),
    );
    this.settle();
  }
  onChunk(w, d) {
    w.busy = false;
    w.job = null;
    this.add(d);
    this.settle();
  }
  add(d) {
    const old = this.chunks.get(d.c),
      g = new THREE.Group();
    g.position.set(d.ox, 0, d.oz);
    const H = { ...d, g, lod: d.lod, far: null, old: old || null };
    const sph = new THREE.Sphere(
      new THREE.Vector3(CH / 2, (d.lo + d.hi) / 2, CH / 2),
      Math.hypot(CH * 0.74, (d.hi - d.lo) / 2 + 60),
    );
    const put = (ge, m, cast, recv = true) => {
      ge.boundingSphere = sph;
      const o = new THREE.Mesh(ge, m);
      o.castShadow = cast && !d.lod;
      o.receiveShadow = recv && !d.lod;
      g.add(o);
      return o;
    };
    if (d.road.major.n)
      put(up(geo(d.road.major, NAMES.r)), this.mats.road[2], false).renderOrder = 3;
    if (d.road.minor.n)
      put(up(geo(d.road.minor, NAMES.r)), this.mats.road[1], false).renderOrder = 2;
    if (d.road.under.n)
      put(up(geo(d.road.under, NAMES.r)), this.mats.road[0], false).renderOrder = 1;
    if (d.road.conc.n) put(geo(d.road.conc, NAMES[3]), this.mats.conc, true);
    if (d.bld.geo.n) put(geo(d.bld.geo, NAMES.f), this.mats.fac, true);
    if (!d.lod) {
      const m = groundMat(this.mask.tex(d.c));
      H.gm = m;
      const gt = put(geo(d.ter, NAMES[3]), m, false);
      m.onBeforeCompile = ((o) => (s) => {
        o(s);
        s.uniforms.uOrg.value.set(d.ox, d.oz);
        s.uniforms.tMask.value = this.mask.tex(d.c);
      })(m.onBeforeCompile);
      gt.renderOrder = 0;
      const inst = (ge, ma, a, cast, colr) => {
        const n = a.length / 16;
        if (!n) return null;
        const o = new THREE.InstancedMesh(ge, ma, 1);
        o.instanceMatrix = new THREE.InstancedBufferAttribute(a, 16);
        o.count = n;
        o.boundingSphere = sph;
        o.castShadow = cast;
        o.receiveShadow = true;
        if (colr) o.instanceColor = colr(n);
        g.add(o);
        return o;
      };
      H.hi = [];
      H.im = [];
      for (let t = 0; t < 4; t++) {
        const a = d.pr.m[t],
          f = this.flora[t];
        if (!a.length) continue;
        H.hi.push(inst(f.leaves, f.leafM, a, true));
        if (f.trunk) H.hi.push(inst(f.trunk, f.trunkM, a, true));
        H.im.push(inst(f.imp, f.impM, a, true));
      }
      for (const t of [4, 5, 6]) {
        const o = inst(this.propG[t], this.propM, d.pr.m[t], true);
        if (o) (H.small ??= []).push(o);
      }
      const pl = inst(this.poolG, this.poolM, d.pr.m[4], false);
      if (pl) {
        pl.renderOrder = 5;
        H.pools = pl;
      }
      const pc = d.pr.m[7];
      if (pc.length) {
        const n = pc.length / 16,
          h = Math.floor(n / 2),
          pal = [
            0xe8e8e6, 0x1a1b1e, 0x8f9499, 0xbfc3c6, 0x6e1216, 0x1d2f52, 0xf2f2f0, 0x3b4046,
            0x51483c,
          ];
        const cf = (n) => {
          const a = new Float32Array(n * 3),
            c = new THREE.Color();
          for (let i = 0; i < n; i++) {
            c.set(pal[(i * 7 + d.c) % pal.length]);
            c.toArray(a, 3 * i);
          }
          return new THREE.InstancedBufferAttribute(a, 3);
        };
        [
          [0, pc.subarray(0, h * 16)],
          [1, pc.subarray(h * 16)],
        ].forEach(([k, a]) => {
          const b = a.slice();
          [
            inst(this.carG[k * 2], this.carM[k], b, true, cf),
            inst(this.carG[k * 2 + 1], this.whM, b, false),
          ].forEach((o) => o && (H.small ??= []).push(o));
        });
      }
      this.index(H, true);
    }
    g.visible = false;
    g.updateMatrixWorld(true);
    g.matrixAutoUpdate = false;
    g.children.forEach((c) => (c.matrixAutoUpdate = false));
    this.scene.add(g);
    this.chunks.set(d.c, H);
    if (old) {
      H.old = old;
    }
    delete H.road;
    delete H.ter;
    H.bld = { polys: d.bld.polys, tops: d.bld.tops };
    H.pr = d.lod ? null : { circ: d.pr.circ };
  }
  drop(h) {
    if (!h) return;
    this.scene.remove(h.g);
    if (!h.lod) this.index(h, false);
    h.g.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.isMesh) o.geometry.dispose();
    });
    h.gm?.dispose();
    if (!h.lod) this.mask.free(h.c);
    if (h.old) this.drop(h.old);
  }
  settle() {
    const { ci, cj, R, F } = this;
    let ok = true;
    for (let j = cj - R; j <= cj + R && ok; j++)
      for (let i = ci - R; i <= ci + R; i++) {
        if (i < 0 || j < 0 || i >= NC || j >= NC) continue;
        const h = this.chunks.get(j * NC + i);
        if (!h || h.lod) {
          ok = false;
          break;
        }
      }
    if (ok && this.vis !== this.want) {
      this.vis = this.want;
      this.center = [ci, cj];
      U.uRect.value.set(
        X0 + Math.max(0, ci - R) * CH,
        Z0 + Math.max(0, cj - R) * CH,
        X0 + Math.min(NC, ci + R + 1) * CH,
        Z0 + Math.min(NC, cj + R + 1) * CH,
      );
      this.ready = true;
    }
    if (!this.center) return;
    const [a, b] = this.center;
    for (const [c, h] of this.chunks) {
      const i = c % NC,
        j = Math.floor(c / NC),
        d = Math.max(Math.abs(i - a), Math.abs(j - b)),
        dn = Math.max(Math.abs(i - ci), Math.abs(j - cj)),
        e = Math.hypot(i - ci, j - cj),
        inside = d <= R;
      if (dn > R && e > F + 1.5 && !inside) {
        this.drop(h);
        this.chunks.delete(c);
        continue;
      }
      if (!h.lod) {
        h.g.visible = inside;
        if (h.old) h.old.g.visible = !inside;
        if (inside && h.old) {
          this.drop(h.old);
          h.old = null;
        }
        if (!inside && dn > R && !h.old) {
          h.stale = true;
          if (!this.queue.some((q) => q.c === c) && !this.w.some((w) => w.job?.c === c)) {
            this.queue.push({ c, lod: 1, e });
          }
        }
      } else {
        h.g.visible = !inside;
        if (h.old && !h.old.lod) {
          const o = h.old;
          if (!inside) {
            h.old = null;
            this.drop(o);
          } else {
            o.g.visible = true;
            h.g.visible = false;
          }
        }
      }
    }
  }
  lodTick(cam, night) {
    // detailed trees close by, impostors beyond
    this.poolM.opacity = 0.42 * night;
    const D = this.q.treeHi;
    for (const h of this.chunks.values())
      if (!h.lod && h.g.visible) {
        const dx = Math.max(Math.abs(cam.x - h.ox - 256) - 256, 0),
          dz = Math.max(Math.abs(cam.z - h.oz - 256) - 256, 0),
          d = Math.hypot(dx, dz),
          hi = d < D;
        if (h.isHi !== hi) {
          h.isHi = hi;
          h.hi.forEach((o) => (o.visible = hi));
          h.im.forEach((o) => (o.visible = !hi));
        }
        h.small?.forEach((o) => (o.visible = d < this.q.small));
        if (h.pools) h.pools.visible = night > 0.05 && d < 900;
      }
  }
  // collision index: 32 m cells
  index(h, on) {
    const ad = (k, o) => {
      let s = this.cells.get(k);
      if (on) {
        if (!s) this.cells.set(k, (s = []));
        s.push(o);
      } else if (s) {
        const r = s.filter((q) => q.h !== h.c || q.id !== o.id);
        if (r.length) this.cells.set(k, r);
        else this.cells.delete(k);
      }
    };
    const id = on ? (h.id = this.idn = (this.idn || 0) + 1) : h.id;
    h.bld.polys.forEach((p, i) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (let k = 0; k < p.length; k += 2) {
        a = Math.min(a, p[k]);
        c = Math.max(c, p[k]);
        b = Math.min(b, p[k + 1]);
        d = Math.max(d, p[k + 1]);
      }
      const o = { h: h.c, id, p, ox: h.ox, oz: h.oz, top: h.bld.tops[i] };
      for (let u = Math.floor((a + h.ox) / 32); u <= Math.floor((c + h.ox) / 32); u++)
        for (let v = Math.floor((b + h.oz) / 32); v <= Math.floor((d + h.oz) / 32); v++)
          ad(u * 4096 + v, o);
    });
    const c = h.pr.circ;
    for (let i = 0; i < c.length; i += 5)
      ad(Math.floor(c[i] / 32) * 4096 + Math.floor(c[i + 1] / 32), {
        h: h.c,
        id,
        c: 1,
        x: c[i],
        z: c[i + 1],
        r: c[i + 2],
        t: c[i + 3],
        y: c[i + 4],
      });
  }
  *around(x, z, r) {
    for (let u = Math.floor((x - r) / 32); u <= Math.floor((x + r) / 32); u++)
      for (let v = Math.floor((z - r) / 32); v <= Math.floor((z + r) / 32); v++) {
        const s = this.cells.get(u * 4096 + v);
        if (s) yield* s;
      }
  }
  // pushes a circle out of walls; returns contact normal or null
  collide(x, z, r, y) {
    let hx = 0,
      hz = 0,
      hit = null,
      px = x,
      pz = z;
    for (const o of this.around(x, z, r + 1)) {
      if (o.c) {
        const dx = px - o.x,
          dz = pz - o.z,
          d = Math.hypot(dx, dz),
          m = r + o.r;
        if (d < m && d > 1e-4 && y < o.y + 7) {
          px += (dx / d) * (m - d);
          pz += (dz / d) * (m - d);
          hx += dx / d;
          hz += dz / d;
          hit = o;
        }
        continue;
      }
      if (y > o.top - 0.4) continue;
      const p = o.p,
        X = px - o.ox,
        Zz = pz - o.oz;
      let best = 1e9,
        bx = 0,
        bz = 0,
        ins = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const ax = p[j],
          az = p[j + 1],
          ex = p[i] - ax,
          ez = p[i + 1] - az,
          t = Math.min(1, Math.max(0, ((X - ax) * ex + (Zz - az) * ez) / (ex * ex + ez * ez || 1))),
          qx = ax + ex * t,
          qz = az + ez * t,
          d = Math.hypot(X - qx, Zz - qz);
        if (d < best) {
          best = d;
          bx = qx;
          bz = qz;
        }
        if (az > Zz !== p[i + 1] > Zz && X < (ex * (Zz - az)) / (ez || 1e-9) + ax) ins = !ins;
      }
      if (best < r || ins) {
        let nx = X - bx,
          nz = Zz - bz;
        const l = Math.hypot(nx, nz) || 1e-6;
        nx /= l;
        nz /= l;
        if (ins) {
          nx = -nx;
          nz = -nz;
        }
        const push = ins ? best + r : r - best;
        if (push > 14) continue;
        px += nx * push;
        pz += nz * push;
        hx += nx;
        hz += nz;
        hit = o;
      }
    }
    if (!hit) return null;
    const l = Math.hypot(hx, hz) || 1;
    return { x: px, z: pz, nx: hx / l, nz: hz / l, o: hit };
  }
  roof(x, z, y) {
    let t = -1e9;
    for (const o of this.around(x, z, 1)) {
      if (o.c || o.top > y + 1.5) continue;
      const p = o.p,
        X = x - o.ox,
        Zz = z - o.oz;
      let ins = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
        if (
          p[j + 1] > Zz !== p[i + 1] > Zz &&
          X < ((p[i] - p[j]) * (Zz - p[j + 1])) / (p[i + 1] - p[j + 1]) + p[j]
        )
          ins = !ins;
      if (ins) t = Math.max(t, o.top);
    }
    return t;
  }
}

export class MaskTiles {
  constructor(buf) {
    this.o = new Uint32Array(buf, 0, NC * NC + 1);
    this.b = buf;
    this.m = new Map();
  }
  tex(c) {
    let t = this.m.get(c);
    if (t) return t;
    t = new THREE.Texture();
    t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.flipY = false;
    this.m.set(c, t);
    const s = (NC * NC + 1) * 4;
    createImageBitmap(
      new Blob([this.b.slice(s + this.o[c], s + this.o[c + 1])], { type: "image/webp" }),
      { imageOrientation: "flipY" },
    ).then((i) => {
      t.image = i;
      t.needsUpdate = true;
    });
    return t;
  }
  free(c) {
    this.m.get(c)?.dispose();
    this.m.delete(c);
  }
}
