import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ll } from "./geo.js";
import { U, patch } from "./materials.js";

// name kk / ru, position, arrival radius is handled by the game
export const PLACES = [
  ["Республика алаңы", "Площадь Республики", 43.23895, 76.9455, "★"],
  ["Қазақстан қонақ үйі", "Гостиница «Казахстан»", 43.24473, 76.95774, "★"],
  ["Көктөбе", "Кок-Тобе", 43.2333, 76.9752, "▲"],
  ["Алматы телемұнарасы", "Телебашня Алматы", 43.22871, 76.97631, "★"],
  ["Вознесенск соборы", "Вознесенский собор", 43.25878, 76.95316, "★"],
  ["28 панфиловшілер саябағы", "Парк 28 панфиловцев", 43.2592, 76.9555, "♣"],
  ["Орталық мешіт", "Центральная мечеть", 43.26831, 76.9531, "★"],
  ["Көк базар", "Зелёный базар", 43.26371, 76.95486, "◆"],
  ["Медеу мұз айдыны", "Каток Медеу", 43.15754, 77.059, "▲"],
  ["Шымбұлақ", "Шымбулак", 43.12826, 77.0805, "▲"],
  ["Есентай мұнарасы", "Esentai Tower", 43.21925, 76.92936, "◆"],
  ["Абай опера театры", "Театр оперы им. Абая", 43.24866, 76.94579, "★"],
  ["Республика сарайы", "Дворец Республики", 43.24323, 76.9594, "★"],
  ["Ғылым академиясы", "Академия наук", 43.24583, 76.95315, "★"],
  ["Орталық мұражай", "Центральный музей", 43.23588, 76.95074, "★"],
  ["Орталық стадион", "Центральный стадион", 43.23838, 76.92416, "●"],
  ["Тұңғыш Президент саябағы", "Парк Первого Президента", 43.1905, 76.8866, "♣"],
  ["Ботаникалық бақ", "Ботанический сад", 43.2215, 76.9135, "♣"],
  ["MEGA Alma-Ata", "MEGA Alma-Ata", 43.20173, 76.89212, "◆"],
  ["Dostyk Plaza", "Dostyk Plaza", 43.23344, 76.95674, "◆"],
  ["ЦУМ (Арбат)", "ЦУМ (Арбат)", 43.26229, 76.9414, "◆"],
  ["Алматы-1 вокзалы", "Вокзал Алматы-1", 43.34102, 76.94895, "●"],
  ["Алматы-2 вокзалы", "Вокзал Алматы-2", 43.27377, 76.93918, "●"],
  ["Алматы әуежайы", "Аэропорт Алматы", 43.3478, 77.0115, "✈"],
  ["Алматы Арена", "Алматы Арена", 43.26377, 76.81755, "●"],
  ["Халық Арена", "Халык Арена", 43.28716, 76.99019, "●"],
  ["Апорт Молл", "Апорт Молл", 43.2349, 76.77745, "◆"],
  ["Сайран көлі", "Озеро Сайран", 43.2405, 76.8735, "●"],
  ["Орбита", "Орбита", 43.1975, 76.8785, "●"],
].map(([kk, ru, a, o, i]) => {
  const [x, z] = ll(a, o);
  return { kk, ru, x, z, i };
});

const std = (c, r = 0.7, m = 0, o = {}) =>
  patch(
    new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o }),
    {
      vs: "varying vec3 vN9;",
      vsMain: "vN9 = normal;",
      fs: "varying vec3 vN9;",
      color:
        "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.9,.95), uSnow * step(.6, vN9.y) * .9);",
    },
    "lm",
  );
