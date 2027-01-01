import earcut from "earcut";
import { X0, Z0, CH, NC, CELL, Terrain, Roads, hash, CLEAR, WALK, KERB } from "./geo.js";
let T, R, B, BO, PR, PO, cells;

function init([d, r, b, p]) {
  T = new Terrain(d);
  R = new Roads(r);
  const H = (NC * NC + 1) * 4;
  BO = new Uint32Array(b, 0, NC * NC + 1);
  B = new DataView(b, H);
  PO = new Uint32Array(p, 0, NC * NC + 1);
  PR = new DataView(p, H);
  cells = Array.from({ length: NC * NC }, () => []);
  for (let e = 0; e < R.E; e++) {
    let last = -1;
    for (let k = R.st[e]; k < R.st[e + 1] - 1; k++) {
      const ax = R.pt[2 * k] / 10,
        az = R.pt[2 * k + 1] / 10,
        bx = R.pt[2 * k + 2] / 10,
        bz = R.pt[2 * k + 3] / 10,
        n = Math.ceil(Math.hypot(bx - ax, bz - az) / 100);
      for (let q = 0; q <= n; q++) {
        const c = cellOf(ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n);
        if (c !== last && c >= 0) {
          if (!cells[c].includes(e)) cells[c].push(e);
          last = c;
        }
      }
    }
  }
  const sig = [];
  for (let i = 0; i < PO[NC * NC]; i++)
    if (PR.getUint8(i * 6 + 4) === 5) {
      const c = chunkOfProp(i);
      sig.push(
        X0 + (c % NC) * CH + PR.getUint16(i * 6, true) / 100,
        Z0 + Math.floor(c / NC) * CH + PR.getUint16(i * 6 + 2, true) / 100,
      );
    }
  postMessage({ ready: 1, sig });
}
const cellOf = (x, z) => {
  const i = Math.floor((x - X0) / CH),
    j = Math.floor((z - Z0) / CH);
  return i < 0 || j < 0 || i >= NC || j >= NC ? -1 : j * NC + i;
};
function chunkOfProp(i) {
  let a = 0,
    b = NC * NC;
  while (a < b) {
    const m = (a + b) >> 1;
    if (PO[m + 1] <= i) a = m + 1;
    else b = m;
  }
  return a;
}

class Buf {
  constructor(...sizes) {
    this.s = sizes;
    this.a = sizes.map(() => []);
    this.ix = [];
    this.n = 0;
  }
  v(...v) {
    for (let i = 0; i < v.length; i++) for (const x of v[i]) this.a[i].push(x);
    return this.n++;
  }
  t(a, b, c) {
    this.ix.push(a, b, c);
  }
  q(a, b, c, d) {
    this.ix.push(a, b, c, a, c, d);
  }
  out(types) {
    return {
      n: this.n,
      ix: new Uint32Array(this.ix),
      a: this.a.map((x, i) => new types[i](x)),
      s: this.s,
    };
  }
}

function terrain(ci, cj) {
  const n = CH / CELL,
    pos = [],
    nor = [],
    ix = [],
    gi = ci * n,
    gj = cj * n,
    m = n + 1;
  const put = (i, j, dy) => {
    const I = gi + i,
      J = gj + j;
    pos.push(i * CELL, T.at(I, J) + dy, j * CELL);
    const dx = T.at(I - 1, J) - T.at(I + 1, J),
      dz = T.at(I, J - 1) - T.at(I, J + 1),
      l = Math.hypot(dx, 2 * CELL, dz);
    nor.push(dx / l, (2 * CELL) / l, dz / l);
  };
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) put(i, j, 0);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * m + i,
        b = a + 1,
        c = a + m,
        d = c + 1;
      ix.push(a, c, b, b, c, d);
    }
  const sk = (list) => {
    const s = pos.length / 3;
    list.forEach(([i, j]) => put(i, j, -14));
    for (let k = 0; k < n; k++) {
      const a = list[k][1] * m + list[k][0],
        b = list[k + 1][1] * m + list[k + 1][0];
      ix.push(a, b, s + k, b, s + k + 1, s + k, b, a, s + k, s + k + 1, b, s + k);
    }
  };
  const r = [...Array(m).keys()];
  sk(r.map((i) => [i, 0]));
  sk(r.map((i) => [i, n]));
  sk(r.map((i) => [0, i]));
  sk(r.map((i) => [n, i]));
  return {
    n: pos.length / 3,
    ix: new Uint32Array(ix),
    a: [new Float32Array(pos), new Float32Array(nor)],
    s: [3, 3],
  };
}

