import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Terrain, Roads, X0, Z0, SIZE, ll } from "./geo.js";
import { U, makeTextures } from "./materials.js";
import { Sky } from "./sky.js";
import { World, MaskTiles } from "./world.js";
import { Landmarks, PLACES } from "./landmarks.js";
import { Net } from "./net.js";
import { Body } from "./physics.js";
import { Vehicle, loadCar } from "./vehicles.js";
import { People } from "./people.js";
import { Traffic, Police } from "./traffic.js";
import { Audio } from "./audio.js";
import { UI } from "./ui.js";
import { Modes } from "./modes.js";
import { t } from "./i18n.js";

const touch =
    matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).has("touch"),
  $ = (s) => document.querySelector(s);
const Q = {
  low: {
    near: 1,
    far: 3,
    px: 0.8,
    shadow: 0,
    treeHi: 40,
    small: 260,
    traffic: 14,
    people: 14,
    trafficR: 320,
    mid: 8,
    farDem: 4,
    workers: 1,
    post: false,
    tex: 2048,
    phys: false,
  },
  medium: {
    near: 1,
    far: 5,
    px: 1,
    shadow: 1024,
    shadowR: 70,
    treeHi: 60,
    small: 380,
    traffic: 24,
    people: 26,
    trafficR: 400,
    mid: 4,
    farDem: 2,
    workers: 1,
    post: false,
    tex: 2048,
    phys: false,
  },
  high: {
    near: 2,
    far: 7,
    px: 1.25,
    shadow: 2048,
    shadowR: 130,
    treeHi: 130,
    small: 600,
    traffic: 60,
    people: 60,
    trafficR: 520,
    mid: 2,
    farDem: 1,
    workers: 2,
    post: true,
    tex: 4096,
    phys: true,
  },
  ultra: {
    near: 3,
    far: 9,
    px: 2,
    shadow: 4096,
    shadowR: 190,
    treeHi: 230,
    small: 900,
    traffic: 90,
    people: 90,
    trafficR: 650,
    mid: 2,
    farDem: 1,
    workers: 2,
    post: true,
    tex: 4096,
    phys: true,
    carsHi: true,
  },
};
const qs = new URLSearchParams(location.search),
  level = qs.get("q") || localStorage.getItem("gfx") || (touch ? "medium" : "high"),
  q = Q[level] || Q.high,
  base = "data/";

