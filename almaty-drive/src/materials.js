import * as THREE from "three";
import { X0, Z0, SIZE, CH } from "./geo.js";

export const U = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uRect: { value: new THREE.Vector4(1, 1, 0, 0) },
  uCam: { value: new THREE.Vector3() },
  tNoise: { value: null },
  tGrass: { value: null },
  tAsph: { value: null },
  tPave: { value: null },
  tSign: { value: null },
  tNear: { value: null },
  tFar: { value: null },
};

// aerial perspective: exponential fog, warmer toward the sun, thinner with altitude
export const FOG = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogSun: { value: new THREE.Color(1, 0.8, 0.5) },
};
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying float vFogDepth; uniform float fogDensity;
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
float fogFactor = 1.0 - exp(-fogDensity * vFogDepth);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0., 1.));
#endif`;

const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;
export function patch(
  mat,
  {
    vs = "",
    vsMain = "",
    fs = "",
    color = "",
    rough = "",
    emis = "",
    normal = "",
    lit = "",
    uniforms = {},
  },
  key,
) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\n" + vs)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + vsMain);
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime,uNight,uWet,uSnow; uniform vec4 uRect; uniform vec3 uCam; uniform sampler2D tNoise,tGrass,tAsph,tPave,tSign,tNear,tFar;\n" +
          NOISE +
          fs,
      )
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + color)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + rough)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + normal)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + emis)
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + lit);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ---------- procedural tileable textures
function canvasTex(n, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d");
  draw(g, n);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let seed = 1;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
function speckle(g, n, base, k, amp, size) {
  g.fillStyle = base;
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < k; i++) {
    const x = rnd() * n,
      y = rnd() * n,
      r = size * (0.4 + rnd()),
      v = rnd() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${amp * rnd()})`;
    for (const dx of [0, -n, n])
      for (const dy of [0, -n, n])
        if (x + dx > -r && x + dx < n + r && y + dy > -r && y + dy < n + r) {
          g.beginPath();
          g.arc(x + dx, y + dy, r, 0, 7);
          g.fill();
        }
  }
}
export function makeTextures() {
  const N = 256,
    d = new Uint8Array(N * N * 4),
    L = [4, 8, 16, 32, 64, 128].map((f) => ({
      f,
      v: Float32Array.from({ length: f * f * 4 }, rnd),
    }));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      for (let c = 0; c < 4; c++) {
        let s = 0,
          a = 0.5;
        for (const { f, v } of L) {
          const u = (x / N) * f,
            w = (y / N) * f,
            i = Math.floor(u),
            j = Math.floor(w),
            q = (t) => t * t * (3 - 2 * t),
            p = q(u - i),
            r = q(w - j),
            g = (i, j) => v[((j % f) * f + (i % f)) * 4 + c];
          s +=
            a *
            ((g(i, j) * (1 - p) + g(i + 1, j) * p) * (1 - r) +
              (g(i, j + 1) * (1 - p) + g(i + 1, j + 1) * p) * r);
          a *= 0.5;
        }
        d[(y * N + x) * 4 + c] = Math.min(255, (s / 0.98) * 255);
      }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  U.tNoise.value = t;
  U.tGrass.value = canvasTex(512, (g, n) => {
    g.fillStyle = "#566b34";
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 26000; i++) {
      const x = rnd() * n,
        y = rnd() * n,
        h = 72 + rnd() * 34,
        a = rnd() * 6.3,
        l = 4 + rnd() * 9;
      g.strokeStyle = `hsla(${h},${26 + rnd() * 26}%,${18 + rnd() * 30}%,.55)`;
      g.lineWidth = 0.8 + rnd();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  });
  U.tSign.value = signs();
  U.tAsph.value = canvasTex(512, (g, n) => {
    speckle(g, n, "#54565a", 30000, 0.16, 1.1);
    speckle2(g, n);
  });
  U.tPave.value = canvasTex(512, (g, n) => {
    speckle(g, n, "#8f837b", 12000, 0.1, 1.3);
    const k = 20,
      h = n / k;
    for (let j = 0; j < k; j++)
      for (let i = -1; i < k / 2; i++) {
        const x = (i + (j % 2) / 2) * h * 2,
          y = j * h,
          v = rnd();
        g.fillStyle =
          v < 0.45
            ? `rgba(150,92,78,${0.16 + rnd() * 0.3})`
            : `rgba(${v > 0.75 ? "235,228,215" : "60,58,60"},${rnd() * 0.2})`;
        for (const dx of i < 0 || i >= k / 2 - 1 ? [0, n] : [0]) {
          g.fillRect(x + dx + 1, y + 1, 2 * h - 2, h - 2);
          g.strokeStyle = "rgba(38,34,32,.5)";
          g.lineWidth = 1.6;
          g.strokeRect(x + dx, y, 2 * h, h);
        }
      }
  });
}
// generic shop signs in Kazakh and Russian: 2 columns, 12 rows
function signs() {
  const W =
      "ДҮКЕН|АЗЫҚ-ТҮЛІК|ДӘРІХАНА|ШАШТАРАЗ|ГҮЛДЕР|КОФЕХАНА|АСХАНА|НАУБАЙХАНА|КИІМ|СҰЛУЛЫҚ САЛОНЫ|КІТАП ӘЛЕМІ|НОТАРИУС|ПРОДУКТЫ|АПТЕКА 24|СТОМАТОЛОГИЯ|ЦВЕТЫ|ОБМЕН ВАЛЮТ|ДОНЕР|ШАЙХАНА|АВТОБӨЛШЕК|ОПТИКА|ТІС ДӘРІГЕРІ|САЛОН КРАСОТЫ|КОФЕ".split(
        "|",
      ),
    C =
      "#14502f,#8a1216,#0d6b3c,#1c1d22,#7a2760,#3a2317,#a8450f,#b3701a,#1f2f58,#9c2f5c,#274a6b,#33363c".split(
        ",",
      );
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d"),
    h = 1024 / 12;
  W.forEach((t, i) => {
    const x = (i % 2) * 512,
      y = Math.floor(i / 2) * h;
    g.fillStyle = C[(i * 5) % 12];
    g.fillRect(x, y, 512, h);
    g.strokeStyle = "rgba(255,255,255,.35)";
    g.lineWidth = 3;
    g.strokeRect(x + 5, y + 5, 502, h - 10);
    g.fillStyle = i % 5 === 2 ? "#ffe9a8" : "#fff";
    g.font = `bold ${h * 0.56}px Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t, x + 256, y + h * 0.53, 460);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle2(g, n) {
  g.strokeStyle = "rgba(25,25,28,.5)";
  for (let i = 0; i < 5; i++) {
    let x = rnd() * n,
      y = rnd() * n;
    g.lineWidth = 0.6 + rnd();
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 14; k++) g.lineTo((x += (rnd() - 0.5) * 26), (y += rnd() * 16));
    g.stroke();
  }
}

