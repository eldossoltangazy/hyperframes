import { X0, Z0, SIZE } from "./geo.js";
import { t, nm, lang, setLang } from "./i18n.js";
import { SPECS } from "./vehicles.js";
import { RACES } from "./modes.js";
const $ = (s) => document.querySelector(s),
  el = (h) => {
    const d = document.createElement("template");
    d.innerHTML = h.trim();
    return d.content.firstChild;
  },
  esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
const COL = [0xa80f16, 0xf1f1ee, 0x111215, 0x8d949b, 0x143a7c, 0x0f5a46, 0xe07a10, 0x5a2a7a],
  KEYS = ["sedan", "suv", "sport", "hatch", "bus", "moto", "horse", "heli"],
  WX = ["clear", "cloudy", "rain", "snow", "fog"];
export class UI {
  constructor({ touch, level }) {
    this.touch = touch;
    this.level = level;
    document.body.classList.toggle("touch", touch);
    setLang(lang);
    this.sel = "free";
    this.raceI = 0;
    this.static();
    this.mm = $("#mini").getContext("2d");
    this.last = "";
  }
  static() {
    $("#loadmsg").textContent = t("load");
    $("#tag").textContent = t("tag");
    $("#unit").textContent = t("kmh");
  }
  progress(p) {
    $("#bar i").style.transform = `scaleX(${p})`;
  }
  bind(G) {
    this.G = G;
    this.menu();
    this.touchPad();
    $("#bmap").onclick = () => this.openMap();
    $("#bpause").onclick = () => this.back();
    $("#mini").onclick = () => this.openMap();
    const mq = () => this.G.mode !== "menu" && this.resizeMini();
    addEventListener("resize", mq);
    this.resizeMini();
  }
  ready() {
    $("#load").classList.add("out");
    $("#menu").hidden = false;
    setTimeout(() => $("#load").remove(), 700);
  }
  resizeMini() {
    const c = $("#mini"),
      s = c.clientWidth || 180;
    c.width = c.height = Math.round(s * Math.min(2, devicePixelRatio));
  }
  // ---------- main menu
  menu() {
    const G = this.G,
      m = $("#menu");
    m.innerHTML = `<header><h1>Almaty Drive</h1><p>${t("tag")}</p></header><nav id="modes" role="radiogroup">${["free", "taxi", "race", "chase"].map((k) => `<button role="radio" aria-checked="${k === this.sel}" data-k="${k}"><b>${t(k)}</b><span>${t(k + "D")}</span></button>`).join("")}</nav><div id="races" ${this.sel === "race" ? "" : "hidden"}>${RACES.map((r, i) => `<button data-i="${i}" aria-pressed="${i === this.raceI}">${esc(nm(r))}</button>`).join("")}</div><div id="veh"></div><footer><button class="go" id="go">${t("go")}</button><button class="ghost" id="mset">${t("set")}</button></footer><small>${t("src")}</small>`;
    m.querySelectorAll("#modes button").forEach(
      (b) =>
        (b.onclick = () => {
          this.sel = b.dataset.k;
          this.menu();
        }),
    );
    m.querySelectorAll("#races button").forEach(
      (b) =>
        (b.onclick = () => {
          this.raceI = +b.dataset.i;
          this.menu();
        }),
    );
    this.garage($("#veh"));
    $("#mset").onclick = () => this.settings();
    $("#go").onclick = () => {
      G.audio.init();
      m.hidden = true;
      $("#hud").hidden = false;
      this.resizeMini();
      G.modes.start(this.sel, this.raceI);
      if (!this.touch) this.toast(t(this.sel), G.key === "heli" ? t("ctlh") : t("ctl"), 7);
      const d = document.documentElement;
      if (this.touch && d.requestFullscreen)
        d.requestFullscreen()
          .then(() => screen.orientation?.lock?.("landscape"))
          .catch(() => {});
    };
  }
  garage(root) {
    const G = this.G,
      tx = this.sel === "taxi" && G.mode === "menu";
    root.innerHTML = tx
      ? ""
      : `<div class="row">${KEYS.map((k) => `<button data-v="${k}" aria-pressed="${G.key === k}">${SPECS[k].name[lang === "kk" ? 0 : 1]}</button>`).join("")}</div><div class="cols" ${G.key === "horse" ? "hidden" : ""}>${COL.map((c) => `<button data-c="${c}" aria-label="${t("color")}" aria-pressed="${G.color === c}" style="--c:#${c.toString(16).padStart(6, "0")}"></button>`).join("")}</div>`;
    if (G.mode === "menu") G.vehicle(G.key, G.color, tx ? 1 : 0);
    root.querySelectorAll("[data-v]").forEach(
      (b) =>
        (b.onclick = () => {
          G.vehicle(b.dataset.v, G.color, 0);
          this.garage(root);
        }),
    );
    root.querySelectorAll("[data-c]").forEach(
      (b) =>
        (b.onclick = () => {
          G.vehicle(G.key, +b.dataset.c, 0);
          this.garage(root);
        }),
    );
  }
  // ---------- sheets
  sheet(title, body) {
    this.close();
    const s = el(
      `<div class="sheet"><div class="card"><div class="hd"><h2>${title}</h2><button class="x" aria-label="×">×</button></div><div class="bd"></div></div></div>`,
    );
    s.querySelector(".bd").append(...[].concat(body));
    s.querySelector(".x").onclick = () => this.back();
    document.body.append(s);
    this.sh = s;
    if (this.G.mode !== "menu") this.G.paused = true;
    return s;
  }
  close() {
    this.sh?.remove();
    this.sh = null;
    $("#mapv").hidden = true;
    this.G.paused = false;
    this.mapOpen = false;
  }
  back() {
    if (this.G.modes.over) return;
    if (this.sh || this.mapOpen) return this.close();
    if (this.G.mode !== "menu") this.pause();
  }
  toMenu() {
    const G = this.G;
    this.close();
    G.modes.stop();
    G.mode = "menu";
    G.vehicle();
    G.cops.clear();
    $("#hud").hidden = true;
    $("#menu").hidden = false;
    this.menu();
  }
  pause() {
    const G = this.G,
      b = el(
        `<div class="list"><button data-a="r" class="go">${t("resume")}</button><button data-a="m">${t("map")}</button>${G.mode === "free" || G.mode === "chase" ? `<button data-a="g">${t("garage")}</button>` : ""}<button data-a="s">${t("set")}</button><button data-a="a">${t("again")}</button><button data-a="q">${t("menu")}</button><p class="hint">${this.touch ? "" : t("ctl") + "<br>" + t("ctlh")}</p></div>`,
      );
    b.onclick = (e) => {
      const a = e.target.dataset.a;
      if (!a) return;
      if (a === "r") this.close();
      if (a === "m") this.openMap();
      if (a === "g") this.openGarage();
      if (a === "s") this.settings();
      if (a === "a") {
        this.close();
        G.modes.start(G.mode, G.modes.raceI);
      }
      if (a === "q") this.toMenu();
    };
    this.sheet("Almaty Drive", b);
  }
  openGarage() {
    if (this.G.mode === "taxi" || this.G.mode === "race") return;
    const d = el(`<div></div>`);
    this.sheet(t("garage"), d);
    this.garage(d);
  }
  settings() {
    const G = this.G,
      seg = (n, o, v) =>
        `<div class="seg" data-n="${n}">${o.map(([k, l]) => `<button data-v="${k}" aria-pressed="${String(k) === String(v)}">${l}</button>`).join("")}</div>`,
      d = el(
        `<div class="set"><label>${t("time")} <output>${this.clock()}</output></label><input type="range" min="0" max="23.9" step="0.1" value="${G.sky.hour}"><label>${t("flow")}</label>${seg(
          "flow",
          [
            [0, t("off")],
            [1, "1×"],
            [4, "4×"],
          ],
          G.flow,
        )}<label>${t("wx")}</label>${seg(
          "wx",
          WX.map((w) => [w, t(w)]),
          G.sky.weather,
        )}<label>${t("gfx")}</label>${seg(
          "gfx",
          ["low", "medium", "high", "ultra"].map((w) => [w, t(w)]),
          localStorage.getItem("gfx") || this.level,
        )}<p class="hint">${t("restart")}</p><label>${t("sound")}</label>${seg(
          "snd",
          [
            [1, t("on")],
            [0, t("off")],
          ],
          G.audio.on ? 1 : 0,
        )}<label>${t("lang")}</label>${seg(
          "lang",
          [
            ["kk", "Қазақша"],
            ["ru", "Русский"],
          ],
          lang,
        )}</div>`,
      );
    d.querySelector("input").oninput = (e) => {
      G.sky.hour = +e.target.value;
      d.querySelector("output").textContent = this.clock();
    };
    d.onclick = (e) => {
      const b = e.target.closest(".seg button");
      if (!b) return;
      const n = b.parentNode.dataset.n,
        v = b.dataset.v;
      b.parentNode
        .querySelectorAll("button")
        .forEach((o) => o.setAttribute("aria-pressed", o === b));
      if (n === "flow") {
        G.flow = +v;
        localStorage.setItem("flow", v);
      }
      if (n === "wx") G.sky.weather = v;
      if (n === "gfx") localStorage.setItem("gfx", v);
      if (n === "snd") G.audio.set(v === "1");
      if (n === "lang") {
        setLang(v);
        this.static();
        if (G.mode === "menu") this.menu();
        this.settings();
      }
    };
    this.sheet(t("set"), d);
  }
  clock() {
    const h = this.G.sky.hour;
    return `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;
  }
  result(a, b, good) {
    const G = this.G,
      d = el(
        `<div class="list"><p class="res">${esc(b)}</p><button class="go" data-a="a">${t("again")}</button><button data-a="q">${t("menu")}</button></div>`,
      );
    this.sheet(esc(a), d);
    this.sh.classList.add(good ? "good" : "bad");
    this.sh.querySelector(".x").hidden = true;
    d.onclick = (e) => {
      const k = e.target.dataset.a;
      if (k === "a") {
        this.close();
        G.modes.start(G.mode, G.modes.raceI);
      }
      if (k === "q") this.toMenu();
    };
  }
  toast(a, b = "", s = 3.6) {
    const o = $("#toast");
    o.innerHTML = `<b>${esc(a)}</b>${b ? `<span>${esc(b)}</span>` : ""}`;
    o.classList.add("on");
    clearTimeout(this.tt);
    this.tt = setTimeout(() => o.classList.remove("on"), s * 1000);
  }
  big(x) {
    const o = $("#big");
    o.textContent = x;
    o.classList.remove("pop");
    void o.offsetWidth;
    o.classList.add("pop");
  }
  // ---------- full map
  openMap() {
    this.close();
    const G = this.G,
      v = $("#mapv"),
      c = $("#mapc");
    v.hidden = false;
    this.mapOpen = true;
    G.paused = true;
    this.pickP = null;
    $("#mapt").textContent = t("map");
    $("#mapx").onclick = () => this.back();
    $("#maph").textContent = t("pick2");
    const list = $("#mapl");
    list.innerHTML = G.places
      .map((p, i) => `<button data-i="${i}">${esc(nm(p))}</button>`)
      .join("");
    const free = G.mode === "free",
      act = $("#mapa");
    act.innerHTML = "";
    const V = (this.V = { x: G.pl.x, z: G.pl.z, k: 0.11 }),
      sz = () => {
        c.width = c.clientWidth * devicePixelRatio;
        c.height = c.clientHeight * devicePixelRatio;
        this.drawMap();
      };
    const pick = (x, z, name) => {
      this.pickP = [x, z];
      $("#maph").textContent =
        (name || this.street(x, z) || t("offroad")) +
        " · " +
        (Math.hypot(x - G.pl.x, z - G.pl.z) / 1000).toFixed(1) +
        " " +
        t("dist");
      act.innerHTML = `${free ? `<button class="go" data-a="n">${t("route")}</button><button data-a="t">${t("tele")}</button>` : ""}`;
      this.drawMap();
    };
    if (free && G.modes.tgt) act.innerHTML = `<button data-a="c">${t("clearR")}</button>`;
    act.onclick = (e) => {
      const a = e.target.dataset.a,
        [x, z] = this.pickP || [];
      if (a === "c") {
        G.modes.nav(null);
        act.innerHTML = "";
        this.drawMap();
      }
      if (a === "n") {
        if (G.modes.nav(x, z)) {
          G.modes.set(G.modes.dest, x, z);
          this.close();
        } else $("#maph").textContent = t("noroad");
      }
      if (a === "t") {
        this.close();
        G.put(x, z);
        this.toast(this.street(G.pl.x, G.pl.z) || t("arrived"));
      }
    };
    list.onclick = (e) => {
      const p = G.places[e.target.dataset.i];
      if (!p) return;
      V.x = p.x;
      V.z = p.z;
      V.k = Math.max(V.k, 0.18);
      pick(p.x, p.z, nm(p));
    };
    const ps = new Map();
    let mv = 0,
      pd = 0;
    const w = (e) => {
      const r = c.getBoundingClientRect();
      return [
        V.x + (e.clientX - r.left - r.width / 2) / V.k,
        V.z + (e.clientY - r.top - r.height / 2) / V.k,
      ];
    };
    const zoom = (f, e) => {
      const a = w(e);
      V.k = Math.min(1.6, Math.max(0.018, V.k * f));
      const b = w(e);
      V.x += a[0] - b[0];
      V.z += a[1] - b[1];
      this.drawMap();
    };
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId);
      ps.set(e.pointerId, [e.clientX, e.clientY]);
      mv = 0;
      pd = 0;
    };
    c.onpointermove = (e) => {
      const o = ps.get(e.pointerId);
      if (!o) return;
      if (ps.size === 1) {
        const dx = e.clientX - o[0],
          dy = e.clientY - o[1];
        mv += Math.abs(dx) + Math.abs(dy);
        V.x -= dx / V.k;
        V.z -= dy / V.k;
      }
      ps.set(e.pointerId, [e.clientX, e.clientY]);
      if (ps.size === 2) {
        const [a, b] = [...ps.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pd) zoom(d / pd, { clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 });
        pd = d;
        mv = 99;
      }
      this.drawMap();
    };
    c.onpointerup = c.onpointercancel = (e) => {
      ps.delete(e.pointerId);
      pd = 0;
      if (mv < 8 && e.type === "pointerup") {
        const [x, z] = w(e),
          n = G.places.find((p) => Math.hypot(p.x - x, p.z - z) * V.k < 16);
        if (n) pick(n.x, n.z, nm(n));
        else pick(x, z);
      }
    };
    c.onwheel = (e) => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.18 : 0.85, e);
    };
    sz();
  }
  drawMap() {
    const G = this.G,
      c = $("#mapc"),
      g = c.getContext("2d"),
      V = this.V,
      d = devicePixelRatio,
      W = c.width,
      H = c.height,
      k = V.k * d,
      im = G.map,
      X = (x) => (x - V.x) * k + W / 2,
      Y = (z) => (z - V.z) * k + H / 2;
    g.fillStyle = "#10161b";
    g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = "high";
    g.drawImage(im, X(X0), Y(Z0), SIZE * k, SIZE * k);
    this.line(g, X, Y, 5 * d);
    g.font = `600 ${12 * d}px system-ui`;
    g.textBaseline = "middle";
    for (const p of G.places) {
      const x = X(p.x),
        y = Y(p.z);
      if (x < -50 || y < 0 || x > W || y > H) continue;
      g.beginPath();
      g.arc(x, y, 5 * d, 0, 7);
      g.fillStyle = "#ffcf4a";
      g.fill();
      g.lineWidth = 2 * d;
      g.strokeStyle = "#10161b";
      g.stroke();
      if (V.k > 0.05) {
        g.lineWidth = 4 * d;
        g.strokeText(nm(p), x + 10 * d, y);
        g.fillStyle = "#fff";
        g.fillText(nm(p), x + 10 * d, y);
      }
    }
    if (this.pickP) {
      g.beginPath();
      g.arc(X(this.pickP[0]), Y(this.pickP[1]), 9 * d, 0, 7);
      g.lineWidth = 4 * d;
      g.strokeStyle = "#ff5a45";
      g.stroke();
    }
    this.arrow(g, X(G.pl.x), Y(G.pl.z), Math.PI - G.pl.h, 11 * d);
  }
  line(g, X, Y, w) {
    const r = this.G.modes.route;
    if (!r) return;
    g.beginPath();
    for (let i = 0; i < r.length; i += 2)
      if (i) g.lineTo(X(r[i]), Y(r[i + 1]));
      else g.moveTo(X(r[i]), Y(r[i + 1]));
    g.lineJoin = g.lineCap = "round";
    g.lineWidth = w;
    g.strokeStyle = "#21c7e8";
    g.stroke();
  }
  arrow(g, x, y, a, s) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, -s);
    g.lineTo(s * 0.72, s * 0.8);
    g.lineTo(0, s * 0.4);
    g.lineTo(-s * 0.72, s * 0.8);
    g.closePath();
    g.fillStyle = "#fff";
    g.strokeStyle = "#0c1216";
    g.lineWidth = s * 0.25;
    g.stroke();
    g.fill();
    g.restore();
  }
  street(x, z) {
    const G = this.G,
      n = G.net.nearest(x, z, 60, (e) => G.R.nm[e] > 0 && G.R.cls[e] < 9);
    const s = n ? nm(G.names[G.R.nm[n.e]]) : "";
    return s && s[0].toUpperCase() + s.slice(1);
  }
  // ---------- hud
  frame(dt) {
    const G = this.G;
    if (!G || G.mode === "menu") return;
    const pl = G.pl,
      kmh = Math.round(Math.abs(pl.vf) * 3.6);
    if (kmh !== this.kv) {
      this.kv = kmh;
      $("#spd").textContent = kmh;
      $("#arc").style.strokeDashoffset = 220 * (1 - Math.min(1, kmh / (pl.s.top * 3.6)));
    }
    this.ft = (this.ft || 0) + dt;
    if (this.ft < 0.05) return;
    this.ft = 0;
    this.sl = (this.sl || 0) + 1;
    if (this.sl % 8 === 0) {
      const s = this.street(pl.x, pl.z);
      if (s && s !== this.last) {
        this.last = s;
        $("#street").textContent = s;
      }
      $("#clk").textContent = this.clock() + (pl.key === "heli" ? ` · ${Math.round(pl.y)} м` : "");
      $("#cash").textContent = G.mode === "taxi" ? G.modes.money.toLocaleString("ru") + " ₸" : "";
      const p = G.places.find((p) => Math.hypot(p.x - pl.x, p.z - pl.z) < 170);
      if (p !== this.pp) {
        this.pp = p;
        if (p && G.mode === "free") this.toast(nm(p));
      }
    }
    const s = G.modes.status(),
      o = $("#obj");
    o.hidden = !s;
    if (s) {
      $("#obja").textContent = s.a;
      $("#objb").textContent = s.b;
      const b = $("#objp");
      b.hidden = s.p == null;
      if (s.p != null) b.firstChild.style.transform = `scaleX(${s.p})`;
      o.classList.toggle("red", !!s.red);
    }
    // minimap, heading up
    const c = this.mm,
      W = c.canvas.width,
      k = W / (pl.key === "heli" ? 1100 : 420 + kmh * 2.2),
      sc = G.map.width / SIZE,
      r = W / k;
    c.save();
    c.clearRect(0, 0, W, W);
    c.beginPath();
    c.arc(W / 2, W / 2, W / 2, 0, 7);
    c.clip();
    c.fillStyle = "#182026";
    c.fillRect(0, 0, W, W);
    c.translate(W / 2, W * 0.62);
    c.rotate(pl.h - Math.PI);
    const X = (x) => (x - pl.x) * k,
      Y = (z) => (z - pl.z) * k,
      hw = r * 1.1,
      sx = (pl.x - hw - X0) * sc,
      sy = (pl.z - hw - Z0) * sc;
    if (hw > 900)
      c.drawImage(
        G.map,
        sx,
        sy,
        hw * 2 * sc,
        hw * 2 * sc,
        -hw * k,
        -hw * k,
        hw * 2 * k,
        hw * 2 * k,
      );
    else {
      const L = this.local(pl.x, pl.z);
      c.drawImage(L.c, X(L.x), Y(L.z), 2048 * k, 2048 * k);
    }
    this.line(c, X, Y, W * 0.035);
    const dot = (x, z, cl, s) => {
      let a = X(x),
        b = Y(z);
      const l = Math.hypot(a, b),
        m = W * 0.36;
      if (l > m) {
        a *= m / l;
        b *= m / l;
      }
      c.beginPath();
      c.arc(a, b, W * s, 0, 7);
      c.fillStyle = cl;
      c.fill();
    };
    for (const q of G.cops.u) dot(q.b.x, q.b.z, "#ff3b3b", 0.03);
    if (G.modes.tgt) dot(G.modes.tgt[0], G.modes.tgt[1], "#ffcf4a", 0.04);
    c.restore();
    this.arrow(c, W / 2, W * 0.62, 0, W * 0.05);
  }
  // crisp vector tile for the minimap, redrawn when the player nears its edge
  local(x, z) {
    const G = this.G,
      n = G.world.chunks.size;
    let L = this.lc;
    if (L && Math.hypot(x - L.x - 1024, z - L.z - 1024) < 260 && (L.n === n || this.sl % 100))
      return L;
    if (!L) {
      const c = document.createElement("canvas");
      c.width = c.height = 1536;
      L = this.lc = { c };
    }
    const g = L.c.getContext("2d"),
      N = G.net,
      R = G.R,
      k = 0.75;
    L.x = Math.round(x) - 1024;
    L.z = Math.round(z) - 1024;
    L.n = n;
    const sc = G.map.width / SIZE;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(G.map, (L.x - X0) * sc, (L.z - Z0) * sc, 2048 * sc, 2048 * sc, 0, 0, 1536, 1536);
    g.fillStyle = "rgba(20,28,32,.62)";
    g.fillRect(0, 0, 1536, 1536);
    g.setTransform(k, 0, 0, k, -L.x * k, -L.z * k);
    g.fillStyle = "#3a464c";
    g.beginPath();
    for (const h of G.world.chunks.values())
      if (!h.lod && h.bld)
        for (const p of h.bld.polys) {
          g.moveTo(h.ox + p[0], h.oz + p[1]);
          for (let i = 2; i < p.length; i += 2) g.lineTo(h.ox + p[i], h.oz + p[i + 1]);
          g.closePath();
        }
    g.fill();
    const seen = new Set(),
      by = [[], [], []];
    for (let j = Math.floor((L.z - Z0) / 64); j <= (L.z - Z0) / 64 + 32; j++)
      for (let i = Math.floor((L.x - X0) / 64); i <= (L.x - X0) / 64 + 32; i++) {
        if (i < 0 || j < 0 || i >= 512 || j >= 512) continue;
        const c = j * 512 + i;
        for (let q = N.c[c]; q < N.c[c + 1]; q++) {
          const e = N.se[q];
          if (!seen.has(e)) {
            seen.add(e);
            by[R.cls[e] <= 2 ? 2 : R.cls[e] <= 4 ? 1 : 0].push(e);
          }
        }
      }
    g.lineCap = g.lineJoin = "round";
    by.forEach((a, t) => {
      for (const e of a) {
        g.beginPath();
        for (let p = R.st[e]; p < R.st[e + 1]; p++)
          g.lineTo(R.pt[2 * p] / 10, R.pt[2 * p + 1] / 10);
        g.lineWidth = Math.max(5, R.wd[e] / 10 + 1);
        g.strokeStyle = ["#7d898e", "#c9d0d0", "#f0cd78"][t];
        g.stroke();
      }
    });
    return L;
  }
  touchPad() {
    const I = this.G.tI,
      hold = (id, on, off) => {
        const b = $(id);
        const u = (e) => {
          e.preventDefault();
          b.classList.remove("dn");
          off();
        };
        b.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          b.setPointerCapture(e.pointerId);
          b.classList.add("dn");
          on();
        });
        b.addEventListener("pointerup", u);
        b.addEventListener("pointercancel", u);
      };
    hold(
      "#tg",
      () => (I.g = 1),
      () => (I.g = 0),
    );
    hold(
      "#tb",
      () => (I.b = 1),
      () => (I.b = 0),
    );
    hold(
      "#th",
      () => {
        I.hb = 1;
        I.up = 1;
      },
      () => {
        I.hb = 0;
        I.up = 0;
      },
    );
    hold(
      "#td",
      () => (I.dn = 1),
      () => (I.dn = 0),
    );
    hold(
      "#tc",
      () => this.G.press("KeyC"),
      () => {},
    );
    hold(
      "#tr",
      () => this.G.press("KeyR"),
      () => {},
    );
    hold(
      "#tn",
      () => this.G.press("KeyH"),
      () => {},
    );
    const s = $("#ts"),
      kn = s.firstElementChild;
    let id = null,
      x0 = 0;
    const mv = (e) => {
      if (e.pointerId !== id) return;
      const w = s.clientWidth * 0.36,
        d = Math.max(-1, Math.min(1, (e.clientX - x0) / w));
      I.x = Math.sign(d) * Math.pow(Math.abs(d), 1.35);
      kn.style.transform = `translate(calc(-50% + ${d * w}px), -50%)`;
    };
    s.addEventListener("pointerdown", (e) => {
      id = e.pointerId;
      s.setPointerCapture(id);
      const r = s.getBoundingClientRect();
      x0 = r.left + r.width / 2;
      mv(e);
    });
    s.addEventListener("pointermove", mv);
    const u = () => {
      id = null;
      I.x = 0;
      kn.style.transform = "";
    };
    s.addEventListener("pointerup", u);
    s.addEventListener("pointercancel", u);
  }
}
