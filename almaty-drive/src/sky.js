import * as THREE from "three";
import { U, FOG } from "./materials.js";
const mix = (a, b, t) => a.clone().lerp(b, t),
  C = (r, g, b) => new THREE.Color(r, g, b),
  sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
export class Sky {
  constructor(renderer, scene, q) {
    this.r = renderer;
    this.scene = scene;
    this.hour = 17.4;
    this.weather = "clear";
    this.w = { cloud: 0.46, wet: 0, snow: 0, fog: 1 };
    this.envAt = -99;
    this.u = {
      uSun: FOG.uSunDir,
      uZen: { value: C(0, 0, 0) },
      uHor: { value: C(0, 0, 0) },
      uGlow: { value: C(0, 0, 0) },
      uCloud: { value: 0.4 },
      uNight: U.uNight,
      uTime: U.uTime,
      uDisc: { value: 1 },
      uEnv: { value: 0 },
      tNoise: U.tNoise,
      uLit: { value: C(1, 1, 1) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      vertexShader:
        "varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }",
      fragmentShader: `varying vec3 d; uniform vec3 uSun, uZen, uHor, uGlow, uLit; uniform float uCloud, uNight, uTime, uDisc, uEnv; uniform sampler2D tNoise;
      float h3(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float fb(vec2 p){ return texture2D(tNoise, p).r * .62 + texture2D(tNoise, p * 2.7 + .3).g * .26 + texture2D(tNoise, p * 7.1).b * .12; }
      void main(){ vec3 v = normalize(d); float y = max(v.y, 0.), s = max(dot(v, uSun), 0.);
        vec3 c = mix(uHor, uZen, 1. - pow(1. - y, 3.2)); c += uGlow * (pow(s, 5.) * .35 + pow(s, 40.) * .5) * (1. - y * .5);
        if (uNight > .05) { vec3 q = floor(v * 260.); float st = step(.9972, h3(q)) * (1. - smoothstep(.12, .5, length(fract(v * 260.) - .5))) * smoothstep(.02, .3, v.y); c += st * uNight * vec3(1.4, 1.5, 1.7) * (.4 + .6 * h3(q + 9.)); vec3 m = normalize(vec3(-uSun.x, max(.45, -uSun.y), -uSun.z)); float md = dot(v, m); c += uNight * (smoothstep(.99988, .99993, md) * vec3(1.6, 1.6, 1.45) + pow(max(md, 0.), 500.) * .05); }
        if (v.y > .015) { vec2 p = v.xz / (v.y + .12) * .05 + uTime * .0004; float n = fb(p), k = smoothstep(1. - uCloud, 1.28 - uCloud, n * 1.25), sh = fb(p + uSun.xz * .012); vec3 cc = mix(uLit, uHor * .75, smoothstep(.3, .75, sh * .9 + uCloud * .2)); cc += uGlow * pow(s, 6.) * .5 * (1. - k * .5); c = mix(c, cc, k * smoothstep(.015, .16, v.y) * .92); }
        c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(1.06, 1., .93), uEnv * .62); c += uDisc * uGlow * smoothstep(.99985, .99995, s) * 30.; gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.scale.setScalar(10);
    scene.add(this.mesh);
    this.envScene = new THREE.Scene();
    this.envMesh = new THREE.Mesh(this.mesh.geometry, mat);
    this.envMesh.scale.setScalar(50);
    this.envMesh.frustumCulled = false;
    this.envScene.add(this.envMesh);
    const gr = new THREE.Mesh(
      new THREE.CircleGeometry(40, 24),
      (this.grMat = new THREE.MeshBasicMaterial({ fog: false })),
    );
    gr.rotation.x = -Math.PI / 2;
    gr.position.y = -2;
    this.envScene.add(gr);
    this.pm = new THREE.PMREMGenerator(renderer);
    const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 3));
    scene.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888877, 0.4);
    scene.add(this.hemi);
    sun.castShadow = q.shadow > 0;
    if (q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      const c = sun.shadow.camera,
        R = (this.R = q.shadowR);
      c.left = c.bottom = -R;
      c.right = c.top = R;
      c.near = 10;
      c.far = 1400;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.35;
      sun.shadow.radius = 2.2;
    }
    scene.fog = new THREE.FogExp2(0xffffff, 3e-5);
  }
  update(dt, focus, speed) {
    this.hour = (this.hour + (dt * speed) / 60 + 24) % 24;
    const T = {
        clear: [0.46, 0, 0, 1],
        cloudy: [0.72, 0, 0, 1.8],
        rain: [0.95, 1, 0, 6],
        snow: [0.95, 0, 1, 9],
        fog: [0.8, 0.25, 0, 90],
      }[this.weather],
      w = this.w,
      k = Math.min(1, dt * 0.6);
    w.cloud += (T[0] - w.cloud) * k;
    w.wet += (T[1] - w.wet) * k;
    w.snow += (T[2] - w.snow) * k;
    w.fog *= Math.pow(T[3] / w.fog, k);
    U.uWet.value = w.wet;
    U.uSnow.value = w.snow;
    const hh = this.hour,
      rise = 5.4,
      set = 20.4,
      a =
        hh > rise && hh < set
          ? ((hh - rise) / (set - rise)) * Math.PI
          : Math.PI + (((hh - set + 24) % 24) / (24 - set + rise)) * Math.PI,
      el = Math.sin(a),
      s = this.u.uSun.value
        .set(Math.cos(a), el * (el > 0 ? 0.95 : 0.6), 0.42 * Math.max(0.1, Math.abs(el)))
        .normalize(),
      e = s.y;
    const day = sm(-0.1, 0.22, e),
      gold = sm(-0.16, 0.02, e) * (1 - sm(0.08, 0.42, e)),
      night = 1 - sm(-0.14, 0.09, e),
      ov = sm(0.5, 0.95, w.cloud);
    U.uNight.value = night;
    let zen = mix(C(0.006, 0.011, 0.028), C(0.09, 0.24, 0.58), day),
      hor = mix(C(0.022, 0.03, 0.055), C(0.52, 0.68, 0.86), day);
    zen = mix(zen, C(0.13, 0.17, 0.36), gold * 0.55);
    hor = mix(hor, C(0.95, 0.5, 0.26), gold * 0.72);
    const g = C(0.5, 0.53, 0.57).multiplyScalar(0.05 + day * 0.9);
    zen = mix(zen, g.clone().multiplyScalar(0.7), ov * 0.9);
    hor = mix(hor, g, ov * 0.85);
    this.u.uZen.value.copy(zen);
    this.u.uHor.value.copy(hor);
    this.u.uGlow.value
      .copy(mix(C(1, 0.9, 0.7), C(1, 0.48, 0.16), gold))
      .multiplyScalar((1 - ov) * sm(-0.14, 0.05, e));
    this.u.uDisc.value = sm(-0.03, 0.02, e);
    this.u.uCloud.value = w.cloud;
    this.u.uLit.value
      .copy(mix(mix(C(0.03, 0.035, 0.05), C(1, 1, 1), day), C(1, 0.66, 0.5), gold * 0.8))
      .multiplyScalar(1 - ov * 0.35);
    this.scene.fog.color.copy(mix(hor, zen, 0.12));
    this.scene.fog.density = 2.6e-5 * w.fog * (1 + night * 0.4);
    const moon = e < 0.01,
      L = this.sun;
    L.color.copy(moon ? C(0.5, 0.64, 1) : mix(C(1, 0.96, 0.89), C(1, 0.58, 0.3), gold));
    L.intensity = moon
      ? 0.75 * (1 - sm(-0.2, -0.02, e)) * (1 - ov * 0.7) + 0.02
      : 4.6 * sm(0, 0.16, e) * (1 - ov * 0.88) + 0.03;
    const dir = moon ? new THREE.Vector3(-s.x, Math.max(0.5, -s.y), -s.z).normalize() : s.clone();
    if (dir.y < 0.07) {
      dir.y = 0.07;
      dir.normalize();
    }
    if (L.castShadow) {
      // snap to texels so shadows do not crawl
      const t = (2 * this.R) / L.shadow.mapSize.x,
        up = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0),
        x = new THREE.Vector3().crossVectors(up, dir).normalize(),
        y = new THREE.Vector3().crossVectors(dir, x),
        f = focus.clone(),
        sx = Math.round(f.dot(x) / t) * t - f.dot(x),
        sy = Math.round(f.dot(y) / t) * t - f.dot(y);
      f.addScaledVector(x, sx).addScaledVector(y, sy);
      L.target.position.copy(f);
      L.position.copy(f).addScaledVector(dir, 700);
    } else {
      L.target.position.copy(focus);
      L.position.copy(focus).addScaledVector(dir, 700);
    }
    this.hemi.intensity = 0.25 + 0.72 * day + night * 2.2;
    this.hemi.color.copy(zen).lerp(hor, 0.6);
    {
      const c = this.hemi.color,
        l = c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
      c.lerp(C(l * 1.04, l, l * 0.95), 0.6 * day);
    }
    this.hemi.groundColor.copy(hor).multiplyScalar(0.45);
    if (Math.abs(this.hour - this.envAt) > 0.25 || Math.abs(w.cloud - (this.envC ?? -9)) > 0.12) {
      this.envAt = this.hour;
      this.envC = w.cloud;
      this.grMat.color.copy(hor).multiplyScalar(0.35);
      const d = this.u.uDisc.value;
      this.u.uDisc.value = 0;
      this.u.uEnv.value = 1;
      const tm = this.r.toneMapping;
      this.r.toneMapping = THREE.NoToneMapping;
      const rt = this.pm.fromScene(this.envScene, 0, 0.1, 100);
      this.r.toneMapping = tm;
      this.u.uDisc.value = d;
      this.u.uEnv.value = 0;
      this.scene.environment = rt.texture;
      this.rt?.dispose();
      this.rt = rt;
      this.scene.environmentIntensity = 1;
    }
    this.night = night;
    this.day = day;
  }
}