const KIND = (c, f, w) =>
  c === 15
    ? 6
    : f & 8 && c > 4
      ? 5
      : c === 9
        ? 5
        : c === 13
          ? 5
          : c === 11 || c === 14 || c === 10 || c === 12
            ? 4
            : c === 8
              ? 3
              : f & 1
                ? c <= 4 && !(f & 4)
                  ? 0
                  : 3
                : w >= 12
                  ? 1
                  : c <= 7
                    ? 2
                    : 3;
function roads(c, ox, oz, lod) {
  const L = [new Buf(3, 4, 3), new Buf(3, 4, 3), new Buf(3, 4, 3)],
    K = new Buf(3, 3); // under, minor, major, concrete
  const done = new Set();
  // where the carriageways of this chunk are, 1 m cells with a margin
  const RS = 528,
    ras = lod ? null : new Uint8Array(RS * RS),
    carriage = (x, z) => {
      const i = Math.floor(x + 8),
        j = Math.floor(z + 8);
      return i >= 0 && j >= 0 && i < RS && j < RS && ras[j * RS + i];
    };
  if (!lod)
    for (const cc of [c, c - 1, c + 1, c - NC, c + NC])
      for (const e of cells[cc] || []) {
        if (R.cls[e] > 8 && R.cls[e] !== 15) continue;
        const r = R.w(e) / 2;
        for (let k = R.st[e]; k < R.st[e + 1] - 1; k++) {
          if (R.off[k] > 10) continue;
          const ax = R.pt[2 * k] / 10 - ox + 8,
            az = R.pt[2 * k + 1] / 10 - oz + 8,
            bx = R.pt[2 * k + 2] / 10 - ox + 8,
            bz = R.pt[2 * k + 3] / 10 - oz + 8;
          if (
            Math.max(ax, bx) < -r ||
            Math.max(az, bz) < -r ||
            Math.min(ax, bx) > RS + r ||
            Math.min(az, bz) > RS + r
          )
            continue;
          const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
          for (let q = 0; q <= m; q++) {
            const x = ax + ((bx - ax) * q) / m,
              z = az + ((bz - az) * q) / m;
            for (
              let j = Math.max(0, Math.ceil(z - r - 0.5));
              j <= Math.min(RS - 1, z + r - 0.5);
              j++
            )
              for (
                let i = Math.max(0, Math.ceil(x - r - 0.5));
                i <= Math.min(RS - 1, x + r - 0.5);
                i++
              )
                if ((i + 0.5 - x) ** 2 + (j + 0.5 - z) ** 2 < r * r) ras[j * RS + i] = 1;
          }
        }
      }
  for (const e of cells[c]) {
    const cl = R.cls[e],
      f = R.fl[e],
      w = R.w(e),
      hw = w / 2,
      major = cl <= 4;
    if (lod && !major) continue;
    const s0 = R.st[e],
      s1 = R.st[e + 1],
      kind = KIND(cl, f, w),
      P = [],
      step = lod ? 40 : 8;
    let al = 0;
    for (let k = s0; k < s1 - 1; k++) {
      const ax = R.pt[2 * k] / 10,
        az = R.pt[2 * k + 1] / 10,
        bx = R.pt[2 * k + 2] / 10,
        bz = R.pt[2 * k + 3] / 10,
        l = Math.hypot(bx - ax, bz - az),
        n = Math.max(1, Math.ceil(l / step)),
        oa = R.off[k] / 10,
        ob = R.off[k + 1] / 10;
      for (let q = k === s0 ? 0 : 1; q <= n; q++) {
        const t = q / n;
        P.push([
          ax + (bx - ax) * t,
          az + (bz - az) * t,
          oa + (ob - oa) * t,
          al + l * t,
          q === 0 || q > 0 ? R.br[k] : 0,
        ]);
      }
      al += l;
    }
    const n = P.length,
      A = R.ab[2 * e],
      Z = R.ab[2 * e + 1],
      [ja, wa] = R.junction(A, e),
      [jz, wz] = R.junction(Z, e),
      full = al;
    const nx = new Float32Array(n),
      nz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const q = P[i];
      let i0 = Math.max(0, i - 1),
        i1 = Math.min(n - 1, i + 1);
      while (i0 > 0 && q[3] - P[i0][3] < 5) i0--;
      while (i1 < n - 1 && P[i1][3] - q[3] < 5) i1++;
      const p = P[i0],
        r = P[i1];
      let ax = q[0] - p[0],
        az = q[1] - p[1],
        bx = r[0] - q[0],
        bz = r[1] - q[1];
      const la = Math.hypot(ax, az) || 1,
        lb = Math.hypot(bx, bz) || 1;
      if (i === 0) {
        ax = bx / lb;
        az = bz / lb;
        bx = ax;
        bz = az;
      } else {
        ax /= la;
        az /= la;
        if (i === n - 1) {
          bx = ax;
          bz = az;
        } else {
          bx /= lb;
          bz /= lb;
        }
      }
      let mx = -(az + bz),
        mz = ax + bx;
      const m = Math.hypot(mx, mz) || 1;
      mx /= m;
      mz /= m;
      const sc = Math.min(1.6, 1 / Math.max(0.4, mx * -az + mz * ax));
      nx[i] = mx * sc;
      nz[i] = mz * sc;
    }
    const strip = (buf, half, dy, kd, wv) => {
      let prev = null;
      for (let i = 0; i < n; i++) {
        const [x, z, o, a] = P[i],
          yc = T.y(x, z),
          b = Math.min(1, o),
          row = [];
        const wide = half > 3.5 && !lod;
        for (const s of wide ? [-1, 0, 1] : [-1, 1]) {
          const X = x + nx[i] * half * s,
            Zz = z + nz[i] * half * s,
            y = (s === 0 ? yc : T.y(X, Zz) * (1 - b) + yc * b) + o + dy;
          row.push(
            buf.v(
              [X - ox, y, Zz - oz],
              [half * s, a, wv, kd],
              [ja > 2 ? a - wa : 99, jz > 2 ? full - a - wz : 99, 0],
            ),
          );
        }
        if (prev) {
          const mx = (P[i][0] + P[i - 1][0]) / 2,
            mz = (P[i][1] + P[i - 1][1]) / 2;
          if (cellOf(mx, mz) === c)
            for (let q = 0; q < row.length - 1; q++)
              buf.q(prev[q], prev[q + 1], row[q + 1], row[q]);
        }
        prev = row;
      }
    };
    // kerb, lawn and pavement on both sides, interrupted wherever another carriageway crosses
    const walk = (buf, k) => {
      const at = (i, t, s, d) => {
        const g = (j) => P[i][j] + (P[i + 1][j] - P[i][j]) * t,
          h = hw + d;
        return [
          g(0) + (nx[i] + (nx[i + 1] - nx[i]) * t) * h * s,
          g(1) + (nz[i] + (nz[i + 1] - nz[i]) * t) * h * s,
          g(3),
        ];
      };
      const faces = [];
      if (k.kerb) faces.push([-0.1, 0, k.kerb + 0.02, 0, 9]);
      faces.push(
        [k.kerb, -0.06, k.kerb + 0.03, KERB, 8],
        [k.kerb + 0.03, KERB, k.kerb + 0.2, KERB, 10],
      );
      if (k.lawn) faces.push([k.kerb + 0.2, KERB - 0.01, k.lawn, KERB - 0.01, 11]);
      faces.push(
        [k.lawn || k.kerb + 0.2, KERB - 0.01, k.out, KERB - 0.01, 7],
        [k.out, KERB - 0.01, k.out + 0.35, -0.3, 11],
      );
      for (const s of [-1, 1]) {
        let prev = null,
          pw = 0;
        for (let i = 0; i < n - 1; i++) {
          const l = P[i + 1][3] - P[i][3],
            m = Math.max(1, Math.ceil(l / 1.3)),
            mine =
              P[i][2] < 0.3 &&
              P[i + 1][2] < 0.3 &&
              cellOf((P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2) === c;
          for (let q = i && prev ? 1 : 0; q <= m; q++) {
            const t = q / m;
            let free = 0;
            if (mine)
              for (let d = 0.9; d <= k.out + 0.3; d += 0.9) {
                const [x, z] = at(i, t, s, d);
                if (carriage(x - ox, z - oz)) break;
                free = d;
              }
            // widths snap to a few steps so that long stretches share one quad
            const w =
              free < k.kerb + 0.9
                ? 0
                : free >= k.out - 0.4
                  ? k.out
                  : Math.max(k.kerb + 0.5, Math.floor(free) - 0.3);
            const row = (w) =>
              faces.map(([a, ya, b, yb, kd]) =>
                [
                  [a, ya],
                  [b, yb],
                ].map(([d, y]) => {
                  const e = Math.min(d, w + (d > k.out ? 0.35 : 0)),
                    [x, z, al] = at(i, t, s, e);
                  return buf.v(
                    [x - ox, T.y(x, z) + k.dy + y, z - oz],
                    [(hw + e) * s, al, hw, kd],
                    [99, 99, 0],
                  );
                }),
              );
            const end = q === m && (i === n - 2 || q === m);
            if (w !== pw || end) {
              if (prev && pw) {
                const r = row(pw);
                faces.forEach((_, j) => {
                  const [a, b] = prev[j],
                    [g, h] = r[j];
                  if (s > 0) buf.q(a, b, h, g);
                  else buf.q(b, a, g, h);
                });
                prev = w === pw ? r : w ? row(w) : null;
              } else prev = w ? row(w) : null;
              pw = w;
            }
          }
          if (!mine) {
            prev = null;
            pw = 0;
          }
        }
      }
    };
    const disc = (buf, nd, dy, rad, kd) => {
      const key = nd + ":" + dy;
      if (done.has(key) || rad < 1.5) return;
      const x = R.node[2 * nd] / 10,
        z = R.node[2 * nd + 1] / 10;
      if (cellOf(x, z) !== c) return;
      done.add(key);
      const o = nd === A ? P[0][2] : P[n - 1][2],
        yc = T.y(x, z),
        b = Math.min(1, o),
        m = buf.v([x - ox, yc + o + dy, z - oz], [0, 0, rad, kd], [-9, -9, 0]),
        ring = [];
      for (let i = 0; i < 14; i++) {
        const t = (i / 14) * 6.2832,
          X = x + Math.cos(t) * rad,
          Zz = z + Math.sin(t) * rad;
        ring.push(
          buf.v(
            [X - ox, T.y(X, Zz) * (1 - b) + yc * b + o + dy, Zz - oz],
            [0, rad, rad, kd],
            [-9, -9, 0],
          ),
        );
      }
      for (let i = 0; i < 14; i++) buf.t(m, ring[(i + 1) % 14], ring[i]);
    };
    if (cl >= 9) {
      strip(L[0], hw, 0.07, kind, hw);
      continue;
    }
    const lay = major ? 2 : 1,
      dy = major ? 0.15 : 0.11;
    strip(L[lay], hw, dy, kind, hw);
    if (!lod) {
      const plain = kind === 5 ? 5 : 3;
      const rad = (nd) => {
        let r = 0,
          m = 0;
        for (let i = R.as[nd]; i < R.as[nd + 1]; i++) {
          const o = R.adj[i];
          if (R.cls[o] > 8 || R.cls[o] <= 4 !== major) continue;
          m++;
          r = Math.max(r, R.w(o) / 2);
        }
        return m > 1 ? r : 0;
      };
      disc(L[lay], A, dy - 0.01, rad(A), plain);
      disc(L[lay], Z, dy - 0.01, rad(Z), plain);
      const wk = kind !== 5 && WALK(cl, f);
      if (wk) walk(L[0], wk);
    }
    // raised carriageways: retaining walls, decks, piers
    for (let i = 1; i < n; i++) {
      const p = P[i - 1],
        q = P[i];
      if (p[2] < 0.3 && q[2] < 0.3) continue;
      if (cellOf((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) !== c) continue;
      const isB = q[4],
        nearJ = (ja > 2 && q[3] < 30 + wa) || (jz > 2 && full - p[3] < 30 + wz),
        up = nearJ ? 0.02 : 0.85;
      const yp = T.y(p[0], p[1]) + p[2] + dy,
        yq = T.y(q[0], q[1]) + q[2] + dy;
      for (const s of [-1, 1]) {
        const ax = p[0] + nx[i - 1] * hw * s - ox,
          az = p[1] + nz[i - 1] * hw * s - oz,
          bx = q[0] + nx[i] * hw * s - ox,
          bz = q[1] + nz[i] * hw * s - oz;
        const lo = (y, x, z) => (isB ? y - 1.3 : Math.min(y, T.y(x + ox, z + oz)) - 0.6),
          N = [nx[i] * s, 0, nz[i] * s],
          M = [-N[0], 0, -N[2]];
        const a = K.v([ax, lo(yp, ax, az), az], N),
          b = K.v([bx, lo(yq, bx, bz), bz], N),
          d = K.v([bx, yq + up, bz], N),
          g = K.v([ax, yp + up, az], N);
        if (s > 0) K.q(a, b, d, g);
        else K.q(b, a, g, d);
        if (!nearJ) {
          const i2 = 0.3 * s,
            h = [
              K.v([ax - nx[i - 1] * i2, yp, az - nz[i - 1] * i2], M),
              K.v([bx - nx[i] * i2, yq, bz - nz[i] * i2], M),
              K.v([bx - nx[i] * i2, yq + up, bz - nz[i] * i2], M),
              K.v([ax - nx[i - 1] * i2, yp + up, az - nz[i - 1] * i2], M),
            ];
          if (s > 0) K.q(h[1], h[0], h[3], h[2]);
          else K.q(h[0], h[1], h[2], h[3]);
          const u = [0, 1, 0],
            t = [
              K.v([ax, yp + up, az], u),
              K.v([bx, yq + up, bz], u),
              K.v([bx - nx[i] * i2, yq + up, bz - nz[i] * i2], u),
              K.v([ax - nx[i - 1] * i2, yp + up, az - nz[i - 1] * i2], u),
            ];
          if (s > 0) K.q(t[0], t[1], t[2], t[3]);
          else K.q(t[1], t[0], t[3], t[2]);
        }
      }
      if (isB) {
        const D = [0, -1, 0],
          a = K.v([p[0] - nx[i - 1] * hw - ox, yp - 1.3, p[1] - nz[i - 1] * hw - oz], D),
          b = K.v([p[0] + nx[i - 1] * hw - ox, yp - 1.3, p[1] + nz[i - 1] * hw - oz], D),
          d = K.v([q[0] + nx[i] * hw - ox, yq - 1.3, q[1] + nz[i] * hw - oz], D),
          g = K.v([q[0] - nx[i] * hw - ox, yq - 1.3, q[1] - nz[i] * hw - oz], D);
        K.q(a, g, d, b);
      }
    }
  }
  const ty = [Float32Array, Float32Array, Float32Array];
  return {
    under: L[0].out(ty),
    minor: L[1].out(ty),
    major: L[2].out(ty),
    conc: K.out([Float32Array, Float32Array]),
  };
}

function buildings(c, ox, oz, lod) {
  const G = new Buf(3, 3, 4, 4),
    polys = [],
    tops = [];
  let o = BO[c];
  const end = BO[c + 1];
  while (o < end) {
    const n = B.getUint8(o),
      st = B.getUint8(o + 1),
      h = B.getUint16(o + 2, true) / 10,
      sd = B.getUint8(o + 4),
      fl = B.getUint8(o + 5);
    o += 6;
    const p = new Float32Array(n * 2);
    let lo = 1e9,
      hi = -1e9,
      cx = 0,
      cz = 0;
    for (let i = 0; i < n; i++, o += 4) {
      p[2 * i] = B.getInt16(o, true) / 10;
      p[2 * i + 1] = B.getInt16(o + 2, true) / 10;
      const y = T.y(ox + p[2 * i], oz + p[2 * i + 1]);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      cx += p[2 * i] / n;
      cz += p[2 * i + 1] / n;
    }
    if (st === 8) continue;
    if (lod && h < 10.5) continue;
    const base = (lo + hi) / 2,
      top = base + h;
    if (!lod && !fl) {
      polys.push(p);
      tops.push(top);
    }
    const info = [st, sd, 0, 0];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        ax = p[2 * i],
        az = p[2 * i + 1],
        bx = p[2 * j],
        bz = p[2 * j + 1],
        l = Math.hypot(bx - ax, bz - az);
      if (l < 0.05) continue;
      const N = [(bz - az) / l, 0, -(bx - ax) / l],
        y0 = lo - 1.2,
        v0 = y0 - base;
      G.q(
        G.v([ax, y0, az], N, [0, v0, l, h], info),
        G.v([ax, top, az], N, [0, h, l, h], info),
        G.v([bx, top, bz], N, [l, h, l, h], info),
        G.v([bx, y0, bz], N, [l, v0, l, h], info),
      );
    }
    const ri = [st, sd, 1, 0];
    if (st === 0 && !lod) {
      // pitched roof: ridge for quads, hipped cap for the rest
      const e = 0.45,
        q = [];
      for (let i = 0; i < n; i++) {
        const dx = p[2 * i] - cx,
          dz = p[2 * i + 1] - cz,
          l = Math.hypot(dx, dz) || 1;
        q.push([p[2 * i] + (dx / l) * e, p[2 * i + 1] + (dz / l) * e]);
      }
      const tri = (a, b, d) => {
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2],
          vx = d[0] - a[0],
          vy = d[1] - a[1],
          vz = d[2] - a[2];
        let N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const l = Math.hypot(...N) || 1;
        N = N.map((x) => x / l);
        if (N[1] < 0) {
          N = N.map((x) => -x);
          [b, d] = [d, b];
        }
        const uv = (k) => [k[0], k[2], 0, h];
        G.t(G.v(a, N, uv(a), ri), G.v(b, N, uv(b), ri), G.v(d, N, uv(d), ri));
      };
      const y = top - 0.15;
      if (n === 4) {
        const d01 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]),
          d12 = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]),
          k = d01 < d12 ? 0 : 1,
          a = q[k],
          b = q[k + 1],
          s = q[(k + 2) % 4],
          t = q[(k + 3) % 4],
          w = Math.min(d01, d12),
          R1 = Math.min(3.6, w * 0.3),
          ins = sd & 1 ? 0.42 * w : 0.02,
          lng = Math.max(d01, d12) || 1,
          f = Math.min(0.49, ins / lng);
        const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
          m2 = [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2],
          r1 = [m1[0] + (m2[0] - m1[0]) * f, y + R1, m1[1] + (m2[1] - m1[1]) * f],
          r2 = [m2[0] + (m1[0] - m2[0]) * f, y + R1, m2[1] + (m1[1] - m2[1]) * f];
        const V = (z) => [z[0], y, z[1]];
        tri(V(b), V(s), r2);
        tri(V(b), r2, r1);
        tri(V(t), V(a), r1);
        tri(V(t), r1, r2);
        tri(V(a), V(b), r1);
        tri(V(s), V(t), r2);
      } else {
        const up = q.map((z) => [cx + (z[0] - cx) * 0.35, y + 2, cz + (z[1] - cz) * 0.35]);
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n,
            a = [q[i][0], y, q[i][1]],
            b = [q[j][0], y, q[j][1]];
          tri(a, b, up[j]);
          tri(a, up[j], up[i]);
          tri(up[i], up[j], [cx, y + 2, cz]);
        }
      }
    } else {
      const t = earcut(p),
        s = G.n,
        U = [0, 1, 0];
      for (let i = 0; i < n; i++)
        G.v([p[2 * i], top, p[2 * i + 1]], U, [p[2 * i], p[2 * i + 1], 0, h], ri);
      for (let i = 0; i < t.length; i += 3) {
        const a = t[i],
          b = t[i + 1],
          d = t[i + 2],
          cr =
            (p[2 * b] - p[2 * a]) * (p[2 * d + 1] - p[2 * a + 1]) -
            (p[2 * b + 1] - p[2 * a + 1]) * (p[2 * d] - p[2 * a]);
        if (cr > 0) G.t(s + a, s + d, s + b);
        else G.t(s + a, s + b, s + d);
      }
      if (!lod && h > 8 && n <= 24 && st !== 5) {
        // parapet and lift housing
        let bi = 0,
          bl = 0;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n,
            l = Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1]);
          if (l > bl) {
            bl = l;
            bi = i;
          }
          if (l > 0.3) {
            const dx = (p[2 * j] - p[2 * i]) / l,
              dz = (p[2 * j + 1] - p[2 * i + 1]) / l,
              N = [-dz, 0, dx],
              w = [st, sd, 2, 0],
              a = [p[2 * i], p[2 * i + 1]],
              b = [p[2 * j], p[2 * j + 1]],
              O = [dz, 0, -dx];
            G.q(
              G.v([a[0], top, a[1]], O, [0, 0, l, h], w),
              G.v([a[0], top + 0.7, a[1]], O, [0, 1, l, h], w),
              G.v([b[0], top + 0.7, b[1]], O, [l, 1, l, h], w),
              G.v([b[0], top, b[1]], O, [l, 0, l, h], w),
            );
            G.q(
              G.v([a[0], top, a[1]], N, [0, 0, l, h], w),
              G.v([b[0], top, b[1]], N, [l, 0, l, h], w),
              G.v([b[0], top + 0.7, b[1]], N, [l, 1, l, h], w),
              G.v([a[0], top + 0.7, a[1]], N, [0, 1, l, h], w),
            );
          }
        }
        const j = (bi + 1) % n,
          dx = (p[2 * j] - p[2 * bi]) / bl,
          dz = (p[2 * j + 1] - p[2 * bi + 1]) / bl;
        for (let k = 0; k < Math.min(4, Math.floor(bl / 22)); k++) {
          const u = 11 + k * 22,
            qx = p[2 * bi] + dx * u - dz * 5,
            qz = p[2 * bi + 1] + dz * u + dx * 5,
            H = top + 2.6,
            w = [st, sd, 2, 0],
            co = [
              [-2, -1.6],
              [2, -1.6],
              [2, 1.6],
              [-2, 1.6],
            ].map(([a, b]) => [qx + dx * a - dz * b, qz + dz * a + dx * b]);
          for (let i = 0; i < 4; i++) {
            const a = co[i],
              b = co[(i + 1) % 4],
              l = Math.hypot(b[0] - a[0], b[1] - a[1]),
              N = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l];
            G.q(
              G.v([a[0], top, a[1]], N, [0, 0, l, h], w),
              G.v([a[0], H, a[1]], N, [0, 1, l, h], w),
              G.v([b[0], H, b[1]], N, [l, 1, l, h], w),
              G.v([b[0], top, b[1]], N, [l, 0, l, h], w),
            );
          }
          const v = co.map((a) => G.v([a[0], H, a[1]], U, [a[0], a[1], 0, h], ri));
          G.q(v[0], v[3], v[2], v[1]);
        }
      }
    }
  }
  return { geo: G.out([Float32Array, Float32Array, Float32Array, Uint8Array]), polys, tops };
}

