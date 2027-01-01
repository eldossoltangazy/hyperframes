// Shared by the page and the worker: map frame, terrain height, road graph.
export const X0 = -17400,
  Z0 = -16400,
  SIZE = 32768,
  CH = 512,
  NC = 64,
  CELL = 32,
  GN = 1025;
const LAT0 = 43.2385,
  LON0 = 76.9455,
  D = Math.PI / 180;
const KY = 111132.954 - 559.822 * Math.cos(2 * LAT0 * D) + 1.175 * Math.cos(4 * LAT0 * D);
const KX = 111412.84 * Math.cos(LAT0 * D) - 93.5 * Math.cos(3 * LAT0 * D);
export const ll = (lat, lon) => [(lon - LON0) * KX, (LAT0 - lat) * KY];
export const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Terrain {
  constructor(buf) {
    this.h = new Uint16Array(buf);
  }
  at(i, j) {
    return this.h[(j < 0 ? 0 : j > 1024 ? 1024 : j) * GN + (i < 0 ? 0 : i > 1024 ? 1024 : i)] / 10;
  }
  // must use the same triangle split as the rendered mesh
  y(x, z) {
    const u = (x - X0) / CELL,
      v = (z - Z0) / CELL,
      i = Math.floor(u),
      j = Math.floor(v),
      fx = u - i,
      fz = v - j;
    const b = this.at(i + 1, j),
      c = this.at(i, j + 1);
    if (fx + fz < 1) {
      const a = this.at(i, j);
      return a + (b - a) * fx + (c - a) * fz;
    }
    const d = this.at(i + 1, j + 1);
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }
}

export class Roads {
  constructor(buf) {
    const h = new Uint32Array(buf, 0, 4),
      E = (this.E = h[1]),
      N = (this.N = h[2]),
      P = (this.P = h[3]);
    let o = 16;
    const take = (T, n) => {
      const b = T.BYTES_PER_ELEMENT;
      const a = new T(buf.slice(o, o + n * b));
      o += n * b;
      return a;
    };
    this.node = take(Int32Array, N * 2);
    this.ab = take(Uint32Array, E * 2);
    this.st = take(Uint32Array, E + 1);
    this.pt = take(Int32Array, P * 2);
    this.nm = take(Uint16Array, E);
    this.cls = take(Uint8Array, E);
    this.fl = take(Uint8Array, E);
    this.wd = take(Uint8Array, E);
    this.off = take(Uint8Array, P);
    this.br = take(Uint8Array, P);
    this.len = new Float32Array(E);
    const c = new Uint32Array(N + 1);
    for (let e = 0; e < E; e++) {
      c[this.ab[2 * e] + 1]++;
      c[this.ab[2 * e + 1] + 1]++;
      let l = 0;
      for (let k = this.st[e]; k < this.st[e + 1] - 1; k++)
        l += Math.hypot(
          this.pt[2 * k + 2] - this.pt[2 * k],
          this.pt[2 * k + 3] - this.pt[2 * k + 1],
        );
      this.len[e] = l / 10;
    }
    for (let i = 0; i < N; i++) c[i + 1] += c[i];
    this.as = c;
    this.adj = new Uint32Array(E * 2);
    const q = c.slice();
    for (let e = 0; e < E; e++) {
      this.adj[q[this.ab[2 * e]]++] = e;
      this.adj[q[this.ab[2 * e + 1]]++] = e;
    }
  }
  w(e) {
    return this.wd[e] / 10;
  }
  // [number of drivable edges, widest half width of the others]
  junction(n, e) {
    let k = 0,
      w = 0;
    for (let i = this.as[n]; i < this.as[n + 1]; i++) {
      const o = this.adj[i];
      if (this.cls[o] > 7 || (this.fl[o] & 4 && o !== e)) continue;
      k++;
      if (o !== e) w = Math.max(w, this.w(o) / 2);
    }
    return [k, w];
  }
}
// pavement beside a carriageway: where the kerb starts, where the lawn ends, outer edge (metres from the carriageway edge)
export const WALK = (cls, fl) =>
  cls > 7 || cls < 2 || fl & 12
    ? null
    : cls <= 3
      ? { kerb: 0, lawn: 3.9, out: 6.4, dy: 0.15 }
      : cls === 4
        ? { kerb: 0, lawn: 3.5, out: 5.3, dy: 0.15 }
        : { kerb: 1.95, lawn: 0, out: 3.9, dy: 0.11 };
export const KERB = 0.13;
// ground kept clear of random trees around hand-made landmarks: x, z, radius
export const CLEAR = [
  [43.15754, 77.059, 98],
  [43.25878, 76.95316, 27],
  [43.26831, 76.9531, 40],
  [43.24473, 76.95774, 42],
  [43.23868, 76.94552, 16],
  [43.22871, 76.97631, 16],
  [43.2322, 76.9765, 18],
  [43.2391, 76.9436, 24],
].map(([a, o, r]) => [...ll(a, o), r]);