const win = (base, glass, bw, fh, wx, wy, lit = 0.4) =>
  patch(
    new THREE.MeshStandardMaterial({ color: base, roughness: 0.8 }),
    {
      vs: "varying vec3 vP; varying vec3 vN9;",
      vsMain: "vP = position; vN9 = normal;",
      fs: `varying vec3 vP; varying vec3 vN9; float gR; vec3 gE;`,
      color: `{ float u = abs(vN9.x) > abs(vN9.z) ? vP.z : vP.x; vec2 c = vec2(u / ${bw.toFixed(2)}, vP.y / ${fh.toFixed(2)}), i = floor(c), q = abs(fract(c) - .5), f = fwidth(c); float w = (1. - smoothstep(${(wx / 2).toFixed(3)} - f.x, ${(wx / 2).toFixed(3)} + f.x, q.x)) * (1. - smoothstep(${(wy / 2).toFixed(3)} - f.y, ${(wy / 2).toFixed(3)} + f.y, q.y)) * step(abs(vN9.y), .5); diffuseColor.rgb = mix(diffuseColor.rgb * (.85 + .25 * texture2D(tNoise, vec2(u, vP.y) / 23.).r), vec3(${new THREE.Color(glass).toArray().map((v) => v.toFixed(3))}), w); gR = mix(.8, .08, w); gE = w * step(1. - ${lit.toFixed(2)}, h21(i + 3.3)) * vec3(1., .7, .38) * uNight * (.5 + h21(i)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.9,.95), uSnow * step(.6, vN9.y) * .9); }`,
      rough: "roughnessFactor = gR;",
      emis: "totalEmissiveRadiance += gE;",
    },
    `win${bw}${fh}${wx}${wy}${lit}${glass}`,
  );
const G = {
  b: (w, h, d, x = 0, y = 0, z = 0, ry = 0) =>
    new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z),
  c: (a, b, h, x = 0, y = 0, z = 0, n = 32) =>
    new THREE.CylinderGeometry(a, b, h, n).translate(x, y + h / 2, z),
  s: (r, x, y, z, sy = 1) => new THREE.SphereGeometry(r, 32, 20).scale(1, sy, 1).translate(x, y, z),
  l: (pts, x = 0, y = 0, z = 0, n = 36) =>
    new THREE.LatheGeometry(
      pts.map((p) => new THREE.Vector2(...p)),
      n,
    ).translate(x, y, z),
};
const M = (gs, m) => {
  const o = new THREE.Mesh(
    mergeGeometries(
      gs.map((g) => {
        const k = g.index ? g.toNonIndexed() : g;
        return k;
      }),
    ),
    m,
  );
  o.castShadow = o.receiveShadow = true;
  return o;
};
const onion = (r, h) => [
  [r * 0.72, 0],
  [r * 0.95, h * 0.12],
  [r * 1.0, h * 0.26],
  [r * 0.9, h * 0.42],
  [r * 0.6, h * 0.6],
  [r * 0.26, h * 0.76],
  [r * 0.08, h * 0.9],
  [0.02, h * 1.1],
];
const dome = (r, h) =>
  [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.96, 1].map((t) => [
    r * Math.sqrt(1 - t * t) * (1 + 0.1 * Math.sin(t * 3.1)),
    h * t,
  ]);

