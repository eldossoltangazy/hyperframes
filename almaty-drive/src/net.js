// Main-thread view of the road graph: surface queries, routing, nearest street.
import { X0, Z0, SIZE, WALK, KERB } from "./geo.js";
const G = 64,
  N = SIZE / G,
  SPD = [25, 25, 19, 17, 14, 10, 9, 6, 4.5, 4];
export class Net {
  constructor(R, T) {
    this.R = R;
    this.T = T;
    const cnt = new Uint32Array(N * N + 1),
      vis = (f) => {
        for (let e = 0; e < R.E; e++) {
          if (R.cls[e] > 9) continue;
          for (let k = R.st[e]; k < R.st[e + 1] - 1; k++) {
            const p = R.pt,
              a = p[2 * k] / 10,
              b = p[2 * k + 1] / 10,
              c = p[2 * k + 2] / 10,
              d = p[2 * k + 3] / 10,
              m = 9,
              x0 = Math.max(0, Math.floor((Math.min(a, c) - m - X0) / G)),
              x1 = Math.min(N - 1, Math.floor((Math.max(a, c) + m - X0) / G)),
              z0 = Math.max(0, Math.floor((Math.min(b, d) - m - Z0) / G)),
              z1 = Math.min(N - 1, Math.floor((Math.max(b, d) + m - Z0) / G));
            for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) f(j * N + i, e, k);
          }
        }
      };
    let tot = 0;
    vis((c) => {
      cnt[c + 1]++;
      tot++;
    });
    for (let i = 0; i < N * N; i++) cnt[i + 1] += cnt[i];
    this.c = cnt;
    this.se = new Uint32Array(tot);
    this.sk = new Uint32Array(tot);
    const q = cnt.slice();
    vis((c, e, k) => {
      this.se[q[c]] = e;
      this.sk[q[c]++] = k;
    });
  }
  // {y, road, name, edge, wall}
  ground(x, z, y, o = {}) {
    const R = this.R,
      t = this.T.y(x, z);
    o.y = t;
    o.edge = -1;
    o.road = false;
    o.wall = false;
    o.off = 0;
    let best = 1e9,
      walk = 0;
    const i = Math.floor((x - X0) / G),
      j = Math.floor((z - Z0) / G);
    if (i < 0 || j < 0 || i >= N || j >= N) return o;
    const c = j * N + i;
    for (let q = this.c[c]; q < this.c[c + 1]; q++) {
      const k = this.sk[q],
        e = this.se[q],
        p = R.pt,
        ax = p[2 * k] / 10,
        az = p[2 * k + 1] / 10,
        ex = p[2 * k + 2] / 10 - ax,
        ez = p[2 * k + 3] / 10 - az,
        f = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))),
        px = ax + ex * f,
        pz = az + ez * f,
        d = Math.hypot(x - px, z - pz),
        hw = R.wd[e] / 20;
      if (d > hw + 0.25) {
        if (d < hw + 6.7 && R.off[k] < 3) {
          const w = WALK(R.cls[e], R.fl[e]);
          if (w && d < hw + w.out + 0.2)
            walk = Math.max(walk, w.dy + KERB * Math.min(1, Math.max(0, (d - hw - w.kerb) / 0.25)));
        }
        if (d - hw < best - 0 && best > 0 && d < 14 && R.cls[e] < 8) {
          if (d - hw < (o.nd ?? 1e9) || o.edge < 0) {
            o.nd = d - hw;
            o.ne = e;
          }
        }
        continue;
      }
      const off = (R.off[k] + (R.off[k + 1] - R.off[k]) * f) / 10;
      if (off > 0.15) {
        const yy = this.T.y(px, pz) + off;
        if (yy > y + 1.6) {
          if (!R.br[k] && off > 1.3 && d < hw - 0.3) o.wall = true;
          continue;
        }
        if (yy + 0.15 > o.y) {
          o.y = yy + 0.15;
          o.off = off;
          best = -99;
          o.edge = e;
          o.road = true;
        }
      } else if (d - hw < best) {
        best = d - hw;
        o.edge = e;
        o.road = R.cls[e] < 9 && !(R.fl[e] & 8);
      }
    }
    if (o.road && !o.off) o.y = t + 0.13;
    else if (walk && !o.off) o.y = t + walk;
    o.walk = walk > 0 && !o.road;
    return o;
  }
  nearest(x, z, max = 400, ok = (e) => this.R.cls[e] <= 7) {
    const R = this.R;
    let best = max,
      r = null;
    const rc = Math.ceil(max / G),
      ci = Math.floor((x - X0) / G),
      cj = Math.floor((z - Z0) / G);
    for (let ring = 0; ring <= rc; ring++) {
      if (r && best < (ring - 1) * G) break;
      for (let j = cj - ring; j <= cj + ring; j++)
        for (let i = ci - ring; i <= ci + ring; i++) {
          if (
            Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring ||
            i < 0 ||
            j < 0 ||
            i >= N ||
            j >= N
          )
            continue;
          const c = j * N + i;
          for (let q = this.c[c]; q < this.c[c + 1]; q++) {
            const e = this.se[q];
            if (!ok(e)) continue;
            const k = this.sk[q],
              p = R.pt,
              ax = p[2 * k] / 10,
              az = p[2 * k + 1] / 10,
              ex = p[2 * k + 2] / 10 - ax,
              ez = p[2 * k + 3] / 10 - az,
              f = Math.min(
                1,
                Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)),
              ),
              d = Math.hypot(x - ax - ex * f, z - az - ez * f);
            if (d < best) {
              best = d;
              const l = Math.hypot(ex, ez) || 1;
              r = {
                e,
                k,
                f,
                d,
                x: ax + ex * f,
                z: az + ez * f,
                dx: ex / l,
                dz: ez / l,
                w: R.wd[e] / 10,
              };
            }
          }
        }
    }
    return r;
  }
  // A* by travel time; returns [x,z,x,z,...]
  // anyWay: ignore one-way signs (police)
  route(x0, z0, x1, z1, anyWay = false) {
    const R = this.R,
      a = this.nearest(x0, z0, 600),
      b = this.nearest(x1, z1, 900);
    if (!a || !b) return null;
    const goal = [R.ab[2 * b.e], R.ab[2 * b.e + 1]],
      g = new Map(),
      from = new Map(),
      heap = [];
    const P = R.node,
      h = (n) => Math.hypot(P[2 * n] / 10 - b.x, P[2 * n + 1] / 10 - b.z) / 25;
    const push = (f, n) => {
        let i = heap.push([f, n]) - 1;
        while (i) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          [heap[p], heap[i]] = [heap[i], heap[p]];
          i = p;
        }
      },
      pop = () => {
        const t = heap[0],
          l = heap.pop();
        if (heap.length) {
          heap[0] = l;
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= heap.length) break;
            if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
            if (heap[i][0] <= heap[c][0]) break;
            [heap[c], heap[i]] = [heap[i], heap[c]];
            i = c;
          }
        }
        return t;
      };
    const part = (r, toB) => {
      const o = [],
        p = R.pt;
      if (toB)
        for (let k = r.k + 1; k < R.st[r.e + 1]; k++) o.push(p[2 * k] / 10, p[2 * k + 1] / 10);
      else for (let k = r.k; k >= R.st[r.e]; k--) o.push(p[2 * k] / 10, p[2 * k + 1] / 10);
      return o;
    };
    if (a.e === b.e) return [x0, z0, b.x, b.z];
    const A = R.ab[2 * a.e],
      B = R.ab[2 * a.e + 1];
    for (const [n, ok] of [
      [B, 1],
      [A, anyWay || !(R.fl[a.e] & 1)],
    ])
      if (ok) {
        const c = Math.hypot(P[2 * n] / 10 - a.x, P[2 * n + 1] / 10 - a.z) / SPD[R.cls[a.e]];
        g.set(n, c);
        push(c + h(n), n);
      }
    let end = -1;
    const done = new Set();
    while (heap.length) {
      const [, n] = pop();
      if (done.has(n)) continue;
      done.add(n);
      if (n === goal[0] || (n === goal[1] && (anyWay || !(R.fl[b.e] & 1)))) {
        end = n;
        break;
      }
      if (done.size > 90000) break;
      const gn = g.get(n);
      for (let i = R.as[n]; i < R.as[n + 1]; i++) {
        const e = R.adj[i],
          c = R.cls[e];
        if (c > 9) continue;
        const f = R.ab[2 * e] === n;
        if (!f && !anyWay && R.fl[e] & 1) continue;
        const m = f ? R.ab[2 * e + 1] : R.ab[2 * e],
          t = gn + R.len[e] / SPD[c] + 0.6;
        if (t < (g.get(m) ?? 1e18)) {
          g.set(m, t);
          from.set(m, [n, e, f]);
          push(t + h(m), m);
        }
      }
    }
    if (end < 0) return null;
    const seq = [];
    let n = end;
    while (from.has(n)) {
      const s = from.get(n);
      seq.push(s);
      n = s[0];
    }
    const out = [a.x, a.z, ...part(a, n === B)];
    for (const [, e, f] of seq.reverse()) {
      const s = R.st[e],
        t = R.st[e + 1];
      if (f) for (let k = s; k < t; k++) out.push(R.pt[2 * k] / 10, R.pt[2 * k + 1] / 10);
      else for (let k = t - 1; k >= s; k--) out.push(R.pt[2 * k] / 10, R.pt[2 * k + 1] / 10);
    }
    {
      const q = part(b, end === goal[1]);
      for (let i = q.length - 2; i >= 0; i -= 2) out.push(q[i], q[i + 1]);
    }
    out.push(b.x, b.z);
    const res = [out[0], out[1]];
    for (let i = 2; i < out.length; i += 2)
      if (Math.hypot(out[i] - res[res.length - 2], out[i + 1] - res[res.length - 1]) > 0.3)
        res.push(out[i], out[i + 1]);
    return res;
  }
}