// ---------- ground
const GROUND = `
varying vec3 vW; varying vec3 vWN;
vec3 satNear(vec2 w){ vec3 c = texture2D(tNear, vec2((w.x - ${X0.toFixed(1)}) / ${SIZE.toFixed(1)}, 1. - (w.y - ${Z0.toFixed(1)}) / ${SIZE.toFixed(1)})).rgb; return pow(c, vec3(.92)) * 1.15; }
float snowLine(float n){ return smoothstep(3250., 3750., vW.y + (n - .5) * 700. + (vWN.y - .75) * 500.); }
`;
const VW = {
  vs: "varying vec3 vW; varying vec3 vWN;",
  vsMain:
    "vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);",
};
export function groundMat(mask) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  return patch(
    m,
    {
      ...VW,
      uniforms: { tMask: { value: mask }, uOrg: { value: new THREE.Vector2() } },
      fs: GROUND + "uniform sampler2D tMask; uniform vec2 uOrg; float gPaved, gWater;",
      color: `{
      vec2 w = vW.xz; vec2 mu = (w - uOrg) / ${CH.toFixed(1)}; mu = (mu * 256. + 2.) / 260.; vec3 k = texture2D(tMask, vec2(mu.x, 1. - mu.y)).rgb;
      float dist = vFogDepth; vec4 n1 = texture2D(tNoise, w / 190.), n2 = texture2D(tNoise, w / 23.), n3 = texture2D(tNoise, w / 3.7);
      float e = (n2.r - .5) * .35;
      float gr = smoothstep(.3, .58, k.r + e), pv = smoothstep(.35, .6, k.b + e * .5), wa = smoothstep(.42, .6, k.g);
      vec3 sat = satNear(w);
      vec3 grass = mix(texture2D(tGrass, w / 4.5).rgb, texture2D(tGrass, w.yx / 13.).rgb, .45) * mix(vec3(.6, .68, .5), vec3(1.02, .95, .72), n1.g) ;
      vec3 dirt = mix(vec3(.19, .155, .115), vec3(.3, .255, .195), n2.g) * (.75 + .5 * n3.r);
      vec3 pave = texture2D(tPave, w / 4.8).rgb * (.72 + .4 * n1.r), asp = texture2D(tAsph, w / 5.).rgb * (.75 + .4 * n2.b);
      vec3 c = mix(dirt, grass, gr); c = mix(c, mix(pave, asp, smoothstep(.5, .56, n1.b)), pv);
      float slope = 1. - vWN.y; float rk = smoothstep(.34, .52, slope + (n2.b - .5) * .25) * smoothstep(1300., 1900., vW.y); vec3 rock = mix(vec3(.2, .19, .18), vec3(.38, .36, .33), n2.a) * (.6 + .8 * n3.g); c = mix(c, rock, rk);
      c = mix(c, sat * (.8 + .4 * n2.r), smoothstep(140., 900., dist) * .8 + .1 + .1 * smoothstep(1500., 2200., vW.y));
      float rip = texture2D(tNoise, w / 9. + vec2(uTime * .03, uTime * .05)).r; c = mix(c, mix(vec3(.05, .11, .12), vec3(.16, .26, .27), rip), wa);
      float sn = max(snowLine(n1.a), uSnow * smoothstep(.5, .75, vWN.y + n2.g * .3) * (1. - wa * .6)); c = mix(c, vec3(.86, .9, .96), sn);
      gPaved = pv * (1. - sn); gWater = wa * (1. - sn); diffuseColor.rgb = c * mix(1., .72, uWet * (1. - sn));
    }`,
      rough:
        "roughnessFactor = mix(roughnessFactor, .06, gWater); roughnessFactor = mix(roughnessFactor, .35, uWet * gPaved * smoothstep(.4, .6, texture2D(tNoise, vW.xz / 17.).g));",
    },
    "ground",
  );
}
export function midMat(far) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  return patch(
    m,
    {
      ...VW,
      fs: GROUND,
      color: `{
      vec2 w = vW.xz; ${
        far
          ? `if (w.x > ${X0.toFixed(1)} && w.x < ${(X0 + SIZE).toFixed(1)} && w.y > ${Z0.toFixed(1)} && w.y < ${(Z0 + SIZE).toFixed(1)}) discard; vec3 c = pow(texture2D(tFar, vec2((w.x + 48000.) / 96000., 1. - (w.y + 48000.) / 96000.)).rgb, vec3(.92)) * 1.15;`
          : `if (w.x > uRect.x && w.x < uRect.z && w.y > uRect.y && w.y < uRect.w) discard; vec3 c = satNear(w);`
      }
      vec4 n = texture2D(tNoise, w / 900.); c *= .8 + .4 * texture2D(tNoise, w / 130.).r;
      float sn = max(snowLine(n.a), uSnow * smoothstep(.45, .8, vWN.y + n.g * .3)); diffuseColor.rgb = mix(c, vec3(.86, .9, .96), sn);
    }`,
    },
    far ? "far" : "mid",
  );
}