export class Landmarks {
  constructor(scene, T, world) {
    this.T = T;
    this.items = [];
    this.t = 0;
    this.solids = [];
    const gold = std(0xd9a520, 0.25, 0.9),
      white = std(0xe9e6de, 0.6),
      conc = std(0xb9b5ab, 0.85),
      dark = std(0x24282c, 0.5, 0.4),
      red = std(0xb8332a, 0.5);
    const at = (lat, lon, ry = 0, dy = 0) => {
      const [x, z] = ll(lat, lon),
        g = new THREE.Group();
      g.position.set(x, T.y(x, z) + dy, z);
      g.rotation.y = ry;
      scene.add(g);
      this.items.push(g);
      return g;
    };
    const solid = (g, w, d, h, ox = 0, oz = 0) => {
      const c = Math.cos(g.rotation.y),
        s = Math.sin(g.rotation.y),
        q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => {
          const x = (a * w) / 2 + ox,
            z = (b * d) / 2 + oz;
          return [g.position.x + x * c + z * s, g.position.z - x * s + z * c];
        });
      this.solids.push({ p: new Float32Array(q.flat()), top: g.position.y + h });
    };
    const grid = 0.118; // the centre's street grid is turned a few degrees from north
    {
      // Hotel Kazakhstan, 102 m slab with the golden crown
      const g = at(43.24473, 76.95774, Math.PI / 2 - grid);
      const plan = (w, d, h, y) => {
        const s = new THREE.Shape(),
          n = 40;
        for (let i = 0; i <= n; i++) {
          const t = (i / n) * 6.28318,
            x = Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.45) * w,
            z = Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), 0.75) * d;
          if (i) s.lineTo(x, z);
          else s.moveTo(x, z);
        }
        return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false })
          .rotateX(-Math.PI / 2)
          .translate(0, y, 0);
      };
      g.add(
        M([plan(23, 9.5, 82, 8)], win(0xd8ccb0, 0x0d1820, 2.35, 3.15, 0.5, 0.62, 0.45)),
        M([G.b(74, 8, 42)], win(0xcfc6b2, 0x101a20, 4, 4, 0.8, 0.7, 0.7)),
        M([plan(22, 8.6, 5, 90)], win(0xb08a3c, 0x241a08, 1.5, 5, 0.5, 0.9, 0.9)),
      );
      const cr = [];
      for (let i = 0; i < 44; i++) {
        const t = (i / 44) * 6.28318,
          x = Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.45) * 22.6,
          z = Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), 0.75) * 9.2;
        cr.push(new THREE.ConeGeometry(1.15, 9.5, 4).translate(x, 99.5, z));
      }
      g.add(M(cr, std(0xe0aa2a, 0.28, 0.85, { emissive: 0x6a4208, emissiveIntensity: 0.6 })));
      solid(g, 74, 42, 100);
    }
    {
      // Almaty TV tower, 371.5 m
      const g = at(43.22871, 76.97631);
      g.add(
        M(
          [
            G.l(
              [
                [9.5, 0],
                [7.4, 40],
                [6.3, 90],
                [5.4, 146],
                [5.2, 146],
              ],
              0,
              0,
              0,
              12,
            ),
            G.l(
              [
                [5, 150],
                [4.4, 200],
                [3.6, 250],
                [2.2, 252],
              ],
              0,
              0,
              0,
              12,
            ),
          ],
          win(0xc8c6c0, 0x2b3338, 2.2, 7, 0.34, 0.6, 0.1),
        ),
        M(
          [
            G.l([
              [5.4, 140],
              [9.6, 146],
              [9.8, 158],
              [5, 161],
            ]),
            G.l([
              [4.2, 222],
              [7.6, 227],
              [7.6, 236],
              [3.6, 239],
            ]),
          ],
          win(0xd9dadb, 0x10202a, 2, 4.2, 0.85, 0.6, 0.8),
        ),
        M([G.c(1.1, 2, 40, 0, 252, 0, 8), G.c(0.5, 0.7, 26, 0, 318, 0, 8)], red),
        M([G.c(0.9, 1.1, 26, 0, 292, 0, 8), G.c(0.2, 0.4, 28, 0, 344, 0, 8)], white),
      );
      this.beacon = [150, 240, 292, 371].map((y) => {
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(1.5, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xff2a12 }),
        );
        b.position.y = y;
        g.add(b);
        return b;
      });
      solid(g, 18, 18, 370);
    }
    {
      // Ascension (Zenkov) cathedral
      const g = at(43.25878, 76.95316, -grid);
      const yl = win(0xe2bd62, 0x27323a, 3.4, 8.5, 0.3, 0.5, 0.4),
        tr = white,
        gr = std(0x4d7f63, 0.55, 0.1);
      g.add(
        M(
          [
            G.b(22, 15, 44),
            G.b(36, 15, 16, 0, 0, -3),
            G.b(9, 24, 9, 0, 0, 22),
            G.b(7, 31, 7, 0, 0, 22),
          ],
          yl,
        ),
        M(
          [
            G.b(23, 0.8, 45, 0, 7.4),
            G.b(23, 1, 45, 0, 14.6),
            G.b(37, 1, 17, 0, 14.6, -3),
            G.b(37, 0.8, 17, 0, 7.4, -3),
            G.b(9.8, 0.8, 9.8, 0, 23.6, 22),
            G.b(7.8, 0.8, 7.8, 0, 30.6, 22),
          ],
          tr,
        ),
      );
      const dr = [],
        dm = [],
        cs = [];
      for (const [x, z, r, y, h] of [
        [0, -3, 4.6, 15, 13],
        [7.5, 7, 2.1, 15, 8],
        [-7.5, 7, 2.1, 15, 8],
        [7.5, -14, 2.1, 15, 8],
        [-7.5, -14, 2.1, 15, 8],
        [15, -3, 1.9, 15, 5],
        [-15, -3, 1.9, 15, 5],
      ]) {
        dr.push(G.c(r * 0.82, r * 0.9, h, x, y, z, 8));
        dm.push(G.l(onion(r, r * 2.1), x, y + h, z));
        cs.push(
          G.b(0.16, 2.4, 0.16, x, y + h + r * 2.2, z),
          G.b(1.1, 0.16, 0.16, x, y + h + r * 2.2 + 1.5, z),
        );
      }
      dr.push(G.b(5, 4, 5, 0, 31.4, 22));
      dm.push(
        G.l(
          [
            [3.3, 0],
            [1.4, 7],
            [0.5, 11],
            [0.02, 12],
          ],
          0,
          35.4,
          22,
          8,
        ),
        G.l(onion(1, 2.2), 0, 46, 22),
      );
      cs.push(G.b(0.16, 2.6, 0.16, 0, 48.2, 22), G.b(1.1, 0.16, 0.16, 0, 49.8, 22));
      g.add(
        M(dr, yl),
        M(
          dm,
          patch(
            new THREE.MeshStandardMaterial({
              color: 0xffffff,
              roughness: 0.45,
              metalness: 0.15,
              side: 2,
            }),
            {
              vs: "varying vec3 vP;",
              vsMain: "vP = position;",
              fs: "varying vec3 vP;",
              color:
                "{ float a = atan(vP.z - floor(vP.z / 30.) * 30., vP.x) * 3.; float k = step(.5, fract(vP.y * .55 + (vP.x + vP.z) * .55)) ; float k2 = step(.5, fract(vP.y * .55 - (vP.x - vP.z) * .55)); diffuseColor.rgb = mix(vec3(.16,.36,.27), vec3(.78,.62,.22), abs(k - k2)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.9,.95), uSnow * .5); }",
            },
            "zdome",
          ),
        ),
        M(cs, gold),
        M([G.b(23, 2.5, 45, 0, 15.5)], gr),
      );
      solid(g, 24, 48, 40);
      solid(g, 37, 17, 30, 0, -3);
    }
    {
      // Central mosque
      const g = at(43.26831, 76.9531, -grid);
      g.add(
        M(
          [G.b(44, 15, 44), G.b(20, 19, 6, 0, 0, 22)],
          win(0xeeebe3, 0x1c3a4a, 5.5, 15, 0.42, 0.66, 0.6),
        ),
        M([G.c(11.5, 11.5, 6, 0, 15)], white),
      );
      const gd = [G.l(dome(12.2, 15), 0, 21)],
        bl = [];
      for (const x of [1, -1])
        for (const z of [1, -1]) gd.push(G.l(dome(4, 5), x * 16, 17, z * 16));
      gd.push(G.b(0.3, 4, 0.3, 0, 36));
      const mn = [];
      for (const [x, z, h] of [
        [24, 24, 47],
        [-24, 24, 38],
        [24, -24, 38],
        [-24, -24, 38],
      ]) {
        mn.push(
          G.c(1.5, 2, h * 0.72, x, 0, z, 16),
          G.c(2.5, 1.7, 1.4, x, h * 0.72, z, 16),
          G.c(1.2, 1.3, h * 0.17, x, h * 0.74, z, 16),
        );
        gd.push(
          G.l(
            [
              [1.7, 0],
              [1.2, 2.2],
              [0.3, 4.6],
              [0.02, 6.5],
            ],
            x,
            h * 0.91,
            z,
            16,
          ),
        );
      }
      bl.push(G.c(11.7, 11.7, 1.2, 0, 19.6), G.b(44.4, 1, 44.4, 0, 14));
      g.add(M(mn, white), M(gd, std(0xdcaa38, 0.22, 0.95)), M(bl, std(0x1f6f9c, 0.4)));
      solid(g, 48, 48, 30);
    }
    {
      // Independence monument: stele with the Golden Man
      const g = at(43.23868, 76.94552, -grid);
      g.add(
        M(
          [G.c(9, 9.6, 1, 0, 0, 0, 8), G.c(6.5, 7, 1, 0, 1, 0, 8), G.b(3, 3, 3, 0, 2)],
          std(0x8c8a86, 0.35),
        ),
        M([G.c(0.95, 1.25, 20, 0, 5, 0, 8)], white),
        M(
          [
            new THREE.CapsuleGeometry(0.42, 1.3, 6, 12).translate(0, 28.2, 0),
            G.s(0.34, 0, 29.6, 0),
            new THREE.ConeGeometry(0.3, 1.5, 12).translate(0, 30.6, 0),
            new THREE.CapsuleGeometry(0.5, 2, 6, 12).rotateX(Math.PI / 2).translate(0, 26.5, 0),
            new THREE.BoxGeometry(3.6, 0.08, 1.2).rotateZ(0.4).translate(1.5, 27.2, 0),
            new THREE.BoxGeometry(3.6, 0.08, 1.2).rotateZ(-0.4).translate(-1.5, 27.2, 0),
            G.c(1.5, 1.1, 0.8, 0, 25, 0, 16),
          ],
          gold,
        ),
      );
      solid(g, 9, 9, 28);
      for (const s of [1, -1]) {
        const st = M(
          Array.from({ length: 5 }, (_, i) =>
            G.b(5, 3.4, 0.7, s * (20 + i * 8), 0, 7 + i * 1.3, -s * 0.16),
          ),
          std(0x5d4a35, 0.45, 0.5),
        );
        g.add(st);
      }
    }
    {
      // First President's park gate
      const g = at(43.1917, 76.8866);
      const c = [];
      for (let i = -9; i <= 9; i++) {
        const t = i * 0.13,
          x = Math.sin(t) * 62,
          z = (1 - Math.cos(t)) * 62;
        c.push(G.c(1, 1.1, 13, x, 2, z, 14), G.b(3, 1, 3, x, 1.2, z));
      }
      const arc = Array.from({ length: 36 }, (_, i) => {
        const t = (i - 17.5) * 0.0685;
        return G.b(4.5, 2.6, 4, Math.sin(t) * 62, 15, (1 - Math.cos(t)) * 62, -t);
      });
      g.add(M(c, white), M(arc, white));
    }
    {
      // Medeu rink: 10 500 m² of ice between the slopes
      const [cx, cz] = ll(43.15754, 77.059),
        g = at(43.15754, 77.059, 0.72);
      let y = 0;
      for (let i = 0; i < 12; i++)
        y = Math.max(y, T.y(cx + Math.cos(i / 1.91) * 48, cz + Math.sin(i / 1.91) * 48));
      g.position.y = y + 0.6;
      const sh = (a, b) => {
        const s = new THREE.Shape();
        s.absarc(a, 0, b, -Math.PI / 2, Math.PI / 2);
        s.absarc(-a, 0, b, Math.PI / 2, 1.5 * Math.PI);
        return s;
      };
      const ex = (s, h, y) =>
        new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 40 })
          .rotateX(-Math.PI / 2)
          .translate(0, y, 0);
      g.add(
        M([ex(sh(52, 34), 24, -24)], conc),
        M([ex(sh(52, 31), 0.15, 0)], std(0xdcecf5, 0.08)),
        M([ex(sh(48, 19), 0.12, 0.1)], std(0xc2dbe9, 0.1)),
      );
      const st = [];
      for (let k = 0; k < 9; k++) st.push(G.b(104, 1, 1.5, 0, k * 0.9, 38 + k * 1.5));
      g.add(
        M(st, std(0x9aa7b3, 0.8)),
        M(
          [
            G.b(104, 0.6, 15, 0, 14, 46),
            ...[-50, -25, 0, 25, 50].map((x) => G.b(1, 15, 1, x, 0, 52)),
            G.b(110, 24, 4, 0, -12, 54),
          ],
          white,
        ),
      );
      for (const x of [-60, 60])
        for (const z of [-36, 36]) {
          g.add(M([G.c(0.5, 0.8, 32, x, 0, z, 8), G.b(7, 4, 0.6, x, 31, z)], dark));
          const l = new THREE.Mesh(
            new THREE.BoxGeometry(6.4, 3.4, 0.2).translate(x, 33, z - Math.sign(z) * 0.4),
            (this.fl ??= new THREE.MeshStandardMaterial({
              color: 0x999999,
              emissive: 0xeaf4ff,
              emissiveIntensity: 0,
            })),
          );
          g.add(l);
        }
      solid(g, 172, 68, 0.5);
    }
    {
      // Ferris wheel on Kok-Tobe
      const g = at(43.2322, 76.9765, 0.6);
      this.wheel = new THREE.Group();
      this.wheel.position.y = 17;
      const r = [
        new THREE.TorusGeometry(14, 0.16, 8, 64).translate(0, 0, 1),
        new THREE.TorusGeometry(14, 0.16, 8, 64).translate(0, 0, -1),
      ];
      for (let i = 0; i < 16; i++)
        r.push(new THREE.BoxGeometry(0.12, 28, 0.12).rotateZ((i * Math.PI) / 16));
      this.wheel.add(M(r, white));
      this.cab = [];
      for (let i = 0; i < 16; i++) {
        const c = M(
          [
            new THREE.CylinderGeometry(0.9, 0.7, 1.7, 12),
            new THREE.ConeGeometry(1.1, 0.6, 12).translate(0, 1.3, 0),
          ],
          std([0xd8392b, 0xe8a51c, 0x2b7fd8, 0x35a35a][i % 4], 0.4),
        );
        this.cab.push(c);
        this.wheel.add(c);
      }
      g.add(
        this.wheel,
        M(
          [1, -1].flatMap((s) => [
            new THREE.BoxGeometry(0.5, 19, 0.5).rotateZ(0.42).translate(3.9, 8.6, s * 2),
            new THREE.BoxGeometry(0.5, 19, 0.5).rotateZ(-0.42).translate(-3.9, 8.6, s * 2),
          ]),
          dark,
        ),
      );
      solid(g, 10, 5, 16);
    }
    // gondolas on their real alignments
    this.cars = [];
    for (const [a, b, n, hang, cl] of [
      [[43.24234, 76.959], [43.23416, 76.97567], 10, 24, 0xc22a22],
      [[43.162795, 77.0515342], [43.14549, 77.06613], 16, 22, 0xe0392e],
      [[43.14549, 77.06613], [43.12826, 77.08067], 16, 22, 0xe0392e],
    ]) {
      const A = ll(...a),
        Bb = ll(...b),
        L = Math.hypot(Bb[0] - A[0], Bb[1] - A[1]),
        N = Math.max(3, Math.round(L / 230)),
        P = [];
      for (let i = 0; i <= N; i++) {
        const x = A[0] + ((Bb[0] - A[0]) * i) / N,
          z = A[1] + ((Bb[1] - A[1]) * i) / N;
        P.push(new THREE.Vector3(x, T.y(x, z) + (i === 0 || i === N ? 7 : hang), z));
      }
      for (let it = 0; it < 30; it++)
        for (let i = 1; i < N; i++) {
          const m = (P[i - 1].y + P[i + 1].y) / 2;
          P[i].y = Math.max(P[i].y, m - 9);
        }
      const dx = -(Bb[1] - A[1]) / L,
        dz = (Bb[0] - A[0]) / L,
        q = (s, sd) => {
          const u = Math.min(N - 1e-4, Math.max(0, s * N)),
            i = Math.floor(u),
            t = u - i;
          return new THREE.Vector3()
            .lerpVectors(P[i], P[i + 1], t)
            .add(new THREE.Vector3(dx * 3 * sd, -4 * 5 * t * (1 - t) * 0.5, dz * 3 * sd));
        };
      for (const sd of [1, -1]) {
        const c = new THREE.CatmullRomCurve3(
          Array.from({ length: N * 8 + 1 }, (_, i) => q(i / (N * 8), sd)),
        );
        const o = new THREE.Mesh(new THREE.TubeGeometry(c, N * 10, 0.07, 4), dark);
        scene.add(o);
      }
      const tw = [];
      for (let i = 1; i < N; i++) {
        const p = P[i],
          h = p.y - T.y(p.x, p.z) + 1;
        tw.push(
          G.c(0.5, 0.9, h, p.x - A[0], p.y - h, p.z - A[1], 8),
          G.b(7, 0.6, 0.9, p.x - A[0], p.y, p.z - A[1], -Math.atan2(dz, dx)),
        );
      }
      const t = M(tw, std(0x8e979c, 0.5, 0.5));
      t.position.set(A[0], 0, A[1]);
      scene.add(t);
      const gl = std(0x1b2a33, 0.1, 0.2),
        bd = std(cl, 0.3, 0.2),
        k = mergeGeometries(
          [G.b(2, 1, 2.4, 0, -4.2), G.b(2, 0.25, 2.4, 0, -2), G.b(0.1, 2.2, 0.1, 0, -1.8)].map(
            (g) => g.toNonIndexed(),
          ),
        ),
        w = G.b(1.9, 1.3, 2.3, 0, -3.25);
      const I = [new THREE.InstancedMesh(k, bd, n * 2), new THREE.InstancedMesh(w, gl, n * 2)];
      I.forEach((o) => {
        o.frustumCulled = false;
        o.castShadow = true;
        scene.add(o);
      });
      this.cars.push({ I, q, n, L, ry: Math.atan2(Bb[0] - A[0], Bb[1] - A[1]) });
    }
    // register solids with the world's collision cells
    this.solids.forEach((s, i) => {
      const o = { h: -1, id: -1 - i, p: s.p, ox: 0, oz: 0, top: s.top };
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (let k = 0; k < 8; k += 2) {
        a = Math.min(a, s.p[k]);
        c = Math.max(c, s.p[k]);
        b = Math.min(b, s.p[k + 1]);
        d = Math.max(d, s.p[k + 1]);
      }
      for (let u = Math.floor(a / 32); u <= Math.floor(c / 32); u++)
        for (let v = Math.floor(b / 32); v <= Math.floor(d / 32); v++) {
          const k = u * 4096 + v;
          (world.cells.get(k) || world.cells.set(k, []).get(k)).push(o);
        }
    });
  }
  update(dt, cam) {
    this.t += dt;
    const m = new THREE.Matrix4(),
      e = new THREE.Euler(),
      q = new THREE.Quaternion(),
      one = new THREE.Vector3(1, 1, 1);
    for (const g of this.items) {
      const d = Math.hypot(g.position.x - cam.x, g.position.z - cam.z);
      g.visible = d < 9000;
    }
    this.wheel.rotation.z = this.t * 0.06;
    this.cab.forEach((c, i) => {
      const a = (i / 16) * 6.28318;
      c.position.set(Math.cos(a) * 14, Math.sin(a) * 14, 0);
      c.rotation.z = -this.wheel.rotation.z;
    });
    this.beacon.forEach(
      (b, i) => (b.visible = U.uNight.value > 0.1 && (this.t + i * 0.2) % 2 < 1.2),
    );
    this.fl.emissiveIntensity = U.uNight.value * 9;
    for (const c of this.cars) {
      for (let i = 0; i < c.n * 2; i++) {
        const sd = i < c.n ? 1 : -1;
        let s = ((i % c.n) / c.n + (this.t * 5) / c.L) % 1;
        const p = c.q(sd > 0 ? s : 1 - s, sd);
        q.setFromEuler(e.set(0, c.ry, 0));
        m.compose(p, q, one);
        c.I.forEach((o) => o.setMatrixAt(i, m));
      }
      c.I.forEach((o) => (o.instanceMatrix.needsUpdate = true));
    }
  }
}