function props(c, ox, oz) {
  const M = [[], [], [], [], [], [], [], [], []],
    circ = [],
    near = CLEAR.filter((k) => Math.hypot(ox + 256 - k[0], oz + 256 - k[1]) < 500);
  for (let i = PO[c]; i < PO[c + 1]; i++) {
    const x = PR.getUint16(i * 6, true) / 100,
      z = PR.getUint16(i * 6 + 2, true) / 100,
      t = PR.getUint8(i * 6 + 4),
      a = PR.getUint8(i * 6 + 5),
      y = T.y(ox + x, oz + z),
      h = hash(i);
    if (t < 4 && near.some((k) => Math.hypot(ox + x - k[0], oz + z - k[1]) < k[2])) continue;
    const s = t < 4 ? 0.72 + h * 0.6 : 1,
      r = (a / 256) * 6.28318,
      cs = Math.cos(r),
      sn = Math.sin(r),
      sy = s * (t < 4 ? 0.9 + 0.25 * hash(i + 0.5) : 1),
      up = t === 7 ? 0.11 : t < 4 ? 0 : 0.1;
    M[t].push(cs * s, 0, -sn * s, 0, 0, sy, 0, 0, sn * s, 0, cs * s, 0, x, y + up, z, 1);
    if (t === 4) {
      // the pool of light lies on the slope, the lamp post stays upright
      const X = ox + x,
        Z = oz + z,
        sx = (T.y(X + 8, Z) - T.y(X - 8, Z)) / 16,
        sz = (T.y(X, Z + 8) - T.y(X, Z - 8)) / 16;
      M[8].push(
        cs,
        cs * sx - sn * sz,
        -sn,
        0,
        0,
        1,
        0,
        0,
        sn,
        sn * sx + cs * sz,
        cs,
        0,
        x,
        y + 0.12,
        z,
        1,
      );
    }
    if (t !== 3)
      circ.push(ox + x, oz + z, t < 3 ? 0.28 * s : t === 7 ? 1.15 : t === 6 ? 1.2 : 0.15, t, y);
  }
  return { m: M.map((a) => new Float32Array(a)), circ: new Float32Array(circ) };
}

onmessage = ({ data: d }) => {
  if (d.data) return init(d.data);
  const { c, lod } = d,
    ci = c % NC,
    cj = Math.floor(c / NC),
    ox = X0 + ci * CH,
    oz = Z0 + cj * CH,
    r = { c, lod, ox, oz };
  r.road = roads(c, ox, oz, lod);
  r.bld = buildings(c, ox, oz, lod);
  let lo = 1e9,
    hi = 0;
  for (let j = 0; j <= 16; j += 2)
    for (let i = 0; i <= 16; i += 2) {
      const y = T.at(ci * 16 + i, cj * 16 + j);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  r.lo = lo;
  r.hi = hi;
  if (!lod) {
    r.ter = terrain(ci, cj);
    r.pr = props(c, ox, oz);
  }
  const tr = new Set();
  (function w(o) {
    if (ArrayBuffer.isView(o)) tr.add(o.buffer);
    else if (o && typeof o === "object") for (const k in o) w(o[k]);
  })(r);
  postMessage(r, [...tr]);
};
