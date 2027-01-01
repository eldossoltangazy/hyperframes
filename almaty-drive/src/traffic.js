import * as THREE from "three";
import { Vehicle, SPECS, carLoGeo, carGeo, wheelsGeo, carMat, trimMaterial } from "./vehicles.js";
const V = [13, 13, 13.5, 12.5, 11, 8, 7.5, 5];
export const signalPhase = (t, ns) => {
  const p = (ns ? t : t + 18) % 36;
  return p < 14 ? 0 : p < 17 ? 1 : 2;
};
export class Traffic {
  constructor(scene, net, sig, q) {
    Object.assign(this, { net, R: net.R, q });
    this.cars = [];
    this.n = q.traffic;
    this.sig = new Map();
    for (let i = 0; i < sig.length; i += 2) {
      const k = Math.round(sig[i] / 40) * 8192 + Math.round(sig[i + 1] / 40);
      (this.sig.get(k) || this.sig.set(k, []).get(k)).push(sig[i], sig[i + 1]);
    }
    this.nsig = new Map();
    this.kinds = [
      ["sedan", 0, 0.38],
      ["hatch", 0, 0.2],
      ["suv", 0, 0.24],
      ["sedan", 1, 0.1],
      ["bus", 0, 0.05],
      ["van", 0, 0.03],
    ];
    this.im = this.kinds.map(([k, kit]) => {
      const a = new THREE.InstancedMesh(
          q.carsHi ? carGeo(k, false) : carLoGeo(k),
          carMat(k, { physical: false, kit }),
          this.n,
        ),
        b = new THREE.InstancedMesh(wheelsGeo(k), trimMaterial(), this.n);
      a.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 3), 3);
      for (const o of [a, b]) {
        o.frustumCulled = false;
        o.castShadow = true;
        o.receiveShadow = true;
        scene.add(o);
      }
      return [a, b];
    });
    this.pal = [
      0xf2f2f0, 0xe8e8e6, 0x16171a, 0x8b9095, 0xb9bdc1, 0x7a1418, 0x1c3157, 0x3a3f45, 0xf0efe9,
    ];
    this.time = 0;
  }
  hasSignal(n) {
    let v = this.nsig.get(n);
    if (v !== undefined) return v;
    const x = this.R.node[2 * n] / 10,
      z = this.R.node[2 * n + 1] / 10;
    v = false;
    let d = 0;
    for (let i = this.R.as[n]; i < this.R.as[n + 1]; i++) if (this.R.cls[this.R.adj[i]] <= 7) d++;
    if (d > 2) {
      const a = Math.round(x / 40),
        b = Math.round(z / 40);
      for (let i = -1; i <= 1 && !v; i++)
        for (let j = -1; j <= 1; j++) {
          const s = this.sig.get((a + i) * 8192 + b + j);
          if (s)
            for (let k = 0; k < s.length; k += 2)
              if (Math.hypot(s[k] - x, s[k + 1] - z) < 32) v = true;
        }
    }
    this.nsig.set(n, v);
    return v;
  }
  lane(e, r) {
    const R = this.R,
      w = R.wd[e] / 10;
    if (R.fl[e] & 1) {
      const n = Math.max(1, Math.floor(w / 3.3));
      return -w / 2 + (Math.floor(r * n) + 0.5) * (w / n);
    }
    if (w >= 12) return r < 0.5 ? w * 0.13 : w * 0.37;
    return w * 0.25;
  }
  at(c, s, o) {
    const R = this.R,
      a = R.st[c.e],
      b = R.st[c.e + 1] - 1;
    let l = c.dir > 0 ? s : R.len[c.e] - s;
    l = Math.min(R.len[c.e] - 0.01, Math.max(0, l));
    let k = a;
    for (; k < b; k++) {
      const d = Math.hypot(R.pt[2 * k + 2] - R.pt[2 * k], R.pt[2 * k + 3] - R.pt[2 * k + 1]) / 10;
      if (l <= d || k === b - 1) {
        const f = Math.min(1, l / (d || 1));
        let dx = (R.pt[2 * k + 2] - R.pt[2 * k]) / 10 / (d || 1),
          dz = (R.pt[2 * k + 3] - R.pt[2 * k + 1]) / 10 / (d || 1);
        o.x = R.pt[2 * k] / 10 + dx * d * f;
        o.z = R.pt[2 * k + 1] / 10 + dz * d * f;
        o.off = (R.off[k] + (R.off[k + 1] - R.off[k]) * f) / 10;
        if (c.dir < 0) {
          dx = -dx;
          dz = -dz;
        }
        o.dx = dx;
        o.dz = dz;
        o.x += -dz * c.lane;
        o.z += dx * c.lane;
        return o;
      }
      l -= d;
    }
    return o;
  }
  next(c) {
    const R = this.R,
      n = c.dir > 0 ? R.ab[2 * c.e + 1] : R.ab[2 * c.e];
    let tot = 0;
    const op = [],
      me = this.at(c, R.len[c.e], {});
    for (let i = R.as[n]; i < R.as[n + 1]; i++) {
      const e = R.adj[i];
      if (e === c.e || R.cls[e] > 7) continue;
      const d = R.ab[2 * e] === n ? 1 : -1;
      if (d < 0 && R.fl[e] & 1) continue;
      const t = this.at({ e, dir: d, lane: 0 }, 0.5, {}),
        dot = t.dx * me.dx + t.dz * me.dz;
      if (dot < -0.75) continue;
      const w = [9, 9, 8, 6, 4, 1, 0.8, 0.3][R.cls[e]] * (0.35 + Math.max(0, dot));
      op.push([e, d, w]);
      tot += w;
    }
    if (!op.length) return null;
    let r = Math.random() * tot;
    for (const o of op) if ((r -= o[2]) <= 0) return o;
    return op[0];
  }
  spawn(p, far) {
    const R = this.R;
    for (let t = 0; t < 8; t++) {
      // half of the cars appear along the street the player is on
      const along = p.h !== undefined && Math.random() < 0.5,
        a = along
          ? p.h + (Math.random() < 0.65 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.12
          : Math.random() * 6.283,
        R1 = this.q.trafficR * 0.75,
        d = far ? 190 + Math.random() * (R1 - 190) : 40 + Math.random() * R1,
        r = this.net.nearest(
          p.x + Math.sin(a) * d,
          p.z + Math.cos(a) * d,
          90,
          (e) => R.cls[e] <= 6 && R.len[e] > 18,
        );
      if (!r || (R.cls[r.e] > 4 && Math.random() < 0.75)) continue;
      let u = Math.random(),
        k = 0;
      while (k < this.kinds.length - 1 && (u -= this.kinds[k][2]) > 0) k++;
      if (this.kinds[k][0] === "bus" && R.cls[r.e] > 4) k = 0;
      const dir = R.fl[r.e] & 1 ? 1 : Math.random() < 0.5 ? 1 : -1,
        c = {
          e: r.e,
          dir,
          s: Math.random() * R.len[r.e],
          v: 8,
          k,
          lr: Math.random(),
          col: new THREE.Color(
            k === 3
              ? 0xf0c21a
              : k === 4
                ? [0x2f8f4e, 0x2a6fb5, 0x3aa35c][Math.floor(Math.random() * 3)]
                : this.pal[Math.floor(Math.random() * this.pal.length)],
          ),
          q: {},
          jx: 0,
          jz: 0,
          jh: 0,
          pace: 0.85 + Math.random() * 0.35,
        };
      c.lane = this.lane(c.e, c.lr);
      this.at(c, c.s, c.q);
      if (
        this.cars.some((o) => Math.hypot(o.q.x - c.q.x, o.q.z - c.q.z) < 11) ||
        Math.hypot(c.q.x - p.x, c.q.z - p.z) < 30
      )
        continue;
      c.h = Math.atan2(c.q.dx, c.q.dz);
      c.x = c.q.x;
      c.z = c.q.z;
      c.y = this.net.T.y(c.x, c.z) + c.q.off + 0.13;
      c.L = SPECS[this.kinds[k][0]].L;
      return c;
    }
    return null;
  }
  update(dt, pl, night, lights) {
    this.time += dt;
    const R = this.R,
      p = { x: pl.x, z: pl.z, h: pl.h };
    this.cars = this.cars.filter(
      (c) => Math.hypot(c.x - p.x, c.z - p.z) < this.q.trafficR * 0.95 && !c.dead,
    );
    let add = this.cars.length < this.n * 0.5 ? 6 : 2;
    while (add-- && this.cars.length < this.n) {
      const c = this.spawn(p, this.warm);
      if (c) this.cars.push(c);
    }
    if (this.cars.length > this.n * 0.7) this.warm = true;
    const hx = Math.sin(pl.h),
      hz = Math.cos(pl.h);
    for (const c of this.cars) {
      if (c.stun > 0) {
        c.stun -= dt;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.h += c.vh * dt;
        const f = Math.exp(-dt * 2.2);
        c.vx *= f;
        c.vz *= f;
        c.vh *= f;
        c.y = this.net.ground(c.x, c.z, c.y + 1).y;
        if (c.stun <= 0) c.dead = Math.hypot(c.x - p.x, c.z - p.z) > 120;
        if (c.stun <= 0 && !c.dead) c.stun = 1;
        continue;
      }
      let want = V[R.cls[c.e]] * c.pace;
      const left = R.len[c.e] - c.s,
        nd = c.dir > 0 ? R.ab[2 * c.e + 1] : R.ab[2 * c.e],
        dx = Math.sin(c.h),
        dz = Math.cos(c.h);
      if (left < 45 && this.hasSignal(nd) && R.len[c.e] > 14) {
        const ph = signalPhase(this.time, Math.abs(dz) > Math.abs(dx));
        if (ph === 2 || (ph === 1 && left > 16)) {
          const st = left - 11;
          if (st > -3) want = Math.min(want, Math.max(0, st) * 0.55);
        }
      } else if (left < 14 && R.as[nd + 1] - R.as[nd] > 2) want = Math.min(want, 6.5);
      let gap = 99;
      for (const o of this.cars) {
        if (o === c) continue;
        const ex = o.x - c.x,
          ez = o.z - c.z;
        if (Math.abs(ex) > 34 || Math.abs(ez) > 34) continue;
        const f = ex * dx + ez * dz,
          s = Math.abs(-ex * dz + ez * dx);
        if (
          f > 0 &&
          f < 32 &&
          s < 1.9 &&
          Math.abs(o.y - c.y) < 3 &&
          Math.sin(o.h) * dx + Math.cos(o.h) * dz > -0.2
        )
          gap = Math.min(gap, f - (o.L + c.L) / 2);
      }
      {
        const ex = pl.x - c.x,
          ez = pl.z - c.z,
          f = ex * dx + ez * dz,
          s = Math.abs(-ex * dz + ez * dx);
        if (f > 0 && f < 30 && s < 2.1 && Math.abs(pl.y - c.y) < 3) {
          gap = Math.min(gap, f - 2.4 - c.L / 2);
          if (gap < 7) {
            c.wait = (c.wait || 0) + dt;
            if (c.wait > 2.5) {
              this.honk?.(c);
              c.wait = -4;
            }
          }
        }
      }
      if (gap < 26) want = Math.min(want, Math.max(0, (gap - 2.6) * 0.75));
      const ac = want > c.v ? 2.8 : 8;
      c.v += Math.max(-ac * dt, Math.min(ac * dt, want - c.v));
      c.s += c.v * dt;
      if (c.s >= R.len[c.e]) {
        const n = this.next(c);
        if (!n) {
          c.dead = true;
          continue;
        }
        c.s -= R.len[c.e];
        c.e = n[0];
        c.dir = n[1];
        c.lane = this.lane(c.e, c.lr);
      }
      this.at(c, c.s, c.q);
      // follow the lane point softly: rounds corners and lane shifts
      const k = Math.min(1, dt * (2.2 + c.v * 0.28));
      const ox = c.x,
        oz = c.z;
      c.x += c.q.dx * c.v * dt;
      c.z += c.q.dz * c.v * dt;
      c.x += (c.q.x - c.x) * k;
      c.z += (c.q.z - c.z) * k;
      const mx = c.x - ox,
        mz = c.z - oz;
      if (c.v > 0.5) {
        let d = Math.atan2(mx + c.q.dx * 0.02, mz + c.q.dz * 0.02) - c.h;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        c.h += d * Math.min(1, dt * 7);
      }
      const y = this.net.T.y(c.x, c.z) + c.q.off + 0.13;
      c.y += (y - c.y) * Math.min(1, dt * 14);
    }
    // contacts with the player: two circles each
    let hit = 0;
    if (pl.key !== "heli" || pl.alt < 3)
      for (const c of this.cars) {
        if (Math.abs(c.x - p.x) > 12 || Math.abs(c.z - p.z) > 12 || Math.abs(c.y - pl.y) > 2.5)
          continue;
        const cx = Math.sin(c.h),
          cz = Math.cos(c.h);
        for (const a of [1, -1])
          for (const b of c.L > 8 ? [4.4, 1.5, -1.5, -4.4] : [1.3, -1.3]) {
            const la = pl.s.L / 2 - 0.95,
              px = pl.x + hx * la * a,
              pz = pl.z + hz * la * a,
              qx = c.x + cx * b,
              qz = c.z + cz * b,
              dx = px - qx,
              dz = pz - qz,
              d = Math.hypot(dx, dz),
              m = 1.95;
            if (d < m && d > 0.01) {
              const nx = dx / d,
                nz = dz / d,
                cvx = c.stun > 0 ? c.vx : cx * c.v,
                cvz = c.stun > 0 ? c.vz : cz * c.v,
                rv = (pl.vx - cvx) * nx + (pl.vz - cvz) * nz,
                hv = c.L > 8;
              pl.x += nx * (m - d) * (hv ? 1 : 0.6);
              pl.z += nz * (m - d) * (hv ? 1 : 0.6);
              if (!hv) {
                c.x -= nx * (m - d) * 0.4;
                c.z -= nz * (m - d) * 0.4;
              }
              if (rv < 0) {
                const j = -rv * (hv ? 1.3 : 0.75);
                pl.vx += nx * j;
                pl.vz += nz * j;
                if (rv < -2.5) {
                  hit = Math.max(hit, -rv);
                  if (!hv) {
                    c.stun = 5;
                    c.vx = cvx - nx * j * 0.9;
                    c.vz = cvz - nz * j * 0.9;
                    c.vh = (Math.random() - 0.5) * -rv * 0.25;
                  }
                } else c.v = 0;
              }
            }
          }
      }
    this.draw(lights);
    return hit;
  }
  draw(lights) {
    const n = this.kinds.map(() => 0),
      m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      one = new THREE.Vector3(1, 1, 1),
      p = new THREE.Vector3();
    for (const c of this.cars) {
      const i = n[c.k]++,
        [a, b] = this.im[c.k],
        f = 1.5,
        X = Math.sin(c.h),
        Z = Math.cos(c.h),
        y1 = this.net.T.y(c.x + X * f, c.z + Z * f),
        y0 = this.net.T.y(c.x - X * f, c.z - Z * f);
      m.compose(
        p.set(c.x, c.y, c.z),
        q.setFromEuler(
          e.set((c.p = c.q.off > 0.2 ? 0 : Math.atan2(y0 - y1, 2 * f)), c.h, 0, "YXZ"),
        ),
        one,
      );
      a.setMatrixAt(i, m);
      b.setMatrixAt(i, m);
      a.setColorAt(i, c.col);
    }
    this.im.forEach(([a, b], i) => {
      a.count = b.count = n[i];
      a.visible = b.visible = n[i] > 0;
      a.instanceMatrix.needsUpdate =
        b.instanceMatrix.needsUpdate =
        a.instanceColor.needsUpdate =
          true;
      a.material.userData.u.uHead.value = lights ? 1 : 0.05;
    });
  }
}
// Patrol cars: same physics as the player, steering along a route and then straight at them
export class Police {
  constructor(scene, net, world, Body) {
    Object.assign(this, { scene, net, world, Body });
    this.u = [];
  }
  spawn(pl) {
    for (let t = 0; t < 12; t++) {
      const a = Math.random() * 6.28,
        r = this.net.nearest(
          pl.x + Math.cos(a) * 190,
          pl.z + Math.sin(a) * 190,
          120,
          (e) => this.net.R.cls[e] <= 7,
        );
      if (!r || Math.hypot(r.x - pl.x, r.z - pl.z) < 90) continue;
      const v = new Vehicle("sedan", 0xf4f5f6, { kit: 2, physical: false }),
        b = new this.Body("sedan", this.net, this.world);
      b.s = { ...b.s, power: 8.6, top: 58, grip: 1.15 };
      const s = (pl.x - r.x) * r.dx + (pl.z - r.z) * r.dz > 0 ? 1 : -1;
      b.place(r.x, r.z, Math.atan2(r.dx * s, r.dz * s));
      this.scene.add(v.root);
      this.u.push({ v, b, t: 0, rt: null, i: 0, stuck: 0, rev: 0, idle: 0, off: 0 });
      return;
    }
  }
  clear() {
    this.u.forEach((o) => this.scene.remove(o.v.root));
    this.u = [];
  }
  update(dt, pl, grip) {
    let near = 1e9,
      hit = 0;
    for (const o of this.u) {
      const b = o.b,
        d = Math.hypot(pl.x - b.x, pl.z - b.z);
      near = Math.min(near, d);
      o.t -= dt;
      // a new route only when it is needed: the target moved, or this car left the old one
      if (o.t <= 0 && d > 16) {
        o.t = 1 + Math.random() * 0.5;
        if (!o.rt || o.off > 22 || Math.hypot(pl.x - o.to[0], pl.z - o.to[1]) > 25) {
          o.rt = this.net.route(b.x, b.z, pl.x, pl.z, true);
          o.to = [pl.x, pl.z];
          o.i = 0;
        }
      }
      let tx = pl.x + pl.vx * 0.45,
        tz = pl.z + pl.vz * 0.45,
        want = 99;
      if (d > 16 && o.rt) {
        // steer at a point a little ahead on the route, slow down for the bend after it
        const r = o.rt,
          last = r.length - 2;
        let best = 1e9,
          at = o.i;
        for (let k = o.i, l = 0; k < last && l < 90; k += 2) {
          const ex = r[k + 2] - r[k],
            ez = r[k + 3] - r[k + 1],
            m = Math.hypot(ex, ez) || 1,
            f = Math.max(0, Math.min(1, ((b.x - r[k]) * ex + (b.z - r[k + 1]) * ez) / (m * m))),
            q = Math.hypot(r[k] + ex * f - b.x, r[k + 1] + ez * f - b.z);
          if (q < best - 0.01) {
            best = q;
            at = k;
            o.f = f;
          }
          l += m;
        }
        o.off = best;
        o.i = at;
        const ahead = (dist) => {
          let k = at,
            f = o.f || 0;
          while (k < last) {
            const ex = r[k + 2] - r[k],
              ez = r[k + 3] - r[k + 1],
              m = Math.hypot(ex, ez) || 1;
            if (dist <= m * (1 - f))
              return [r[k] + ex * (f + dist / m), r[k + 1] + ez * (f + dist / m)];
            dist -= m * (1 - f);
            f = 0;
            k += 2;
          }
          return [r[last], r[last + 1]];
        };
        const v = Math.abs(b.vf);
        [tx, tz] = ahead(6 + v * 0.4);
        for (const q of [0.9, 1.6, 2.4]) {
          const [fx, fz] = ahead(10 + v * q),
            [gx, gz] = ahead(4 + v * q);
          const c = Math.atan2(fx - gx, fz - gz) - b.h,
            e = Math.abs(Math.atan2(Math.sin(c), Math.cos(c)));
          if (Math.hypot(fx - gx, fz - gz) > 1 && e > 0.3) want = Math.min(want, 7 + 8 / e);
        }
      }
      let a = Math.atan2(tx - b.x, tz - b.z) - b.h;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      const turn = Math.max(-1, Math.min(1, -a * 2.4));
      if (Math.abs(a) > 0.5) want = Math.min(want, 9);
      let gas = b.vf > want + 1 ? -0.9 : b.vf > want ? 0 : 1;
      if (d < 8 && Math.abs(pl.vf) < 3) gas = b.vf > 2 ? -1 : 0;
      // blocked: back out for a moment, then try again
      if (o.rev > 0) {
        o.rev -= dt;
        gas = -1;
      } else if (Math.abs(b.vf) < 1.2 && d > 12) {
        o.stuck += dt;
        if (o.stuck > 0.9) {
          o.stuck = 0;
          o.rev = 1.1 + Math.random() * 0.9;
          o.t = 0;
        }
      } else o.stuck = Math.max(0, o.stuck - dt * 2);
      // no progress for 8 s out of sight: put the car back on the street
      if (!o.from || d < 60 || Math.hypot(b.x - o.from[0], b.z - o.from[1]) > 25) {
        o.from = [b.x, b.z];
        o.idle = 0;
      } else if ((o.idle += dt) > 8) {
        const n = this.net.nearest(b.x, b.z, 80, (e) => this.net.R.cls[e] <= 7);
        o.from = null;
        if (n) {
          const q = (pl.x - n.x) * n.dx + (pl.z - n.z) * n.dz > 0 ? 1 : -1;
          b.place(n.x, n.z, Math.atan2(n.dx * q, n.dz * q));
          o.rt = null;
          o.t = 0;
        }
      }
      b.grip = grip;
      b.step(dt, { gas, turn: gas < 0 && b.vf < 0 ? -turn : turn, hb: false });
      if (d > 420) {
        const r = this.net.nearest(
          pl.x - pl.vx * 9 + (Math.random() - 0.5) * 120,
          pl.z - pl.vz * 9 + (Math.random() - 0.5) * 120,
          150,
        );
        if (r && Math.hypot(r.x - pl.x, r.z - pl.z) > 80) {
          b.place(r.x, r.z, Math.atan2(pl.x - r.x, pl.z - r.z));
          o.rt = null;
          o.t = 0;
        }
      }
      for (const q of this.u)
        if (q !== o) {
          const dx = b.x - q.b.x,
            dz = b.z - q.b.z,
            l = Math.hypot(dx, dz);
          if (l < 2.6 && l > 0.01) {
            b.x += (dx / l) * (2.6 - l) * 0.5;
            b.z += (dz / l) * (2.6 - l) * 0.5;
          }
        }
      if (d < 2.7 && Math.abs(pl.y - b.y) < 2) {
        const nx = (pl.x - b.x) / (d || 1),
          nz = (pl.z - b.z) / (d || 1),
          rv = (pl.vx - b.vx) * nx + (pl.vz - b.vz) * nz;
        pl.x += nx * (2.7 - d) * 0.5;
        pl.z += nz * (2.7 - d) * 0.5;
        b.x -= nx * (2.7 - d) * 0.5;
        b.z -= nz * (2.7 - d) * 0.5;
        if (rv < 0) {
          const j = -rv * 0.6;
          pl.vx += nx * j;
          pl.vz += nz * j;
          b.vx -= nx * j;
          b.vz -= nz * j;
          hit = Math.max(hit, -rv);
        }
      }
      b.pose(o.v.root, o.v.body, dt);
      o.v.animate(dt, { vf: b.vf, steer: b.steer, brake: b.brake, lights: true, siren: true });
    }
    return { near, hit };
  }
}