// ---------- roads: every marking is drawn in the shader from (across, along)
export function roadMat(layer) {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.88,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1 - layer,
    polygonOffsetUnits: -4 * (1 + layer),
  });
  return patch(
    m,
    {
      vs: "attribute vec4 aR; attribute vec3 aJ; varying vec4 vR; varying vec3 vJ; varying vec3 vW; varying float vUp;",
      vsMain: "vR = aR; vJ = aJ; vW = (modelMatrix * vec4(transformed, 1.)).xyz;",
      fs: `varying vec4 vR; varying vec3 vJ; varying vec3 vW; float rWet, rPaint;
    float ln(float x, float w){ float f = fwidth(x) * .75 + .004; return (1. - smoothstep(w - f, w + f, abs(x))) * min(1., w * 2.2 / f); }`,
      color: `{
      float x = vR.x, s = vR.y, hw = vR.z, kd = floor(vR.w + .5); vec2 w = vW.xz; vec4 n1 = texture2D(tNoise, w / 61.), n2 = texture2D(tNoise, w / 7.3);
      vec3 a = texture2D(tAsph, w / 4.2).rgb; vec3 c = a * (.62 + .5 * n1.r); float paint = 0.;
      float jd = min(vJ.x, vJ.y), on = smoothstep(.0, .3, jd - 1.5);
      float lanes = max(1., floor(hw * 2. / 3.3)), lw = hw * 2. / lanes, lx = mod(x + hw, lw) - lw * .5; // tyre polish
      if (kd < 3.) c *= 1. - .16 * exp(-pow((abs(lx) - .85) * 3., 2.)) + .05 * n2.g;
      c *= mix(1., .82, smoothstep(.62, .66, n1.b) * step(kd, 3.5)); // patched asphalt
      vec3 pc = vec3(.82);
      if (kd < .5) { float i = (x + hw) / lw, d = (fract(i + .5) - .5) * lw; float inner = step(.5, i) * step(i, lanes - .5); float dash = mix(step(mod(s, 9.), 3.5), 1., step(jd, 28.)); paint = max(ln(d, .07) * inner * dash, ln(abs(x) - hw + .35, .07)); }
      else if (kd < 1.5) { paint = max(ln(abs(x) - .14, .06), ln(abs(x) - hw + .3, .07)); paint = max(paint, ln(abs(x) - hw * .5, .07) * mix(step(mod(s, 9.), 3.5), 1., step(jd, 28.))); }
      else if (kd < 2.5) { paint = ln(x, .06) * mix(step(mod(s, 8.), 3.), 1., step(jd, 16.)); if (hw > 4.) paint = max(paint, ln(abs(x) - hw + .3, .06)); }
      paint *= on;
      if (kd < 2.5 && hw > 3.) { float zb = step(3., jd) * step(jd, 6.5) * step(abs(x), hw - .4); float st = smoothstep(.0, .04, abs(fract(x / 1.1) - .5) - .25); paint = mix(paint, st, zb); paint = max(paint, step(7.6, jd) * step(jd, 8.) * step(0., kd < .5 ? 1. : sign(x) * (vJ.y < vJ.x ? 1. : -1.)) * step(abs(x), hw - .3)); }
      if (kd > 3.5 && kd < 4.5) c = texture2D(tPave, w / 3.6).rgb * (.8 + .35 * n1.r);
      if (kd > 4.5 && kd < 5.5) { c = mix(vec3(.25, .205, .15), vec3(.4, .345, .27), n2.r) * (.7 + .6 * n1.g); }
      if (kd > 5.5 && kd < 6.5) { c = vec3(.17, .155, .14) * (.6 + .9 * texture2D(tNoise, w / 1.3).r); c = mix(c, vec3(.3, .29, .27), step(mod(s, .7), .28) * step(abs(x), 1.3)); c = mix(c, vec3(.42, .36, .32), step(abs(abs(x) - .76), .045)); }
      if (kd > 6.5 && kd < 7.5) c = pow(texture2D(tPave, w / 2.4).rgb, vec3(1.1)) * (.78 + .35 * n1.r);
      if (kd > 7.5 && kd < 8.5) c = vec3(.3, .295, .285) * (.8 + .4 * n2.r) * (1. - .5 * step(mod(s, 1.), .02));
      if (kd > 8.5 && kd < 9.5) c *= .93;
      if (kd > 9.5 && kd < 10.5) c = vec3(.5, .49, .47) * (.8 + .35 * n2.r) * (1. - .45 * step(mod(s, 1.), .02));
      if (kd > 10.5) c = mix(texture2D(tGrass, w / 3.1).rgb, texture2D(tGrass, w.yx / 8.).rgb, .4) * mix(vec3(.62, .7, .52), vec3(.98, .92, .7), n1.g);
      paint *= .55 + .45 * smoothstep(.25, .5, n2.a); c = mix(c, pc, paint);
      float sn = uSnow * smoothstep(.35, .65, n2.r + (kd > 3.5 ? .45 : .1 * n1.g + .22 * smoothstep(.5, 1., abs(lx) / lw * 2.))); c = mix(c, vec3(.82, .86, .92), sn * .92);
      rWet = uWet * (1. - sn); rPaint = paint; diffuseColor.rgb = c * mix(1., .55, rWet);
    }`,
      rough:
        "{ float pud = smoothstep(.52, .6, texture2D(tNoise, vW.xz / 27.).r); roughnessFactor = mix(roughnessFactor, mix(.34, .03, pud), rWet); }",
    },
    "road",
  );
}
export const concMat = () =>
  patch(
    new THREE.MeshStandardMaterial({ color: 0xa8a59e, roughness: 0.9 }),
    {
      ...VW,
      fs: "varying vec3 vW; varying vec3 vWN;",
      color:
        "{ vec2 q = abs(vWN.y) > .5 ? vW.xz : vec2(vW.x + vW.z, vW.y); diffuseColor.rgb *= (.7 + .5 * texture2D(tNoise, q / 11.).r) * (.85 + .3 * texture2D(tNoise, vec2(q.x / 2., q.y / 19.)).g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.85,.88,.93), uSnow * step(.5, vWN.y)); }",
    },
    "conc",
  );

