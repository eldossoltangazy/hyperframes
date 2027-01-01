import { SPECS } from "./vehicles.js";
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
// Arcade dynamics with real slip: velocity lives in world space, tyres pull it toward the heading.
export class Body {
  constructor(key, net, world) {
    this.net = net;
    this.w = world;
    this.set(key);
    this.x = this.y = this.z = 0;
    this.h = 0;
    this.vx = this.vz = this.vy = 0;
    this.g = {};
    this.pitch = this.roll = 0;
    this.sp = this.sr = this.vsp = this.vsr = 0;
    this.steer = 0;
    this.air = false;
    this.vf = 0;
    this.slip = 0;
    this.hit = 0;
    this.grip = 1;
  }
  set(key) {
    this.key = key;
    this.s = SPECS[key];
  }
  place(x, z, h, y) {
    this.x = x;
    this.z = z;
    this.h = h;
    this.vx = this.vz = this.vy = 0;
    this.y = this.net.ground(x, z, y ?? 1e9, this.g).y;
    this.steer = 0;
    this.alt = 0;
    if (this.key === "heli") this.y += 0;
  }
  step(dt, inp) {
    if (this.key === "heli") return this.fly(dt, inp);
    const n = Math.ceil(dt / 0.0125);
    for (let i = 0; i < n; i++) this.sub(dt / n, inp);
  }
  sub(dt, { gas, turn, hb }) {
    const s = this.s,
      fx = Math.sin(this.h),
      fz = Math.cos(this.h),
      rx = -fz,
      rz = fx;
    let vf = this.vx * fx + this.vz * fz,
      vs = this.vx * rx + this.vz * rz;
    const ab = Math.abs(vf),
      g = this.g,
      off = !g.road,
      mu = s.grip * this.grip * (off ? (s.off ? 0.85 : 0.6) : 1);
    const max = this.key === "horse" ? 0.7 : 0.62 / (1 + ab * 0.045 * (1 / Math.sqrt(s.grip)));
    this.steer += cl(turn * max - this.steer, -dt * 2.6, dt * 2.6);
    this.brake = false;
    if (!this.air) {
      let a = 0;
      const top = s.top * (off ? (s.off ? 0.75 : 0.45) : 1);
      if (gas > 0)
        a =
          vf < -0.5
            ? 11 * mu
            : gas *
              s.power *
              (1 - Math.pow(cl(vf / top, 0, 1.2), 1.7)) *
              Math.min(1, 0.55 + mu * 0.5);
      else if (gas < 0) {
        if (vf > 0.6) {
          a = gas * 11.5 * mu;
          this.brake = true;
        } else a = gas * s.power * 0.55 * (1 - cl(-vf / 11, 0, 1));
      }
      a -=
        vf * 0.02 +
        Math.sign(vf) * vf * vf * 0.0004 +
        (gas === 0 ? Math.sign(vf) * Math.min(0.9, ab * 2) : 0) +
        (off && ab > 4 ? Math.sign(vf) * (s.off ? 0.6 : 2) : 0);
      // gravity along the slope
      const e = 1.4,
        yf = this.net.T.y(this.x + fx * e, this.z + fz * e),
        yb = this.net.T.y(this.x - fx * e, this.z - fz * e),
        sl = g.off ? 0 : (yf - yb) / (2 * e);
      this.slope = sl;
      if (!(ab < 0.4 && gas === 0)) a -= 9.8 * sl * 0.55;
      else vf *= 0.8;
      if (hb) {
        a -= Math.sign(vf) * Math.min(7 * mu, ab / dt);
        this.brake = true;
      }
      vf += a * dt;
      let yaw = (-vf / s.wb) * Math.tan(this.steer);
      const ymax = (mu * 11.5 * (hb ? 1.7 : 1.08)) / Math.max(3, ab);
      yaw = cl(yaw, -ymax, ymax);
      this.yaw = yaw;
      this.h += yaw * dt;
      const fxx = Math.sin(this.h),
        fzz = Math.cos(this.h); // re-project: what is left sideways is slip
      const ox = fx * vf + rx * vs,
        oz = fz * vf + rz * vs;
      vf = ox * fxx + oz * fzz;
      vs = ox * -fzz + oz * fxx;
      const lat = mu * (hb ? 4.2 : 15 + 6 * s.grip) * dt;
      vs -= cl(vs, -lat, lat);
      this.slip = Math.abs(vs);
      this.vx = fxx * vf - fzz * vs;
      this.vz = fzz * vf + fxx * vs;
    } else this.vy -= 9.8 * dt;
    this.vf = vf;
    const px = this.x,
      pz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    this.net.ground(this.x, this.z, this.y, g);
    if (g.wall) {
      this.x = px;
      this.z = pz;
      this.hit = Math.max(this.hit, ab);
      this.vx *= -0.3;
      this.vz *= -0.3;
      this.net.ground(px, pz, this.y, g);
    }
    if (this.air) {
      if (this.y <= g.y) {
        const k = -this.vy;
        this.y = g.y;
        this.air = false;
        this.vsp += k * 0.25;
        if (k > 7) this.hit = Math.max(this.hit, k);
        this.vy = 0;
      }
    } else {
      const d = g.y - this.y,
        v = d / dt;
      if (d < -0.35 - ab * dt * 0.1 || (v < this.vy - 9.8 * dt * 2.2 && ab > 9 && d < -0.02)) {
        this.air = true;
        this.vy = Math.max(-2, Math.min(this.vy, 7));
      } else {
        this.vy += (v - this.vy) * Math.min(1, dt * 20);
        this.y = g.y;
      }
    }
    // hull contacts: three circles along the body
    const r = Math.min(s.W / 2, 1),
      L = s.L / 2 - r;
    for (const k of L > 0.9 ? [L, 0, -L] : [0]) {
      const sx = Math.sin(this.h),
        cz = Math.cos(this.h),
        c = this.w.collide(this.x + sx * k, this.z + cz * k, r, this.y + 0.5);
      if (!c) continue;
      this.x += c.x - (this.x + sx * k);
      this.z += c.z - (this.z + cz * k);
      const vn = this.vx * c.nx + this.vz * c.nz;
      if (vn < 0) {
        this.hit = Math.max(this.hit, -vn);
        this.vx -= c.nx * vn * 1.25;
        this.vz -= c.nz * vn * 1.25;
        const t = (sx * k * c.nz - cz * k * c.nx) * vn;
        this.h += cl(t * 0.0025, -0.03, 0.03);
      }
    }
    const ac = cl((this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h) - vf) / dt, -20, 20),
      wantP =
        this.key === "horse"
          ? 0
          : cl(
              -(this.brake ? -1 : gas > 0 ? 0.45 * gas : 0) *
                0.035 *
                Math.min(1, ab / 3 + (gas > 0 ? 1 : 0)),
              -0.05,
              0.05,
            ) +
            ac * 0,
      wantR =
        cl(((this.yaw || 0) * vf) / 9.8, -1, 1) *
        (this.key === "moto" ? -0.75 : this.key === "horse" ? -0.12 : 0.055);
    this.vsp += ((wantP - this.sp) * 90 - this.vsp * 11) * dt;
    this.sp = cl(this.sp + this.vsp * dt, -0.12, 0.12);
    this.vsr += ((wantR - this.sr) * 80 - this.vsr * 12) * dt;
    this.sr += this.vsr * dt;
  }
  fly(dt, { gas, turn, lift }) {
    const fx = Math.sin(this.h),
      fz = Math.cos(this.h);
    this.g = this.net.ground(this.x, this.z, this.y + 1, this.g);
    const fl = Math.max(this.g.y, this.w.roof(this.x, this.z, this.y)),
      h = this.y - fl,
      fly = h > 0.3;
    this.alt = h;
    this.vy += (lift * 11 - this.vy) * Math.min(1, dt * 1.6);
    const sp = this.s.top;
    this.h -= turn * dt * 1.25 * (fly ? 1 : 0.2);
    const tx = fly ? fx * gas * sp : 0,
      tz = fly ? fz * gas * sp : 0,
      k = Math.min(1, dt * (fly ? 0.55 : 4));
    this.vx += (tx - this.vx) * k;
    this.vz += (tz - this.vz) * k;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    if (this.y < fl) {
      if (this.vy < -7) this.hit = -this.vy;
      this.y = fl;
      this.vy = Math.max(0, this.vy);
    }
    this.vf = this.vx * fx + this.vz * fz;
    const c = this.w.collide(this.x, this.z, 2, this.y);
    if (c) {
      this.x = c.x;
      this.z = c.z;
      const vn = this.vx * c.nx + this.vz * c.nz;
      if (vn < 0) {
        this.hit = -vn;
        this.vx -= 1.5 * vn * c.nx;
        this.vz -= 1.5 * vn * c.nz;
      }
    }
    this.sp += ((fly ? gas * 0.26 : 0) - this.sp) * Math.min(1, dt * 2);
    this.sr +=
      ((fly ? turn * 0.3 * (0.3 + Math.abs(this.vf) / sp) : 0) - this.sr) * Math.min(1, dt * 2);
    this.slip = 0;
    this.air = false;
    this.steer = 0;
    this.brake = false;
  }
  // attitude from four ground probes
  pose(root, body, dt) {
    const s = this.s,
      fx = Math.sin(this.h),
      fz = Math.cos(this.h),
      a = s.wb / 2,
      b = s.W / 2,
      o = this._o ?? (this._o = {});
    let p = 0,
      r = 0;
    if (this.key !== "heli" && !this.air) {
      const q = (x, z) => this.net.ground(x, z, this.y + 0.6, o).y,
        f = q(this.x + fx * a, this.z + fz * a),
        k = q(this.x - fx * a, this.z - fz * a),
        R = q(this.x - fz * b, this.z + fx * b),
        L = q(this.x + fz * b, this.z - fx * b);
      p = Math.atan2(k - f, 2 * a);
      r = Math.atan2(L - R, 2 * b);
      if (Math.abs(r) > 0.5) r = 0;
      if (Math.abs(p) > 0.6) p = 0;
    }
    const k = Math.min(1, dt * 12);
    this.pitch += (p - this.pitch) * k;
    this.roll += (r - this.roll) * k;
    root.position.set(this.x, this.y, this.z);
    root.rotation.set(this.pitch, this.h, -this.roll * -1, "YXZ");
    body.rotation.x = this.sp;
    body.rotation.z = this.key === "heli" ? this.sr : this.sr;
  }
}
