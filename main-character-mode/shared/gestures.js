// Turns hand + face landmarks into "this power was triggered" events.
// Every distance is measured in hand-sizes or face-widths, so it works near or far from the camera.
(() => {
  const MCM = (globalThis.__MCM ||= {});
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const FINGERS = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };

  // lm: 21 {x,y,z} normalised points. Returns finger states in aspect-corrected space.
  function readHand(lm, aspect) {
    const p = lm.map((q) => ({ x: q.x * aspect, y: q.y, z: (q.z || 0) * aspect }));
    const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const size = Math.max(d3(p[0], p[9]), d3(p[5], p[17]) * 1.1, 1e-4);
    const h = { p, size, palm: mid(p[0], p[9]), up: {}, down: {} };
    for (const [name, [m, k, j, t]] of Object.entries(FINGERS)) {
      const a = [p[k].x - p[m].x, p[k].y - p[m].y, p[k].z - p[m].z];
      const b = [p[t].x - p[k].x, p[t].y - p[k].y, p[t].z - p[k].z];
      const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
      const reach = d3(p[t], p[0]) / Math.max(d3(p[k], p[0]), 1e-4);
      h.up[name] = cos > 0.72 && reach > 1.12;
      h.down[name] = cos < 0.35 || reach < 1.0;
    }
    h.up.thumb = d3(p[4], p[17]) > d3(p[2], p[17]) * 1.12;
    // A fist seen at an angle often has one finger misread, so three clear curls and no raised finger is enough.
    const curled = Object.values(h.down).filter(Boolean).length;
    h.fist = curled >= 3 && !h.up.index && !h.up.middle && !h.up.ring && !h.up.pinky;
    h.open = h.up.index && h.up.middle && h.up.ring && h.up.pinky && p[12].y < p[0].y;
    return h;
  }

  function readFace(f, aspect) {
    if (!f) return null;
    const at = (i) => ({ x: f[i * 3] * aspect, y: f[i * 3 + 1] });
    const a = at(234), b = at(454), top = at(10), chin = at(152);
    return {
      width: Math.max(dist(a, b), dist(top, chin) * 0.72, 1e-4), height: dist(top, chin), top, chin,
      eyes: [mid(at(33), at(133)), mid(at(362), at(263))],
      temples: [at(127), at(21), at(356), at(251)],
      center: mid(a, b),
    };
  }

  // Held poses. Order matters: the more specific pose is tested first.
  function heldPose(hands, face) {
    if (hands.length === 2) {
      const [a, b] = hands, size = (a.size + b.size) / 2;
      if (a.open && b.open) return { id: 'rings', at: [a.palm, b.palm] };
      if (a.fist && b.fist) {
        const near = dist(a.palm, b.palm) < size * 3.0, c = mid(a.palm, b.palm);
        const underChin = !face || (c.y > face.chin.y - face.height * 0.25 && Math.abs(c.x - face.chin.x) < face.width * 1.1);
        return near && underChin ? { id: 'mask', at: [a.palm, b.palm] } : null;
      }
    }
    for (const h of hands) {
      const { up, down, p, size } = h;
      if (up.index && up.middle && up.ring && !up.pinky && down.pinky) return { id: 'claws', at: [p[12]] };
      if (face && up.index && down.ring && down.pinky) {
        const spread = dist(p[8], p[12]) / size;
        const eyeGap = Math.min(...face.eyes.map((e) => dist(mid(p[8], p[12]), e))) / face.width;
        if (up.middle && spread > 0.38 && eyeGap < 0.8) return { id: 'optic', at: [mid(p[8], p[12])] };
        const temple = Math.min(...face.temples.map((t) => dist(p[8], t))) / face.width;
        if (temple < 0.4 && (down.middle || spread < 0.3)) return { id: 'telepath', at: [p[8]] };
      }
      if (face && h.fist && p[9].y < face.top.y + face.height * 0.1 && p[0].y < face.chin.y) {
        return { id: 'bifrost', at: [h.palm] };
      }
    }
    return null;
  }

  class CircleDetector {
    constructor() { this.reset(); }
    reset() { this.pts = []; this.progress = 0; }
    // Total angle swept around the centre of the last two seconds of fingertip travel.
    push(pt, t) {
      const last = this.pts[this.pts.length - 1];
      if (last && (t - last.t > 0.35 || dist(last, pt) > 0.35)) this.reset();
      if (!last || dist(last, pt) > 0.006) this.pts.push({ x: pt.x, y: pt.y, t });
      while (this.pts.length && t - this.pts[0].t > 2.4) this.pts.shift();
      this.progress = 0;
      const n = this.pts.length;
      if (n < 8) return null;
      // Walk back from the newest point so a wobbly lead-in can't spoil a good circle.
      for (let start = 0; start <= n - 8; start += 2) {
        const s = this.pts.slice(start);
        const xs = s.map((q) => q.x), ys = s.map((q) => q.y);
        const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
        const rs = s.map((q) => dist(q, c));
        const r = rs.reduce((a, b) => a + b) / rs.length;
        const dev = Math.sqrt(rs.reduce((a, b) => a + (b - r) ** 2, 0) / rs.length) / r;
        if (r < 0.055 || dev > 0.33) continue;
        let sum = 0, travel = 0;
        for (let i = 1; i < s.length; i++) {
          let d = Math.atan2(s[i].y - c.y, s[i].x - c.x) - Math.atan2(s[i - 1].y - c.y, s[i - 1].x - c.x);
          if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
          sum += d; travel += Math.abs(d);
        }
        if (Math.abs(sum) < travel * 0.8) continue;
        this.progress = Math.max(this.progress, Math.min(1, Math.abs(sum) / (Math.PI * 1.85)));
        if (this.progress >= 1) { this.reset(); return { center: c, radius: r }; }
      }
      return null;
    }
  }

  class SnapDetector {
    constructor() { this.reset(); }
    reset() { this.since = 0; this.ready = null; this.seen = 0; }
    // Called every frame, hand or no hand, so a half-made snap is forgotten once the hand leaves.
    expire(t) { if (this.seen && t - this.seen > 0.35) this.reset(); }
    // Ready: thumb pressed to a raised middle fingertip. Snap: the tip then drops into the palm fast.
    // Simply letting go moves the tip away from the palm instead, so it does not count.
    push(h, t) {
      this.seen = t;
      const pinch = dist(h.p[4], h.p[12]) / h.size, reach = dist(h.p[12], h.p[0]) / h.size;
      if (pinch < 0.36 && reach > 1.0) {
        if (!this.since) this.since = t;
        if (t - this.since > 0.1) this.ready = { t, reach: Math.max(reach, this.ready ? this.ready.reach * 0.9 : 0) };
        return false;
      }
      this.since = 0;
      if (!this.ready) return false;
      if (t - this.ready.t > 0.35) { this.ready = null; return false; }
      if (pinch > 0.45 && this.ready.reach - reach > 0.2) { this.reset(); return true; }
      return false;
    }
  }

  // update() is called once per tracked frame and returns { fire, hint }.
  // fire: { id, at, circle? } exactly once per gesture; hint: what is being charged right now.
  MCM.GestureReader = class {
    constructor() { this.reset(); this.lockUntil = 0; }
    reset() {
      this.pose = null; this.held = 0; this.last = 0; this.poseAt = 0; this.face = null; this.recent = [null, null]; this.shownAt = -1; this.mustRelease = false;
      this.circle = new CircleDetector(); this.snaps = [new SnapDetector(), new SnapDetector()];
    }
    lock(t, seconds) { this.lockUntil = Math.max(this.lockUntil, t + seconds); this.circle.reset(); this.snaps.forEach((s) => s.reset()); this.held = 0; this.mustRelease = true; }

    // Tracking is patchy exactly when these gestures happen: a hand by your eyes hides your face, and two
    // touching fists are often seen as one. So remember the face for 1.5s and each hand for 0.3s.
    #steady(H, handed, F, t) {
      if (F) this.face = { F, t };
      const face = F || (this.face && t - this.face.t < 1.5 ? this.face.F : null);
      const seen = [false, false];
      H.forEach((h, i) => {
        let slot = handed[i] === 'Left' ? 0 : handed[i] === 'Right' ? 1 : i;
        if (seen[slot]) slot = 1 - slot;
        seen[slot] = true; this.recent[slot] = { h, t };
      });
      const all = [...H];
      this.recent.forEach((m, slot) => {
        if (seen[slot] || !m || t - m.t > 0.3) return;
        if (all.every((h) => dist(h.palm, m.h.palm) > h.size * 0.8)) all.push(m.h); // not the same hand relabelled
      });
      return { face, hands: all.slice(0, 2) };
    }

    update({ hands, handed = [], face, aspect, t }) {
      const dt = Math.min(0.2, Math.max(0, t - this.last)); this.last = t;
      const H = hands.map((lm) => readHand(lm, aspect)), steady = this.#steady(H, handed, readFace(face, aspect), t);
      const norm = (q) => ({ x: q.x / aspect, y: q.y });
      const shown = heldPose(steady.hands, steady.face), pose = H.length ? shown : null; // memory bridges gaps, it never adds hold time
      if (shown) this.shownAt = t;
      if (t < this.lockUntil) return { fire: null, hint: null };

      // After firing, the pose must really be dropped. One missed frame must not fire it a second time.
      if (this.mustRelease) { if (t - this.shownAt > 0.3) this.mustRelease = false; else return { fire: null, hint: null }; }

      // Snap. Tracked per physical hand so both hands can't be mixed up.
      this.snaps.forEach((s) => s.expire(t));
      for (let i = 0; i < H.length; i++) {
        const slot = handed[i] === 'Left' ? 0 : handed[i] === 'Right' ? 1 : i;
        if (this.snaps[slot].push(H[i], t)) return this.#fire('snap', t, [norm(H[i].p[12])]);
      }

      // Held poses fill up over their hold time, pause through a brief flicker, then drain twice as fast.
      if (pose && (!this.pose || this.pose === pose.id)) { this.pose = pose.id; this.poseAt = t; this.held += dt; }
      else if (!this.pose || t - this.poseAt > 0.2) { this.held -= dt * 2; if (this.held <= 0) { this.held = 0; this.pose = pose ? pose.id : null; } }
      if (this.pose) {
        const need = MCM.powerById[this.pose].hold;
        if (pose && pose.id === this.pose && this.held >= need) return this.#fire(this.pose, t, pose.at.map(norm));
        if (this.held > 0.08 && pose) { this.circle.reset(); return { fire: null, hint: { id: this.pose, progress: Math.min(1, this.held / need), at: pose.at.map(norm) } }; }
      }

      // Circle: one pointing finger, on the move.
      const pointer = H.find((h) => h.up.index && !h.up.middle && !h.up.ring && !h.up.pinky);
      if (pointer) {
        const c = this.circle.push(pointer.p[8], t);
        if (c) return this.#fire('portal', t, [norm(pointer.p[8])], { center: norm(c.center), radius: c.radius });
        if (this.circle.progress > 0.25) return { fire: null, hint: { id: 'portal', progress: this.circle.progress, at: [norm(pointer.p[8])] } };
      } else if (this.circle.pts.length && t - this.circle.pts[this.circle.pts.length - 1].t > 0.35) this.circle.reset();

      const armed = this.snaps.some((s) => s.ready);
      return { fire: null, hint: armed ? { id: 'snap', progress: 0.6, at: [] } : null };
    }

    #fire(id, t, at, circle) { this.lock(t, 1.2); return { fire: { id, at, circle }, hint: null }; }
  };
  MCM.readHand = readHand;
})();