// ---------- facades
export function facadeMat() {
  return patch(
    new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }),
    {
      vs: "attribute vec4 aF; attribute vec4 aS; varying vec2 vF; flat varying vec4 vS; flat varying vec2 vLH; varying vec3 vW; varying vec3 vWN;",
      vsMain:
        "vF = aF.xy; vLH = aF.zw; vS = aS; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = objectNormal;",
      fs: `varying vec2 vF; flat varying vec4 vS; flat varying vec2 vLH; varying vec3 vW; varying vec3 vWN; float bR, bM; vec3 bE;
    vec3 pal(float s, float st){ float i = floor(fract(s * 7.31) * 8.);
      if (st < .5) return i < 1. ? vec3(.72,.68,.6) : i < 2. ? vec3(.58,.32,.22) : i < 3. ? vec3(.78,.74,.66) : i < 4. ? vec3(.66,.5,.36) : i < 5. ? vec3(.8,.79,.76) : i < 6. ? vec3(.52,.3,.22) : i < 7. ? vec3(.7,.64,.45) : vec3(.6,.62,.62);
      if (st < 2.5) return i < 1. ? vec3(.74,.7,.62) : i < 2. ? vec3(.68,.66,.62) : i < 3. ? vec3(.78,.7,.54) : i < 4. ? vec3(.62,.4,.3) : i < 5. ? vec3(.8,.78,.73) : i < 6. ? vec3(.76,.62,.5) : i < 7. ? vec3(.64,.68,.7) : vec3(.72,.64,.5);
      if (st < 3.5) return i < 2. ? vec3(.8,.78,.74) : i < 3. ? vec3(.72,.6,.48) : i < 4. ? vec3(.5,.34,.26) : i < 5. ? vec3(.66,.67,.69) : i < 6. ? vec3(.84,.8,.7) : vec3(.58,.55,.52);
      if (st < 5.5) return i < 3. ? vec3(.5,.55,.6) : i < 5. ? vec3(.66,.64,.6) : i < 6. ? vec3(.58,.36,.27) : vec3(.72,.72,.7);
      return i < 2. ? vec3(.84,.76,.56) : i < 4. ? vec3(.82,.79,.73) : i < 5. ? vec3(.7,.56,.44) : i < 6. ? vec3(.74,.78,.78) : vec3(.86,.82,.74); }
    float bx(vec2 p, vec2 c, vec2 h, vec2 f){ vec2 d = abs(p - c) - h; vec2 a = 1. - smoothstep(-f, f, d); return a.x * a.y; }`,
      color: `{
      float st = vS.x, sd = vS.y / 255., part = vS.z, H = vLH.y, L = vLH.x; vec2 w = vW.xz; bR = .88; bM = 0.; bE = vec3(0.);
      vec3 wall = pal(sd, st); vec3 c = wall; float dist = vFogDepth;
      float g1 = texture2D(tNoise, vec2(w.x + w.y, vW.y) / 17.).r, g2 = texture2D(tNoise, vec2((w.x + w.y) / 3., vW.y / 31.)).g;
      if (part > .5) {
        vec2 q = w; float n = texture2D(tNoise, q / 9.).r;
        if (part > 1.5) c = wall * .82 * (.8 + .3 * g1);
        else if (st < .5) { float i = floor(fract(sd * 13.7) * 6.); c = i < 1. ? vec3(.36,.13,.09) : i < 2. ? vec3(.42,.2,.13) : i < 3. ? vec3(.17,.27,.2) : i < 4. ? vec3(.33,.35,.37) : i < 5. ? vec3(.2,.26,.36) : vec3(.27,.18,.13); vec3 nn = normalize(vWN); float u = abs(nn.x) > abs(nn.z) ? w.y : w.x; c *= .78 + .3 * smoothstep(.1, .3, abs(fract(u * 2.6) - .5)) ; c *= .8 + .4 * n; bR = .6; }
        else { c = (st > 4.5 && st < 6.5 ? vec3(.42,.43,.44) : vec3(.25,.25,.255)) * (.7 + .6 * n); }
        c = mix(c, vec3(.84,.88,.94), uSnow * smoothstep(.3, .6, n + .3) * step(.3, vWN.y));
      } else {
        float fh = st < .5 ? 3. : st < 3.5 ? 3.05 : st < 4.5 ? 3.6 : st < 5.5 ? 4.5 : st < 6.5 ? 4.2 : 3.6, bw = st < .5 ? 2.9 : st < 1.5 ? 3. : st < 2.5 ? 3.3 : st < 3.5 ? 3.6 : st < 4.5 ? 1.6 : st < 5.5 ? 6. : st < 6.5 ? 4. : 3.4;
        float nb = max(1., floor(L / bw + .35)); bw = L / nb; float fl = max(1., floor(H / fh)); fh = (H - .35) / fl;
        vec2 cell = vec2(floor(vF.x / bw), floor(vF.y / fh)), p = vec2(fract(vF.x / bw) * bw, fract(vF.y / fh) * fh), f = fwidth(vF.xy) * .8 + .004;
        float ground = step(vF.y, fh), ok = step(0., vF.y) * step(vF.y, H - .35) * step(1.5, bw) * step(1.6, L); float r1 = h21(cell + sd * 91.7), r2 = h21(cell.yx + sd * 37.1), col = h21(vec2(cell.x, sd * 53.)), win = 0., frame = 0.; vec2 wc = vec2(bw * .5, 1.75), wh = vec2(.75, .75); vec3 accent = pal(fract(sd * 3.3 + .37), 3.);
        c *= .82 + .3 * g1; c *= .9 + .2 * g2;
        if (st < .5) { wh = vec2(.62, .65); wc.y = 1.65; }
        else if (st < 1.5) { c *= 1. - .22 * (1. - smoothstep(0., .05 + f.y, abs(p.y - .04))); if (col > .62 && ground < .5) { float b = bx(p, vec2(bw * .5, .62), vec2(bw * .42, .55), f); c = mix(c, mix(accent, vec3(.8), .35) * (.75 + .35 * r2), b); wh.x = bw * .38; if (r2 > .45) { wc.y = 1.95; wh.y = .8; } } }
        else if (st < 2.5) { float jt = min(smoothstep(.02, .05 + f.x, min(p.x, bw - p.x)), smoothstep(.02, .05 + f.y, min(p.y, fh - p.y))); c *= mix(.78, 1., jt); if (col > .5) { float b = bx(p, vec2(bw * .5, .6), vec2(bw * .46, .6), f); c = mix(c, accent * (.8 + .3 * r2), b); wh.x = bw * .42; wc.y = 1.95; } else wh = vec2(.95, .78); }
        else if (st < 3.5) { if (col > .66) c = accent * (.85 + .25 * g1); wh = vec2(min(1.3, bw * .4), 1.05); wc.y = 1.6; if (col < .3) { wh.x = bw * .47; float b = bx(p, vec2(bw * .5, .55), vec2(bw * .48, .5), f); c = mix(c, vec3(.3,.34,.36), b * .7); wc.y = 1.9; wh.y = .95; } c *= 1. - .25 * (1. - smoothstep(0., .07 + f.y, p.y)); }
        else if (st < 4.5) { wh = vec2(bw * .5 - .05, fh * .5 - (mod(cell.y, 2.) < .5 ? .08 : .3)); wc.y = fh * .5; c = mix(vec3(.3,.33,.36), wall, .35); }
        else if (st < 5.5) { c *= .86 + .14 * smoothstep(.1, .5, abs(fract(vF.x * 3.) - .5)); wh = vec2(bw * .36, .55); wc.y = fh - 1.1; if (r1 < .4) ok = 0.; if (ground > .5 && col > .8) { wh = vec2(1.7, 1.7); wc.y = 1.7; } }
        else if (st < 6.5) { if (ground > .5) { wh = vec2(bw * .46, 1.45); wc.y = 1.55; } else { wh = vec2(bw * .36, .9); wc.y = 1.9; } }
        else { wh = vec2(.72, 1.1); wc.y = 1.85; c = mix(c, vec3(.88), bx(p, wc, wh + .18, f) * .7); c *= 1. - .25 * (1. - smoothstep(0., .1 + f.y, abs(p.y - .1))); }
        float shop = 0.;
        if (ground > .5 && ((st > .5 && st < 3.5 && fract(sd * 29.3) > .5 && L > 12.) || (st > 5.5 && st < 6.5) || (st > 3.5 && st < 4.5))) {
          shop = 1.; wh = vec2(bw * .46, 1.15); wc.y = 1.3; float sg = bx(p, vec2(bw * .5, 2.78), vec2(bw * .44, .24), f) * step(.35, r1); vec2 su = vec2(1. - (p.x - bw * .06) / (bw * .88), (p.y - 2.54) / .48); float sn_ = floor(r2 * 23.99); vec3 sc = textureGrad(tSign, vec2((mod(sn_, 2.) + clamp(su.x, .01, .99)) * .5, 1. - (floor(sn_ / 2.) + 1. - clamp(su.y, .02, .98)) / 12.), vec2(dFdx(vF.x), dFdx(vF.y)) * .16, vec2(dFdy(vF.x), dFdy(vF.y)) * .16).rgb; c = mix(c, vec3(.2), .35); c = mix(c, sqrt(sc) * .95, sg); bE += sc * sg * uNight * 1.3; }
        win = bx(p, wc, wh, f) * ok; frame = (bx(p, wc, wh + .09, f) - win) * ok;
        c = mix(c, vec3(.85), frame * (st < 3.5 ? .55 : .2));
        float mull = st > 3.5 && st < 4.5 ? 0. : 1. - smoothstep(.02, .03 + f.x, abs(p.x - wc.x + wh.x * .25)); win *= 1. - mull * .9; c = mix(c, vec3(.82), mull * bx(p, wc, wh, f) * ok * .8);
        float top = smoothstep(wh.y - .28, wh.y, p.y - wc.y); // reveal shadow
        float cur = step(.45, r2) * smoothstep(.1, .5, abs(p.x - wc.x) / wh.x); vec3 room = mix(vec3(.035,.045,.055), vec3(.3,.28,.25) * (.3 + r1), cur * .5); if (st > 3.5 && st < 4.5) room = mix(vec3(.03,.07,.1), vec3(.05,.12,.14), fract(sd * 5.)) ;
        c = mix(c, room * (1. - .6 * top), win); bR = mix(.86, .07, win); bM = win * (st > 3.5 && st < 4.5 ? .55 : .12);
        float lit = step(1. - (shop > .5 ? .85 : st > 3.5 && st < 7. ? .3 : .42), h21(cell + sd * 17.3 + .5)); vec3 lc = mix(vec3(1., .62, .28), vec3(.85, .92, 1.), step(.72, r1)); 
        bE += win * lit * lc * uNight * (.35 + .8 * r2) * (1. - .45 * cur) * (shop > .5 ? 1.5 : 1.);
        c *= mix(.62, 1., smoothstep(0., 1.6, vF.y)) ; c = mix(c, vec3(.3,.29,.28), (1. - step(.45, vF.y)) * step(.5, st) * .8);
        c *= 1. - .3 * step(H - .35, vF.y);
      }
      diffuseColor.rgb = c * c * 1.12 * mix(1., .75, uWet * .7);
    }`,
      rough: "roughnessFactor = bR;",
      emis: "totalEmissiveRadiance += bE;",
    },
    "facade",
  );
}