async function boot() {
  const ui = new UI({ touch, level });
  window.__ui = ui;
  const bin = (n) =>
    fetch(base + n).then((r) => {
      if (!r.ok) throw new Error(n + " " + r.status);
      return r.arrayBuffer();
    });
  let done = 0;
  const tick = (p) => p.then((v) => (ui.progress((++done / 10) * 0.55), v));
  const img = (n, s) =>
    fetch(base + n)
      .then((r) => r.blob())
      .then((b) =>
        createImageBitmap(b, {
          imageOrientation: "flipY",
          ...(s < 4096 ? { resizeWidth: s, resizeHeight: s, resizeQuality: "high" } : {}),
        }),
      );
  const [dem, farB, roads, mask, names, near, far, map, bld, prp, wjs] = await Promise.all([
    tick(bin("dem.bin")),
    tick(bin("far.bin")),
    tick(bin("roads.bin")),
    tick(bin("mask.bin")),
    tick(fetch(base + "names.json").then((r) => r.json())),
    tick(img("near.jpg", q.tex)),
    tick(img("far.jpg", q.tex)),
    tick(
      fetch(base + "map.jpg")
        .then((r) => r.blob())
        .then((b) => createImageBitmap(b, touch ? { resizeWidth: 2048, resizeHeight: 2048 } : {})),
    ),
    tick(bin("buildings.bin")),
    tick(bin("props.bin")),
    fetch("worker.js").then((r) => r.blob()),
    loadCar("car.glb").catch((e) => console.warn("car model", e)),
  ]);
  const renderer = new THREE.WebGLRenderer({
    canvas: $("#gl"),
    antialias: !q.post,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(60, 1, 0.3, 70000);
  makeTextures();
  const mkT = (i) => {
    const x = new THREE.Texture(i);
    x.flipY = false;
    x.colorSpace = THREE.SRGBColorSpace;
    x.anisotropy = 8;
    x.needsUpdate = true;
    return x;
  };
  U.tNear.value = mkT(near);
  U.tFar.value = mkT(far);
  const T = new Terrain(dem),
    R = new Roads(roads),
    net = new Net(R, T),
    sky = new Sky(renderer, scene, q),
    world = new World({
      renderer,
      scene,
      terrain: T,
      mask: new MaskTiles(mask),
      q: { ...q, farBuf: new Uint16Array(farB) },
      data: [dem, roads, bld, prp],
      src: URL.createObjectURL(new Blob([wjs], { type: "text/javascript" })),
    });
  const lm = new Landmarks(scene, T, world),
    audio = new Audio();
  let composer = null;
  if (q.post) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, cam));
    composer.addPass(
      (composer.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.6, 1.0)),
    );
    composer.addPass(new OutputPass());
  }
  let pr = Math.min(devicePixelRatio || 1, q.px);
  const size = () => {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(pr);
    composer?.setSize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  addEventListener("resize", size);
  size();
  const head = new THREE.SpotLight(0xfff0d8, 0, 110, 0.6, 0.8, 1.35),
    headT = new THREE.Object3D();
  head.target = headT;
  scene.add(head, headT);
  const G = (window.__g = {
    THREE,
    renderer,
    scene,
    cam,
    T,
    R,
    net,
    sky,
    world,
    lm,
    audio,
    ui,
    q,
    names,
    map,
    places: PLACES,
    U,
    touch,
    mode: "menu",
    camMode: 0,
    lights: 0,
    flow: +(localStorage.getItem("flow") ?? 1),
    paused: false,
    t: 0,
  });
  const pl = (G.pl = new Body("sedan", net, world));
  G.key = localStorage.getItem("veh") || "sport";
  G.color = +(localStorage.getItem("col") || 0xa80f16);
  G.vehicle = (key = G.key, color = G.color, kit = G.mode === "taxi" ? 1 : 0) => {
    if (G.v) scene.remove(G.v.root);
    G.key = key;
    G.color = color;
    if (kit === 1) {
      key = "sedan";
      color = 0xf0bd12;
    }
    pl.set(key);
    G.v = new Vehicle(key, color, { physical: q.phys, kit });
    scene.add(G.v.root);
    localStorage.setItem("veh", G.key);
    localStorage.setItem("col", G.color);
    document.body.classList.toggle("heli", key === "heli");
    if (key !== "heli") pl.y = net.ground(pl.x, pl.z, pl.y + 1, pl.g).y;
  };
  // put the player on the right-hand side of the nearest street
  G.put = (x, z, face) => {
    const r = net.nearest(x, z, 1500, (e) => R.cls[e] <= 7 && !(R.fl[e] & 4)) || {
      x,
      z,
      dx: 0,
      dz: 1,
      w: 0,
      e: 0,
    };
    let s = 1;
    if (!(R.fl[r.e] & 1) && face && face[0] * r.dx + face[1] * r.dz < 0) s = -1;
    const o = r.w ? (R.fl[r.e] & 1 ? 0 : r.w * 0.25) : 0;
    pl.place(r.x - r.dz * o * s, r.z + r.dx * o * s, Math.atan2(r.dx * s, r.dz * s));
    camS.init = false;
    if (G.traf) G.traf.cars = G.traf.cars.filter((c) => Math.hypot(c.x - pl.x, c.z - pl.z) > 30);
    world.update(pl.x, pl.z);
    return r;
  };
  const camS = {
    p: new THREE.Vector3(),
    l: new THREE.Vector3(),
    init: false,
    yaw: 0,
    pit: 0,
    idle: 0,
  };
  G.camS = camS;
  const st = ll(43.2391, 76.9436);
  G.put(st[0], st[1], [1, 0]);
  G.vehicle();
  world.onUp = (sig) => {
    G.traf = new Traffic(scene, net, sig, q);
    G.traf.honk = (c) => {
      const d = Math.hypot(c.x - pl.x, c.z - pl.z);
      if (d < 60) audio.horn(0.1 * (1 - d / 70), 0.35, 0.85 + c.lr * 0.3);
    };
  };
  G.cops = new Police(scene, net, world, Body);
  G.people = new People(scene, net, q.people);
  G.modes = new Modes(G);
  ui.bind(G);

  // rain and snow: a box of particles that wraps around the camera
  const PN = q.post ? 5000 : 2200,
    pg = new THREE.BufferGeometry(),
    pa = new Float32Array(PN * 6),
    ps = new Float32Array(PN * 2);
  for (let i = 0; i < PN; i++) {
    const a = [Math.random(), Math.random(), Math.random()];
    pa.set(a, 6 * i);
    pa.set(a, 6 * i + 3);
    ps[2 * i + 1] = 1;
  }
  pg.setAttribute("position", new THREE.BufferAttribute(pa, 3));
  pg.setAttribute("e", new THREE.BufferAttribute(ps, 1));
  const pu = {
      uC: { value: cam.position },
      uT: U.uTime,
      uSn: { value: 0 },
      uA: { value: 0 },
      uV: { value: new THREE.Vector3() },
      uN: U.uNight,
    },
    pm = new THREE.ShaderMaterial({
      uniforms: pu,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float e; uniform vec3 uC, uV; uniform float uT, uSn; varying float a; void main(){ vec3 B = vec3(44., 26., 44.); float sp = mix(17., 1.7, uSn); vec3 p = position * B; p.y -= uT * sp * (.8 + .4 * position.x); p.x += uSn * sin(uT * .9 + position.z * 40.) * 1.2 + uT * 1.2; p = mod(p - uC, B) - B * .5 + uC; p += e * mix(vec3(.05, .55, 0.) + uV * .012, vec3(.03, .035, .0), uSn); a = 1. - length(p - uC) / 24.; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying float a; uniform float uA, uSn, uN; void main(){ gl_FragColor = vec4(mix(vec3(.62, .68, .76), vec3(.95), uSn) * (1. - uN * .55), max(a, 0.) * uA * mix(.3, .95, uSn)); }`,
    }),
    rain = new THREE.LineSegments(pg, pm);
  rain.frustumCulled = false;
  rain.renderOrder = 20;
  scene.add(rain);
  // tyre marks and smoke
  const SK = 600,
    sg = new THREE.BufferGeometry(),
    sa = new Float32Array(SK * 12),
    si = [];
  for (let i = 0; i < SK; i++)
    si.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 2, 4 * i + 1, 4 * i + 3);
  sg.setAttribute("position", new THREE.BufferAttribute(sa, 3));
  sg.setIndex(si);
  const skid = new THREE.Mesh(
    sg,
    new THREE.MeshBasicMaterial({
      color: 0x08080a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -40,
    }),
  );
  skid.frustumCulled = false;
  skid.renderOrder = 6;
  scene.add(skid);
  let sn = 0;
  const last = [null, null];
  const blob = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const g = c.getContext("2d"),
          d = g.createImageData(64, 64);
        for (let i = 0; i < 4096; i++) {
          const x = Math.abs((i % 64) - 31.5) / 32,
            y = Math.abs(Math.floor(i / 64) - 31.5) / 32,
            a = Math.max(0, 1 - Math.pow(x, 5)) * Math.max(0, 1 - Math.pow(y, 7));
          d.data[4 * i + 3] = 255 * Math.pow(a, 1.6);
        }
        g.putImageData(d, 0, 0);
        return new THREE.CanvasTexture(c);
      })(),
      color: 0,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -50,
    }),
    120,
  );
  blob.frustumCulled = false;
  blob.renderOrder = 7;
  scene.add(blob);
  const bE = new THREE.Euler(),
    bQ = new THREE.Quaternion(),
    bM = new THREE.Matrix4(),
    bP = new THREE.Vector3(),
    bS = new THREE.Vector3();
  const blobs = () => {
    let n = 0;
    const add = (x, y, z, h, p, r, w, l) => {
      if (n < 120)
        blob.setMatrixAt(
          n++,
          bM.compose(
            bP.set(x, y + 0.03, z),
            bQ.setFromEuler(bE.set(p, h, r, "YXZ")),
            bS.set(w * 1.22, 1, l * 1.08),
          ),
        );
    };
    if (pl.key !== "heli" && !pl.air)
      add(pl.x, pl.y, pl.z, pl.h, pl.pitch, pl.roll, pl.s.W, pl.s.L);
    for (const c of G.traf?.cars || [])
      add(c.x, c.y, c.z, c.h, c.p || 0, 0, c.L > 8 ? 2.5 : 1.85, c.L);
    for (const o of G.cops.u) add(o.b.x, o.b.y, o.b.z, o.b.h, o.b.pitch, o.b.roll, 1.85, 4.85);
    blob.count = n;
    blob.instanceMatrix.needsUpdate = true;
  };
  const SM = 70,
    smk = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: world.poolM.map,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        color: 0xd8d8d8,
      }),
      SM,
    ),
    sp = Array.from({ length: SM }, () => ({ t: 9, x: 0, y: 0, z: 0 }));
  smk.frustumCulled = false;
  smk.renderOrder = 15;
  scene.add(smk);
  let sk = 0;

  // ---------- input
  const keys = {},
    tI = (G.tI = { l: 0, r: 0, g: 0, b: 0, hb: 0, x: 0 });
  const press = (c) => {
    if (c === "Escape") return ui.back();
    if (G.mode === "menu" || G.paused) return;
    if (c === "KeyC") G.camMode = (G.camMode + 1) % 4;
    if (c === "KeyM") ui.openMap();
    if (c === "KeyL") G.lights = (G.lights + 1) % 3;
    if (c === "KeyH") audio.horn();
    if (c === "KeyR") {
      G.put(pl.x, pl.z, [Math.sin(pl.h), Math.cos(pl.h)]);
      pl.y = net.ground(pl.x, pl.z, 1e9, pl.g).y;
    }
    if (c === "KeyT") {
      sky.hour = (sky.hour + 1.5) % 24;
    }
    if (c === "KeyV") ui.openGarage();
  };
  G.press = press;
  addEventListener("keydown", (e) => {
    if (!e.repeat) {
      keys[e.code] = 1;
      press(e.code);
    }
    if (/Arrow|Space|Tab/.test(e.code)) e.preventDefault();
  });
  addEventListener("keyup", (e) => (keys[e.code] = 0));
  addEventListener("blur", () => {
    for (const k in keys) keys[k] = 0;
  });
  const cv = $("#gl");
  let drag = null;
  cv.addEventListener("pointerdown", (e) => {
    drag = [e.clientX, e.clientY, e.pointerId];
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag[2]) return;
    camS.yaw -= (e.clientX - drag[0]) * 0.006;
    camS.pit = Math.max(-0.25, Math.min(0.9, camS.pit + (e.clientY - drag[1]) * 0.004));
    camS.idle = 0;
    drag[0] = e.clientX;
    drag[1] = e.clientY;
  });
  addEventListener("pointerup", (e) => {
    if (drag && e.pointerId === drag[2]) drag = null;
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      camS.zoom = Math.max(0.6, Math.min(3, (camS.zoom || 1) * (e.deltaY > 0 ? 1.1 : 0.9)));
    },
    { passive: true },
  );
  const pad0 = {};
  function input() {
    const k = (...a) => (a.some((c) => keys[c]) ? 1 : 0),
      i = {
        gas: k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"),
        turn: k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"),
        hb: !!k("Space"),
        lift: k("Space") - k("ShiftLeft", "ShiftRight", "ControlLeft"),
      };
    if (touch || tI.g || tI.b) {
      i.gas ||= tI.g - tI.b;
      i.turn ||= tI.x || tI.r - tI.l;
      i.hb ||= !!tI.hb;
      if (pl.key === "heli") i.lift ||= tI.up ? 1 : tI.dn ? -1 : 0;
    }
    const p = [...(navigator.getGamepads?.() || [])].find(Boolean);
    if (p) {
      const dz = (x) => (Math.abs(x) < 0.12 ? 0 : x),
        b = (n) => p.buttons[n]?.value || 0;
      i.gas ||= b(7) - b(6);
      i.turn ||= dz(p.axes[0]);
      i.hb ||= b(0) > 0.5;
      i.lift ||= b(5) - b(4);
      camS.yaw -= dz(p.axes[2] || 0) * 0.05;
      [
        ["KeyC", 3],
        ["KeyM", 8],
        ["KeyH", 1],
        ["KeyR", 2],
        ["Escape", 9],
      ].forEach(([c, n]) => {
        const d = b(n) > 0.5;
        if (d && !pad0[c]) press(c);
        pad0[c] = d;
      });
    }
    return i;
  }

  const v3 = new THREE.Vector3(),
    v4 = new THREE.Vector3();
  let shake = 0;
  function camera(dt) {
    const s = pl.s,
      fx = Math.sin(pl.h),
      fz = Math.cos(pl.h),
      sp = Math.abs(pl.vf);
    if (G.photo) return;
    if (G.mode === "menu") {
      const a = G.t * 0.06 + 2.35,
        d = s.L * 0.55 + 4.6;
      cam.position.set(pl.x + Math.sin(a) * d, pl.y + 1.25 + s.H * 0.35, pl.z + Math.cos(a) * d);
      const gy = T.y(cam.position.x, cam.position.z) + 0.6;
      if (cam.position.y < gy) cam.position.y = gy;
      const side = innerWidth > innerHeight ? 1.5 : 0;
      cam.lookAt(pl.x + Math.cos(a) * -side, pl.y + s.H * 0.62, pl.z + Math.sin(a) * side);
      cam.fov = innerWidth > innerHeight ? 42 : 62;
      cam.updateProjectionMatrix();
      camS.init = false;
      return;
    }
    camS.idle += dt;
    if (!drag && camS.idle > 1.6 && sp > 2) {
      const k = Math.exp(-dt * 2.4);
      camS.yaw *= k;
      camS.pit *= k;
    }
    const big = pl.key === "heli" || pl.key === "bus",
      d0 =
        (big ? 13 : pl.key === "horse" || pl.key === "moto" ? 4.9 : s.L * 0.55 + 3.5) *
        (camS.zoom || 1) *
        [1, 1.65, 0, 0][G.camMode],
      h0 = (big ? 4.6 : 1.0 + s.H * 0.58) * [1, 1.7, 0, 0][G.camMode];
    if (G.camMode === 2) {
      const f =
          pl.key === "heli"
            ? 2.6
            : pl.key === "horse"
              ? 0.05
              : pl.key === "moto"
                ? 0.2
                : s.cab
                  ? s.cab[3] - 0.15
                  : 0.5,
        h =
          pl.key === "horse"
            ? 2.45
            : pl.key === "moto"
              ? 1.68
              : pl.key === "heli"
                ? 1.7
                : s.hood + 0.34;
      v3.set(0, h, f).applyEuler(G.v.root.rotation).add(G.v.root.position);
      cam.position.copy(v3);
      v4.set(Math.sin(camS.yaw * 1) * 20, h - 0.6 - camS.pit * 14, f + Math.cos(camS.yaw) * 20)
        .applyEuler(G.v.root.rotation)
        .add(G.v.root.position);
      cam.up.set(0, 1, 0);
      cam.lookAt(v4);
    } else if (G.camMode === 3) {
      cam.position.set(pl.x, pl.y + 70 + sp * 0.8, pl.z + 42);
      cam.lookAt(pl.x, pl.y, pl.z);
    } else {
      let dir =
        sp > 4 && !pl.air && pl.key !== "heli"
          ? Math.atan2(
              pl.vx * 0.55 + fx * sp * 0.45 * Math.sign(pl.vf || 1),
              pl.vz * 0.55 + fz * sp * 0.45 * Math.sign(pl.vf || 1),
            )
          : pl.h;
      if (pl.vf < -1.5) dir = pl.h;
      if (!camS.init) {
        camS.dir = pl.h;
        camS.y = pl.y;
        camS.init = true;
      }
      let dd = dir - camS.dir;
      dd = Math.atan2(Math.sin(dd), Math.cos(dd));
      camS.dir += dd * Math.min(1, dt * 5.2);
      camS.y += (pl.y - camS.y) * Math.min(1, dt * 14);
      const a = camS.dir + camS.yaw,
        d = d0 + sp * 0.028,
        p = Math.cos(camS.pit);
      let cx = pl.x - Math.sin(a) * d * p,
        cz = pl.z - Math.cos(a) * d * p,
        cy = camS.y + h0 + Math.sin(camS.pit) * d;
      for (let i = 1; i <= 6; i++) {
        const f = i / 6,
          x = pl.x + (cx - pl.x) * f,
          z = pl.z + (cz - pl.z) * f;
        if (f > 0.35 && world.collide(x, z, 0.3, cy - 1)?.o.p) {
          const k = Math.max(0.3, (i - 1) / 6);
          cx = pl.x + (cx - pl.x) * k;
          cz = pl.z + (cz - pl.z) * k;
          break;
        }
      }
      const gy = net.ground(cx, cz, cy, camS.g || (camS.g = {})).y + 0.55;
      if (cy < gy) cy = gy;
      cam.position.set(cx, cy, cz);
      if (shake > 0.01) {
        cam.position.x += (Math.random() - 0.5) * shake;
        cam.position.y += (Math.random() - 0.5) * shake;
        shake *= Math.exp(-dt * 7);
      }
      cam.lookAt(pl.x + Math.sin(a) * 3, camS.y + s.H * 0.72 + 0.15, pl.z + Math.cos(a) * 3);
    }
    const fov = (innerWidth > innerHeight ? 58 : 74) + Math.min(16, sp * 0.24);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
  }
  function effects(dt) {
    const wet = sky.w.wet,
      sno = sky.w.snow;
    pu.uA.value =
      Math.max(0, Math.max(wet - 0.35, sno - 0.1)) *
      (sky.weather === "rain" || sky.weather === "snow" || wet > 0.5 || sno > 0.3 ? 1.2 : 0);
    pu.uSn.value = sno > wet ? 1 : 0;
    rain.visible = pu.uA.value > 0.01;
    pu.uV.value.set(pl.vx, 0, pl.vz);
    const s = pl.s,
      on = !pl.air && pl.slip > 2.4 && pl.key !== "heli" && pl.key !== "horse" && pl.g.road;
    for (const k of [0, 1]) {
      if (!on) {
        last[k] = null;
        continue;
      }
      const sd = k ? 1 : -1,
        x = pl.x - Math.sin(pl.h) * s.wb * 0.5 + Math.cos(pl.h) * sd * (s.W / 2 - 0.15),
        z = pl.z - Math.cos(pl.h) * s.wb * 0.5 - Math.sin(pl.h) * sd * (s.W / 2 - 0.15),
        y = pl.y + 0.02,
        L = last[k];
      if (L) {
        const dx = x - L[0],
          dz = z - L[1],
          l = Math.hypot(dx, dz);
        if (l < 0.25) continue;
        if (l < 4) {
          const nx = (-dz / l) * 0.11,
            nz = (dx / l) * 0.11;
          sa.set(
            [
              L[0] + nx,
              L[2],
              L[1] + nz,
              L[0] - nx,
              L[2],
              L[1] - nz,
              x + nx,
              y,
              z + nz,
              x - nx,
              y,
              z - nz,
            ],
            (sn % SK) * 12,
          );
          sn++;
          sg.attributes.position.needsUpdate = true;
        }
      }
      last[k] = [x, z, y];
      if (Math.random() < 0.5 && wet < 0.5) {
        const p = sp[sk++ % SM];
        p.t = 0;
        p.x = x;
        p.y = y + 0.2;
        p.z = z;
      }
    }
    blobs();
    const m = new THREE.Matrix4(),
      sc = new THREE.Vector3();
    let vis = false;
    sp.forEach((p, i) => {
      p.t += dt;
      const a = p.t / 1.1;
      if (a < 1) {
        vis = true;
        sc.setScalar((0.5 + a * 2.6) * (1 - a * a));
        m.compose(v3.set(p.x, p.y + a * 0.9, p.z), cam.quaternion, sc);
      } else m.makeScale(0, 0, 0);
      smk.setMatrixAt(i, m);
    });
    smk.visible = vis;
    smk.instanceMatrix.needsUpdate = true;
    const lit =
      G.lights === 1 || (G.lights === 0 && (sky.night > 0.25 || wet > 0.6 || sky.w.fog > 20));
    G.lit = lit;
    head.intensity = lit && pl.key !== "horse" ? 900 * (0.1 + sky.night) : 0;
    v3.set(0, pl.key === "heli" ? 0.8 : 0.85, s.L * 0.46)
      .applyEuler(G.v.root.rotation)
      .add(G.v.root.position);
    head.position.copy(v3);
    headT.position.set(pl.x + Math.sin(pl.h) * 26, pl.y - 0.9, pl.z + Math.cos(pl.h) * 26);
  }
  let prev = performance.now(),
    acc = 0,
    frames = 0,
    slow = 0;
  G.step = (dt) => {
    G.t += dt;
    const run = G.mode !== "menu" && !G.paused && world.ready;
    if (run) {
      U.uTime.value = G.traf ? G.traf.time : G.t;
      const i = G.modes.lock ? { gas: 0, turn: 0, hb: true, lift: 0 } : G.auto || input();
      pl.grip = 1 - 0.22 * sky.w.wet - 0.42 * sky.w.snow;
      pl.hit = 0;
      pl.step(dt, i);
      pl.x = Math.max(X0 + 60, Math.min(X0 + SIZE - 60, pl.x));
      pl.z = Math.max(Z0 + 60, Math.min(Z0 + SIZE - 60, pl.z));
      const h = G.traf?.update(dt, pl, sky.night, G.lit) || 0,
        c = G.cops.update(dt, pl, pl.grip);
      const hit = Math.max(pl.hit, h, c.hit);
      if (hit > 2.5) {
        shake = Math.min(0.5, hit * 0.025);
        audio.thud(Math.min(1, hit / 16), 0.3, 300 + hit * 30);
      }
      G.copNear = c.near;
      G.people.update(dt, pl, sky.night);
      G.modes.update(dt);
      audio.tick(dt, {
        key: pl.key,
        v: pl.vf,
        gas: i.gas,
        slip: pl.slip,
        rain: sky.w.wet,
        siren: G.cops.u.length ? Math.max(0, 1 - c.near / 220) : 0,
        road: pl.g.road,
      });
      pl.pose(G.v.root, G.v.body, dt);
      G.v.animate(dt, {
        vf: pl.vf,
        steer: pl.steer,
        brake: pl.brake,
        rev: pl.vf < -0.5,
        lights: G.lit,
        rotor: 1,
      });
    } else {
      if (G.mode === "menu") {
        U.uTime.value += dt;
        if (G.traf) {
          G.traf.update(dt, pl, sky.night, G.lit);
        }
        G.people.update(dt, pl, sky.night);
        pl.pose(G.v.root, G.v.body, dt);
      }
      G.v.animate(G.paused ? 0 : dt, {
        vf: 0,
        steer: G.mode === "menu" ? 0.3 : pl.steer,
        lights: G.lit,
        rotor: G.mode === "menu" ? 0.15 : 1,
      });
      audio.tick(dt, { key: "horse", v: 0, gas: 0, slip: 0, rain: sky.w.wet, siren: 0 });
    }
    world.update(pl.x + pl.vx * 3, pl.z + pl.vz * 3);
    camera(dt);
    effects(dt);
    v3.set(Math.sin(pl.h), 0, Math.cos(pl.h));
    cam.getWorldDirection(v4);
    v4.y = 0;
    v4.normalize();
    const fr = v3
      .copy(G.mode === "menu" || G.photo ? cam.position : G.v.root.position)
      .addScaledVector(v4, (q.shadowR || 0) * 0.62);
    fr.y = T.y(fr.x, fr.z);
    sky.update(G.paused ? 0 : dt, fr, G.mode === "menu" ? 0 : G.flow);
    sky.mesh.position.copy(cam.position);
    U.uCam.value.copy(cam.position);
    lm.update(G.paused ? 0 : dt, cam.position);
    world.lodTick(cam.position, sky.night);
    if (composer) {
      composer.bloom.strength = 0.16 + sky.night * 0.42;
    }
    renderer.toneMappingExposure = 0.92 + sky.night * 0.55;
    ui.frame(dt);
  };
  G.render = () => {
    renderer.info.reset();
    if (composer) composer.render();
    else renderer.render(scene, cam);
  };
  G.size = size;
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = (now - prev) / 1000;
    prev = now;
    if (document.hidden || G.hold) return;
    const dt = Math.min(0.05, raw);
    G.step(dt);
    G.render();
    if (G.mode !== "menu" || world.ready) {
      acc += raw;
      frames++;
      if (acc > 2) {
        G.fps = frames / acc;
        const lo = Math.min(devicePixelRatio, q.px) * 0.55;
        if (G.fps < 34 && pr > lo) {
          if (++slow > 1) {
            pr = Math.max(lo, pr * 0.85);
            size();
            slow = 0;
          }
        } else slow = 0;
        acc = 0;
        frames = 0;
      }
    }
  }
  const poll = setInterval(() => {
    const n = world.R * 2 + 1,
      have = [...world.chunks.values()].filter((c) => !c.lod).length;
    ui.progress(0.55 + 0.45 * Math.min(1, have / (n * n)));
    if (world.ready) {
      clearInterval(poll);
      ui.ready();
    }
  }, 120);
  requestAnimationFrame(loop);
}
boot().catch((e) => {
  console.error(e);
  const d = $("#loadmsg");
  if (d) d.textContent = t("err") + ": " + e.message;
});
