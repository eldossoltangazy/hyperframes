import * as THREE from "three";
import { PLACES } from "./landmarks.js";
import { t, nm } from "./i18n.js";
import { ll } from "./geo.js";
export const RACES = [
  {
    kk: "Әл-Фараби спринті",
    ru: "Спринт по Аль-Фараби",
    a: [43.2003, 76.8945],
    via: [[43.2192, 76.9303]],
    b: [43.2335, 76.971],
    gold: 23,
  },
  {
    kk: "Ескі орталық айналымы",
    ru: "Кольцо старого центра",
    a: [43.2402, 76.9466],
    via: [
      [43.2622, 76.9412],
      [43.2591, 76.9571],
    ],
    b: [43.2424, 76.9575],
    gold: 14,
  },
  {
    kk: "Медеу серпантині",
    ru: "Серпантин на Медеу",
    a: [43.2255, 76.9616],
    via: [],
    b: [43.1588, 77.0572],
    gold: 19,
  },
  {
    kk: "Шымбұлаққа көтерілу",
    ru: "Подъём на Шымбулак",
    a: [43.1588, 77.0572],
    via: [],
    b: [43.1287, 77.0795],
    gold: 12,
  },
  {
    kk: "Қала арқылы әуежайға",
    ru: "Через город в аэропорт",
    a: [43.2195, 76.9285],
    via: [],
    b: [43.3465, 77.0095],
    gold: 22,
  },
];
export const fmt = (s) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;
export class Modes {
  constructor(G) {
    this.G = G;
    this.money = +(localStorage.getItem("money") || 0);
    const mk = (c, r, h) => {
      const g = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h, 40, 1, true).translate(0, h / 2, 0),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: { c: { value: new THREE.Color(c) }, t: G.U.uTime, h: { value: h } },
          vertexShader:
            "varying float y; varying float a; void main(){ y = position.y; a = atan(position.z, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
          fragmentShader:
            "varying float y; varying float a; uniform vec3 c; uniform float t, h; void main(){ float k = pow(1. - y / h, 2.2); gl_FragColor = vec4(c * 1.6, k * (.5 + .25 * step(.5, fract(y * .5 - t * .7)))); }",
        }),
      );
      g.renderOrder = 18;
      g.visible = false;
      g.frustumCulled = false;
      G.scene.add(g);
      return g;
    };
    this.mark = mk(0x21c7e8, 4.5, 26);
    this.next = mk(0xf5c542, 4.5, 16);
    this.dest = mk(0xff5a45, 5, 90);
    this.route = null;
    this.tgt = null;
    this.rt = 0;
    this.cd = 0;
  }
  get lock() {
    return this.cd > 0 || (this.board ?? 0) > 0 || this.over;
  }
  set(m, x, z) {
    m.visible = true;
    m.position.set(x, this.G.net.ground(x, z, 1e9).y, z);
  }
  start(mode, arg) {
    const G = this.G;
    this.stop();
    G.mode = mode;
    G.vehicle(G.key, G.color);
    G.camS.init = false;
    if (mode === "taxi") {
      this.fares = 0;
      this.newFare();
    }
    if (mode === "race") this.race(arg);
    if (mode === "chase") {
      this.left = 120;
      this.total = 120;
      this.bust = 0;
      for (let i = 0; i < 2; i++) G.cops.spawn(G.pl);
      this.more = 25;
      this.cd = 0;
    }
  }
  stop() {
    const G = this.G;
    this.over = false;
    this.board = 0;
    this.cd = 0;
    this.cps = null;
    this.fare = null;
    for (const m of [this.mark, this.next, this.dest]) m.visible = false;
    G.cops.clear();
    this.nav(null);
  }
  nav(x, z) {
    const G = this.G;
    if (x == null) {
      this.tgt = null;
      this.route = null;
      this.dest.visible = false;
      return true;
    }
    this.route = G.net.route(G.pl.x, G.pl.z, x, z);
    this.tgt = [x, z];
    this.rt = 4;
    return !!this.route;
  }
  newFare() {
    const G = this.G,
      R = G.R;
    let r;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * 6.28,
        d = 220 + Math.random() * 700;
      r = G.net.nearest(
        G.pl.x + Math.cos(a) * d,
        G.pl.z + Math.sin(a) * d,
        200,
        (e) => R.cls[e] >= 2 && R.cls[e] <= 6,
      );
      if (r && Math.hypot(r.x - G.pl.x, r.z - G.pl.z) > 150) break;
    }
    const s = R.fl[r.e] & 1 ? 1 : Math.random() < 0.5 ? 1 : -1,
      o = r.w / 2 - 1.5,
      far = PLACES.map((p) => [Math.hypot(p.x - r.x, p.z - r.z), p])
        .filter(([d]) => d > 900 && d < 9000)
        .sort((a, b) => a[0] - b[0]),
      to = (far[Math.floor(Math.random() * Math.min(12, far.length))] || [0, PLACES[0]])[1];
    this.fare = {
      st: 0,
      x: r.x - r.dz * o * s,
      z: r.z + r.dx * o * s,
      to,
      name: G.names[R.nm[r.e]],
    };
    this.set(this.mark, this.fare.x, this.fare.z);
    this.nav(this.fare.x, this.fare.z);
    G.ui.toast(t("pick"), nm(this.fare.name) || "");
  }
  race(i) {
    const G = this.G,
      r = RACES[i],
      a = ll(...r.a),
      b = ll(...r.b),
      pts = [a, ...r.via.map((v) => ll(...v)), b];
    let path = [];
    for (let k = 0; k < pts.length - 1; k++)
      path = path.concat(G.net.route(...pts[k], ...pts[k + 1]) || []);
    this.raceI = i;
    this.path = path;
    const cps = [];
    let acc = 0,
      len = 0;
    for (let k = 2; k < path.length; k += 2) {
      const d = Math.hypot(path[k] - path[k - 2], path[k + 1] - path[k - 1]);
      acc += d;
      len += d;
      if (acc > 330) {
        cps.push([path[k], path[k + 1]]);
        acc = 0;
      }
    }
    cps.push([path[path.length - 2], path[path.length - 1]]);
    this.cps = cps;
    this.ci = 0;
    this.rlen = len;
    this.time = 0;
    let k = 2;
    while (k < path.length - 2 && Math.hypot(path[k] - path[0], path[k + 1] - path[1]) < 12) k += 2;
    G.put(path[0], path[1], [path[k] - path[0], path[k + 1] - path[1]]);
    this.route = path;
    this.cd = 3.99;
    this.showCp();
  }
  showCp() {
    const c = this.cps[this.ci],
      n = this.cps[this.ci + 1];
    this.set(this.mark, ...c);
    this.mark.scale.set(1.9, 1, 1.9);
    if (n) {
      this.set(this.next, ...n);
      this.next.scale.set(1.5, 1, 1.5);
    } else this.next.visible = false;
    this.tgt = c;
  }
  end(title, sub, good) {
    this.over = true;
    this.G.ui.result(title, sub, good);
    if (good) this.G.audio.ok();
    else this.G.audio.thud(0.7, 0.5);
  }
  update(dt) {
    const G = this.G,
      pl = G.pl,
      near = (x, z, r) => Math.hypot(pl.x - x, pl.z - z) < r;
    if (this.over) return;
    if (this.cd > 0) {
      const a = Math.ceil(this.cd - 1);
      this.cd -= dt;
      if (!G.world.ready || G.world.vis !== G.world.want) this.cd = Math.max(this.cd, 3.99);
      const b = Math.ceil(this.cd - 1);
      if (a !== b) {
        G.ui.big(b > 0 ? b : t("go"));
        G.audio.beep(b > 0 ? 440 : 880, b > 0 ? 0.15 : 0.4, 0.4);
      }
      if (this.cd <= 1) this.cd = 0;
      return;
    }
    if (this.fare) {
      const f = this.fare;
      if (this.board > 0) {
        this.board -= dt;
        if (this.board <= 0) {
          if (f.st === 1) {
            const r = G.net.nearest(f.to.x, f.to.z, 600, (e) => G.R.cls[e] <= 7);
            f.dx = r.x;
            f.dz = r.z;
            this.nav(r.x, r.z);
            let l = 0;
            const p = this.route || [pl.x, pl.z, r.x, r.z];
            for (let i = 2; i < p.length; i += 2)
              l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
            f.len = l;
            f.max = f.left = l / 11 + 25;
            this.set(this.mark, r.x, r.z);
            G.ui.toast(t("drop"), nm(f.to));
          } else this.newFare();
        }
      } else if (f.st === 0 && near(f.x, f.z, 7) && Math.abs(pl.vf) < 1.5) {
        f.st = 1;
        this.board = 1.4;
        this.mark.visible = false;
        G.ui.toast(t("wait"), "");
        G.audio.beep(660, 0.12);
      } else if (f.st === 1) {
        f.left -= dt;
        if (near(f.dx, f.dz, 10) && Math.abs(pl.vf) < 2) {
          const k = Math.max(0, f.left) / f.max,
            pay = Math.round((500 + f.len * 0.16 * (f.left > 0 ? 1 + k : 0.5)) / 10) * 10;
          this.money += pay;
          localStorage.setItem("money", this.money);
          this.fares++;
          G.ui.toast(f.left > 0 ? t("done") : t("late"), `+${pay.toLocaleString("ru")} ₸`);
          G.audio.ok();
          f.st = 2;
          this.board = 1.6;
          this.mark.visible = false;
          this.nav(null);
        }
      }
    }
    if (this.cps) {
      this.time += dt;
      const c = this.cps[this.ci];
      if (near(c[0], c[1], 13)) {
        this.ci++;
        G.audio.beep(880, 0.12, 0.3, "triangle");
        if (this.ci >= this.cps.length) {
          const k = "race" + this.raceI + pl.key,
            b = +(localStorage.getItem(k) || 0),
            rec = !b || this.time < b;
          if (rec) localStorage.setItem(k, this.time);
          this.mark.visible = false;
          this.route = null;
          this.tgt = null;
          this.end(
            t("win"),
            `${fmt(this.time)}${rec ? " · " + t("newb") : " · " + t("best") + " " + fmt(b)}`,
            true,
          );
        } else this.showCp();
      }
    }
    if (G.mode === "chase") {
      this.left -= dt;
      this.more -= dt;
      if (this.more < 0 && G.cops.u.length < 5) {
        G.cops.spawn(pl);
        this.more = 22;
      }
      this.bust =
        G.copNear < 9.5 && Math.abs(pl.vf) < 2.5 && (pl.key !== "heli" || pl.alt < 3)
          ? this.bust + dt
          : Math.max(0, this.bust - dt);
      if (this.bust > 2.6) {
        this.end(t("bust"), fmt(this.total - this.left), false);
        G.cops.u.forEach((o) => (o.t = 99));
      } else if (this.left <= 0) {
        G.cops.clear();
        this.end(t("esc"), fmt(this.total), true);
      }
    }
    if (this.tgt && !this.cps) {
      this.rt -= dt;
      if (this.rt < 0) {
        this.rt = 3;
        if (this.off()) this.route = G.net.route(pl.x, pl.z, ...this.tgt);
      }
      if (!this.fare && near(...this.tgt, 22)) {
        G.ui.toast(t("arrived"), "");
        G.audio.ok();
        this.nav(null);
      }
    }
  }
  off() {
    if (!this.route) return true;
    const p = this.route,
      { x, z } = this.G.pl;
    for (let i = 0; i < p.length - 2; i += 2) {
      const ex = p[i + 2] - p[i],
        ez = p[i + 3] - p[i + 1],
        f = Math.min(
          1,
          Math.max(0, ((x - p[i]) * ex + (z - p[i + 1]) * ez) / (ex * ex + ez * ez || 1)),
        );
      if (Math.hypot(x - p[i] - ex * f, z - p[i + 1] - ez * f) < 35) {
        if (i > 0) this.route = p.slice(i);
        return false;
      }
    }
    return true;
  }
  status() {
    const G = this.G,
      pl = G.pl;
    if (this.cps)
      return {
        a: `${t("cp")} ${Math.min(this.ci + 1, this.cps.length)}/${this.cps.length}`,
        b: fmt(this.time),
      };
    if (this.fare) {
      const f = this.fare;
      return f.st === 1 && f.max
        ? { a: nm(f.to), b: fmt(Math.max(0, f.left)), p: Math.max(0, f.left / f.max) }
        : { a: t("pick"), b: `${Math.round(Math.hypot(f.x - pl.x, f.z - pl.z))} м` };
    }
    if (G.mode === "chase")
      return {
        a: `${t("esc")}: ${t("left")}`,
        b: fmt(Math.max(0, this.left)),
        p: 1 - Math.min(1, this.bust / 2.6),
        red: this.bust > 0.1,
      };
    return null;
  }
}
