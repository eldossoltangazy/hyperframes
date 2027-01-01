import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patch, rnd } from "./materials.js";
// 0 broadleaf (elm/oak), 1 Lombardy poplar, 2 Tian Shan spruce, 3 shrub
const leafTex = (kind) => {
  const n = 256,
    c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d");
  if (kind === 2) {
    for (let k = 0; k < 60; k++) {
      const y = (k / 60) * n,
        w = n * 0.47 * (0.35 + 0.65 * (k / 60));
      for (const s of [1, -1])
        for (let i = 0; i < 5; i++) {
          g.strokeStyle = `hsl(${128 + rnd() * 26},${22 + rnd() * 16}%,${12 + rnd() * 17}%)`;
          g.lineWidth = 2 + rnd() * 2.5;
          g.beginPath();
          g.moveTo(n / 2, y - 8);
          g.quadraticCurveTo(
            n / 2 + s * w * 0.5,
            y,
            n / 2 + s * w * (0.6 + rnd() * 0.4),
            y + 10 + rnd() * 16,
          );
          g.stroke();
        }
    }
  } else
    // leaves grow along twigs, so the outline is ragged and light comes through
    for (let b = 0; b < 15; b++) {
      const a = (b / 15) * 6.283 + rnd() * 0.35,
        len = n * (0.3 + rnd() * 0.19),
        bend = (rnd() - 0.5) * 0.9,
        at = (t) => [
          n / 2 + Math.cos(a + bend * t) * len * t,
          n / 2 + Math.sin(a + bend * t) * len * t,
        ];
      g.strokeStyle = "hsl(40,18%,20%)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(n / 2, n / 2);
      g.lineTo(...at(0.5));
      g.lineTo(...at(0.95));
      g.stroke();
      const shade = rnd() * 9;
      for (let i = 0; i < 34; i++) {
        const t = 0.12 + 0.9 * Math.pow(rnd(), 0.75),
          [x, y] = at(t),
          w = (1.15 - t) * 22 + 7;
        g.save();
        g.translate(x + (rnd() - 0.5) * w, y + (rnd() - 0.5) * w);
        g.rotate(a + (rnd() - 0.5) * 2.6);
        g.fillStyle = `hsl(${(kind === 3 ? 76 : 82) + rnd() * 24},${26 + rnd() * 20}%,${15 + shade + rnd() * 20}%)`;
        g.beginPath();
        g.ellipse(0, 0, 5.5 + rnd() * 4, 2.4 + rnd() * 1.8, 0, 0, 7);
        g.fill();
        g.restore();
      }
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
function card(w, h, p, n, roll, up = 0) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed(),
    q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(...n).normalize(),
    );
  g.rotateZ(roll);
  g.applyQuaternion(q);
  g.translate(...p);
  const N = g.attributes.normal,
    P = g.attributes.position;
  for (let i = 0; i < N.count; i++) {
    const v = new THREE.Vector3(P.getX(i), (P.getY(i) - up) * 0.9 + 0.8, P.getZ(i)).normalize();
    N.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
function make(kind) {
  const leaves = [],
    H = [9.5, 17, 16, 1.7][kind];
  const lobes = Array.from({ length: 7 }, (_, i) => {
    const a = i * 2.4;
    return [
      Math.cos(a) * 1.75,
      4.9 + (i % 4) * 0.95 + rnd() * 0.5,
      Math.sin(a) * 1.75,
      1.25 + rnd() * 0.55,
    ];
  });
  if (kind === 0) {
    for (let i = 0; i < 126; i++) {
      const L = lobes[i % 7],
        y = 1 - 2 * ((Math.floor(i / 7) + 0.5) / 18),
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996,
        d = [Math.cos(a) * r, y, Math.sin(a) * r],
        q = 0.6 + rnd() * 0.45,
        p = [L[0] + d[0] * L[3] * q, L[1] + d[1] * L[3] * q, L[2] + d[2] * L[3] * q],
        s = 1.75 + rnd() * 0.9;
      leaves.push(
        card(
          s,
          s,
          p,
          [
            d[0] + (rnd() - 0.5) * 0.9,
            d[1] * 0.8 + (rnd() - 0.5) * 0.9,
            d[2] + (rnd() - 0.5) * 0.9,
          ],
          rnd() * 6.3,
          5.8,
        ),
      );
    }
  } else if (kind === 2) {
    for (let k = 0; k < 15; k++) {
      const t = 1 - Math.pow(1 - k / 15, 1.35),
        y = 1.3 + t * 14.2,
        r = 3.0 * (1 - t) + 0.42;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.283 + k * 0.7,
          g = new THREE.PlaneGeometry(r * 1.45, r * 1.25).toNonIndexed();
        g.translate(0, -r * 0.55, 0);
        g.rotateX(-0.95);
        g.rotateY(a);
        g.translate(0, y + 0.9, 0);
        const N = g.attributes.normal,
          P = g.attributes.position;
        for (let q = 0; q < N.count; q++) {
          const v = new THREE.Vector3(P.getX(q), 1.3, P.getZ(q)).normalize();
          N.setXYZ(q, v.x, v.y, v.z);
        }
        leaves.push(g);
      }
    }
    leaves.push(
      card(0.9, 2.4, [0, 15.6, 0], [1, 0, 0], 0),
      card(0.9, 2.4, [0, 15.6, 0], [0, 0, 1], 0),
    );
  } else {
    const n = [54, 92, 20][kind === 3 ? 2 : kind],
      cy = [6.1, 9.3, 0.8][kind === 3 ? 2 : kind],
      rx = [3.1, 1.15, 0.9][kind === 3 ? 2 : kind],
      ry = [3.1, 7.6, 0.7][kind === 3 ? 2 : kind],
      sz = [2.9, 2.5, 1.2][kind === 3 ? 2 : kind];
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996,
        k = 0.55 + rnd() * 0.5,
        sh = kind === 1 ? 1 - 0.3 * y : 1,
        p = [Math.cos(a) * r * rx * k * sh, cy + y * ry * k, Math.sin(a) * r * rx * k * sh],
        s = sz * (0.75 + rnd() * 0.5);
      leaves.push(
        card(
          s,
          s,
          p,
          [
            p[0] + (rnd() - 0.5) * 2,
            ((p[1] - cy) / ry) * rx * 0.6 + (rnd() - 0.5) * 1.2,
            p[2] + (rnd() - 0.5) * 2,
          ],
          rnd() * 6.3,
          cy,
        ),
      );
    }
  }
  const trunk =
    kind === 3
      ? null
      : mergeGeometries([
          new THREE.CylinderGeometry(0.08, [0.24, 0.26, 0.27][kind], H * 0.62, 7)
            .translate(0, H * 0.31, 0)
            .toNonIndexed(),
          ...(kind === 0
            ? [0, 2.1, 4.2].map((a) =>
                new THREE.CylinderGeometry(0.04, 0.1, 3, 5)
                  .translate(0, 1.5, 0)
                  .rotateZ(0.6)
                  .rotateY(a)
                  .translate(0, 2.9, 0)
                  .toNonIndexed(),
              )
            : []),
        ]);
  return { leaves: mergeGeometries(leaves), trunk, H };
}
export function makeFlora(renderer) {
  const sway =
    "vec3 wp_ = vec3(0.); wp_ = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz; float sw_ = position.y * .004; transformed.x += sin(uTime * 1.3 + wp_.x) * sw_ + sin(uTime * 3.1 + position.y * 2. + wp_.z) * .02; vH = h_(wp_.xz); vNY = normal.y;";
  const vs =
    "uniform float uTime; varying float vH; varying float vNY; float h_(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }";
  const tint =
    "diffuseColor.rgb *= mix(vec3(.78, .86, .7), vec3(1.25, 1.14, .9), vH); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .95), uSnow * smoothstep(.2, .7, vNY) * .85);";
  // street trees are limewashed to about a metre, as everywhere in the city
  const trunkM = patch(
      new THREE.MeshStandardMaterial({ color: 0x4b4035, roughness: 1 }),
      {
        vs: "varying vec3 vT;",
        vsMain: "vT = vec3(position.y, instanceMatrix[3].y, position.x + position.z);",
        fs: "varying vec3 vT;",
        color:
          "diffuseColor.rgb *= .75 + .5 * texture2D(tNoise, vec2(vT.z * .9, vT.x * .12)).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .71, .67), step(vT.x, 1.05) * step(vT.y, 1150.));",
      },
      "trunk",
    ),
    out = [],
    cam = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 100),
    sc = new THREE.Scene();
  sc.add(new THREE.AmbientLight(0xffffff, 2.2));
  const sl = new THREE.DirectionalLight(0xffffff, 1.3);
  sl.position.set(0.4, 1, 0.8);
  sc.add(sl);
  for (let k = 0; k < 4; k++) {
    const g = make(k),
      map = leafTex(k),
      leafM = patch(
        new THREE.MeshStandardMaterial({
          map,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.85,
        }),
        {
          vs,
          vsMain: sway,
          fs: "varying float vH; varying float vNY;",
          color: tint,
          lit: "reflectedLight.directSpecular = vec3(0.); reflectedLight.indirectSpecular *= .25;",
        },
        "leaf",
      );
    leafM.shadowSide = THREE.DoubleSide;
    const W = [9.5, 4.6, 7.6, 2.8][k],
      Hh = [10.8, 18.4, 17.4, 2][k];
    // bake the far impostor from the very same tree
    const rt = new THREE.WebGLRenderTarget(128, 256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: THREE.SRGBColorSpace,
    });
    const plain = new THREE.MeshLambertMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide }),
      a = new THREE.Mesh(g.leaves, plain);
    sc.add(a);
    let b;
    if (g.trunk) {
      b = new THREE.Mesh(g.trunk, new THREE.MeshLambertMaterial({ color: 0x4b4035 }));
      sc.add(b);
    }
    cam.left = -W / 2;
    cam.right = W / 2;
    cam.top = Hh;
    cam.bottom = 0;
    cam.position.set(0, 0, 40);
    cam.updateProjectionMatrix();
    const tm = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    const cc = new THREE.Color();
    renderer.getClearColor(cc);
    const ca = renderer.getClearAlpha();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x2c3a1c, 0);
    renderer.clear();
    renderer.render(sc, cam);
    renderer.setRenderTarget(null);
    renderer.setClearColor(cc, ca);
    renderer.toneMapping = tm;
    sc.remove(a);
    if (b) sc.remove(b);
    const imp = mergeGeometries(
        [0, Math.PI / 2].map((r) =>
          new THREE.PlaneGeometry(W, Hh).translate(0, Hh / 2, 0).rotateY(r),
        ),
      ),
      N = imp.attributes.normal,
      P = imp.attributes.position;
    for (let i = 0; i < N.count; i++) {
      const v = new THREE.Vector3(P.getX(i), Hh * 0.45, P.getZ(i)).normalize();
      N.setXYZ(i, v.x, v.y, v.z);
    }
    const impM = patch(
      new THREE.MeshStandardMaterial({
        map: rt.texture,
        alphaTest: 0.33,
        side: THREE.DoubleSide,
        roughness: 0.9,
      }),
      {
        vs,
        vsMain: sway.replace(".02;", ".0;"),
        fs: "varying float vH; varying float vNY;",
        color: tint,
        lit: "reflectedLight.directSpecular = vec3(0.); reflectedLight.indirectSpecular *= .25;",
      },
      "imp",
    );
    out.push({ leaves: g.leaves, trunk: g.trunk, leafM, trunkM, imp, impM });
  }
  return out;
}
