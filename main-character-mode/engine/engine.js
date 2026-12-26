// The engine sits between the real camera track and the track the call receives.
//   idle:  camera frames pass straight through, untouched.
//   out:   a vanish is playing.   gone: only the clean background is sent.   back: the effect in reverse.
(() => {
  const MCM = (globalThis.__MCM ||= {});
  const now = () => performance.now() / 1000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const TRACK_W = 640, IDLE_TRACK_GAP = 0.038, WAIT_MS = 45, COUNTDOWN = 5, PLATE_FRAMES = 14;
  const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  // One camera track being processed.
  class Pipeline {
    constructor(engine, track) {
      this.engine = engine; this.track = track; this.ended = false; this.frames = 0;
      this.processor = new MediaStreamTrackProcessor({ track });
      this.output = new MediaStreamTrackGenerator({ kind: 'video' });
      this.reader = this.processor.readable.getReader();
      this.writer = this.output.writable.getWriter();
      this.started = new Promise((r) => { this.onFirst = r; });
      this.#run();
    }
    async #run() {
      try {
        for (;;) {
          const { value: frame, done } = await this.reader.read();
          if (done) break;
          let out = frame;
          try { out = await this.engine.process(this, frame); }
          catch (e) {
            if (this.ended) { frame.close(); break; } // camera was turned off mid-frame: not a failure, stay vanished
            this.renderer = null; this.engine.fail(e);
          }
          await this.writer.write(out); // the writer closes the frame
          if (++this.frames === 1) this.onFirst();
        }
      } catch { /* the call dropped the track */ }
      this.end();
    }
    render(frame, key, params) {
      this.renderer ||= new MCM.Renderer();
      const c = this.renderer.render(frame, key, params);
      const out = new VideoFrame(c, { timestamp: frame.timestamp, ...(frame.duration ? { duration: frame.duration } : {}), alpha: 'discard' });
      frame.close();
      return out;
    }
    end() {
      if (this.ended) return;
      this.ended = true; this.onFirst();
      this.track.stop(); this.reader.cancel().catch(() => {}); this.writer.close().catch(() => {});
      this.renderer?.dispose(); this.engine.dropped(this);
    }
  }

  MCM.Engine = class {
    // openTracker: () => Promise<MessagePort> to the tracker frame.
    constructor({ openTracker }) {
      this.openTracker = openTracker; this.listeners = new Set(); this.pipelines = [];
      this.settings = { gestures: true, autoReturn: 0 };
      this.phase = 'idle'; this.power = null; this.phaseStart = 0; this.seed = 1;
      this.tracker = 'off'; this.pending = null; this.trackId = 0; this.missed = 0; this.lastTracked = 0; this.idleCount = 0;
      this.reader = new MCM.GestureReader(); this.hint = null; this.trail = [];
      this.plate = null; this.plateVersion = 0; this.stale = false; this.capture = null; this.notice = null;
      this.gain = [1, 1, 1]; this.lastMeasure = 0;
      this.tracked = { hands: [], face: null, mask: null };
      this.face = [0.5, 0.42, 0.26, 0]; this.eyes = [0.47, 0.4, 0.53, 0.4]; this.body = [0.5, 0.2, 0.32, 0.6];
      this.anchor = [0.5, 0.4, 0.5, 0.4]; this.circle = [0.5, 0.5, 0.2, 0];
    }

    // ---- public ----
    on(fn) { this.listeners.add(fn); fn(this.state()); return () => this.listeners.delete(fn); }

    async add(track) {
      const p = new Pipeline(this, track);
      clearTimeout(this.idleTimer);
      const id = track.getSettings().deviceId;
      if (this.plate && id !== this.deviceId) this.plate = null; // another camera sees another room
      this.deviceId = id; this.pipelines.push(p);
      this.#startTracker(); this.emit();
      await Promise.race([p.started, sleep(2000)]); // hand over a track that already has a picture
      return p;
    }

    command(c) {
      if (c.type === 'power') this.trigger(c.id);
      else if (c.type === 'reset') this.#reset();
      else if (c.type === 'capture') this.#startCapture(false);
      else if (c.type === 'capture-force') this.#startCapture(true);
      else if (c.type === 'capture-cancel') { this.capture = null; this.emit(); }
      else if (c.type === 'toggle-gestures') this.command({ type: 'settings', settings: { gestures: !this.settings.gestures } });
      else if (c.type === 'settings') { Object.assign(this.settings, c.settings); this.hint = null; this.trail = []; this.reader.reset(); this.emit(); }
    }

    trigger(id, event) {
      const power = MCM.powerById[id];
      if (!power || !this.pipelines.length || this.capture) return;
      if (!this.#plateFits()) { this.#say('Save your empty background first, so there is something to vanish into.', 'need-plate'); return; }
      if (this.phase !== 'idle' && this.phase !== 'gone') return;
      this.power = power; this.phase = this.phase === 'idle' ? 'out' : 'back';
      this.phaseStart = now(); this.seed = Math.random() * 50; this.hint = null; this.trail = []; this.notice = null;
      this.#place(id, event);
      this.reader.lock(now(), (this.phase === 'out' ? power.out : power.back) + 0.8);
      this.lastMeasure = 0;
      this.emit();
    }

    state() {
      return { live: this.pipelines.length > 0, phase: this.phase, power: this.power?.id || null, hasPlate: this.#plateFits(), stale: this.stale,
        tracker: this.tracker, capture: this.capture && { stage: this.capture.stage, left: Math.max(0, Math.ceil((this.capture.endsAt || 0) - now())) },
        hint: this.hint && { id: this.hint.id, progress: this.hint.progress }, notice: this.notice, settings: { ...this.settings } };
    }
    emit() { const s = this.state(); for (const fn of this.listeners) fn(s); }
    fail(e) {
      if (!this.failed) console.error('[Main Character Mode]', e);
      this.failed = true; this.phase = 'idle'; this.#say('The effect could not be drawn, so your normal camera is showing.', 'error');
    }
    #say(text, kind) { this.notice = { text, kind, id: (this.notice?.id || 0) + 1 }; this.emit(); }
    #reset() { this.phase = 'idle'; this.power = null; this.hint = null; this.trail = []; this.reader.lock(now(), 1); this.emit(); }

    dropped(p) {
      this.pipelines = this.pipelines.filter((q) => q !== p);
      // Calls restart the camera when they change resolution. Stay vanished through a quick restart.
      if (!this.pipelines.length) this.idleTimer = setTimeout(() => { this.capture = null; this.#reset(); }, 3000);
      this.emit();
    }

    // ---- tracker ----
    async #startTracker() {
      if (this.tracker !== 'off') return;
      this.tracker = 'loading'; this.emit();
      setTimeout(() => { if (this.tracker === 'loading') this.#lost('Hand tracking did not load. Reload this tab, and check the extension at chrome://extensions.'); }, 40000);
      try {
        const port = await this.openTracker();
        port.onmessage = ({ data }) => {
          if (data.type === 'ready') { this.tracker = 'ready'; this.emit(); }
          else if (data.type === 'failed') { this.tracker = 'failed'; this.#say('Hand tracking could not start. Shortcuts still work.', 'error'); console.error('[Main Character Mode]', data.message); }
          else if (data.type === 'result') { const done = this.pending; this.pending = null; this.#onTracked(data); done?.(); }
        };
        this.port = port;
      } catch (e) { this.tracker = 'failed'; console.error('[Main Character Mode]', e); this.#say('Hand tracking could not start. Shortcuts still work.', 'error'); }
    }

    #lost(text) { this.tracker = 'failed'; this.hint = null; this.trail = []; this.#say(text, 'error'); }

    async #send(frame, seg, release = () => {}) {
      this.lastTracked = now();
      const aspect = frame.displayWidth / frame.displayHeight; this.aspect = aspect;
      let finish; const done = new Promise((r) => { finish = r; }); this.pending = finish;
      try {
        const image = await createImageBitmap(frame, { resizeWidth: TRACK_W, resizeHeight: Math.round(TRACK_W / aspect), resizeQuality: 'medium' });
        this.port.postMessage({ id: ++this.trackId, image, seg }, [image]);
      } catch (e) { this.pending = null; finish(); } finally { release(); }
      return done;
    }

    #onTracked(r) {
      this.missed = 0;
      if (this.tracker === 'failed') { this.tracker = 'ready'; this.notice = null; this.emit(); }
      if (r.error && !this.trackError) { this.trackError = r.error; console.error('[Main Character Mode] tracking:', r.error); }
      this.tracked = { hands: r.hands, face: r.face, mask: r.mask ? r : this.tracked.mask, ms: r.ms };
      this.trackedAt = now();
      const lerp = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
      if (r.face) {
        const f = r.face, A = this.aspect, m = (a, b) => [(f[a * 3] + f[b * 3]) / 2, (f[a * 3 + 1] + f[b * 3 + 1]) / 2];
        const c = m(234, 454), w = Math.hypot((f[454 * 3] - f[234 * 3]) * A, f[454 * 3 + 1] - f[234 * 3 + 1]);
        const h = Math.hypot((f[152 * 3] - f[10 * 3]) * A, f[152 * 3 + 1] - f[10 * 3 + 1]), width = Math.max(w, h * 0.72);
        this.face = lerp(this.face, [c[0], c[1], width, ((f[3] - c[0]) * A) / width], 0.6);
        this.eyes = lerp(this.eyes, [...m(33, 133), ...m(362, 263)], 0.8); this.chin = f[152 * 3 + 1]; this.faceSeen = now();
      }
      if (r.mask) this.#measureBody(r, lerp);
      if (r.mask && this.phase !== 'idle') this.maskDirty = r;
      if (this.capture) this.#checkClear(r);
      else if (this.settings.gestures) this.#readGestures(r);
      this.onTracked?.(r);
    }

    #measureBody({ mask, mw, mh }, lerp) {
      let top = -1, sx = 0, n = 0; const rows = [];
      for (let y = 0; y < mh; y += 2) {
        let c = 0;
        for (let x = 0; x < mw; x += 2) if (mask[y * mw + x] > 128) { c++; sx += x; n++; }
        if (c * 2 > mw * 0.03) { if (top < 0) top = y / mh; rows.push((c * 2) / mw); }
      }
      this.coverage = (n * 4) / (mw * mh);
      if (this.coverage < 0.02 || !rows.length) return;
      rows.sort((a, b) => a - b);
      const half = (rows[Math.floor(rows.length * 0.8)] / 2) * this.aspect;
      const chin = this.chin && now() - this.faceSeen < 1 ? this.chin : top + 0.35;
      const target = [sx / n / mw, clamp(top, 0, 0.8), clamp(half, 0.14, this.aspect * 0.5), clamp(chin, 0.2, 0.92)];
      this.body = lerp(this.body, target, this.phase === 'idle' ? 0.5 : 0.12); // steady while an effect hangs off it
    }

    #readGestures(r) {
      const t = now(), playing = this.phase === 'out' || this.phase === 'back';
      if (playing) return;
      const { fire, hint } = this.reader.update({ hands: r.hands, handed: r.handed, face: r.face, aspect: this.aspect, t });
      const had = this.hint;
      this.hint = this.#plateFits() || !hint ? hint : { ...hint, at: [] };
      if (fire) { this.onGesture?.(fire.id); this.trigger(fire.id, fire); return; }
      if (hint?.id === 'portal') this.trail.push({ x: hint.at[0].x, y: hint.at[0].y, t });
      else if (hint) this.trail = [];
      if (hint || had) this.emit();
    }

    // ---- where the effect sits ----
    #place(id, event) {
      const [cx, top, half, chin] = this.body, A = this.aspect || 16 / 9;
      const at = event?.at || [];
      const palms = this.tracked.hands.map((h) => [(h[0].x + h[9].x) / 2, (h[0].y + h[9].y) / 2]);
      const temple = [this.face[0] + (this.face[2] / A) * 0.52, this.eyes[1] - this.face[2] * 0.05];
      const fallback = id === 'telepath' ? [temple, temple]
        : id === 'rings' ? [[cx - half / A, chin + 0.1], [cx + half / A, chin + 0.1]]
        : [[cx + (half / A) * 0.8, chin + 0.05], [cx - (half / A) * 0.8, chin + 0.05]];
      const pts = at.length ? at.map((p) => [p.x, p.y]) : id === 'telepath' ? [] : palms;
      const a = pts[0] || fallback[0], b = pts[1] || (id === 'rings' ? fallback[1] : a);
      this.anchor = [...a, ...b];
      this.circle = event?.circle ? [event.circle.center.x, event.circle.center.y, event.circle.radius, 1] : [cx, (top + 1) / 2, 0.16, 0];
    }

    // ---- per frame ----
    #progress() {
      const t = now() - this.phaseStart;
      if (this.phase === 'out') {
        if (t >= this.power.out) { this.phase = 'gone'; this.phaseStart = now(); this.emit(); return 1; }
        return t / this.power.out;
      }
      if (this.phase === 'back') {
        if (t >= this.power.back) { this.phase = 'idle'; this.power = null; this.emit(); return 0; }
        return 1 - t / this.power.back;
      }
      if (this.phase === 'gone' && this.settings.autoReturn > 0 && t > this.settings.autoReturn) this.trigger(this.power.id);
      return this.phase === 'idle' ? 0 : 1;
    }

    #params(p) {
      return { p, time: (now() % 600) + 1, seed: this.seed, duration: this.phase === 'back' ? this.power.back : this.power?.out || 1, gain: this.gain,
        face: this.face, eyes: this.eyes, body: this.body, anchor: this.anchor, circle: this.circle,
        landmarks: this.tracked.face && now() - (this.faceSeen || 0) < 0.5 ? this.tracked.face : null };
    }

    async process(pipe, frame) {
      const primary = pipe === this.pipelines[this.pipelines.length - 1];
      if (primary) {
        this.size = [frame.displayWidth, frame.displayHeight];
        if (this.capture) { this.#captureStep(frame); this.#maybeTrack(frame, true); return frame; }
      }
      const busy = this.phase !== 'idle' || !!this.hint?.at.length;
      if (!busy) {
        if (primary) {
          this.#maybeTrack(frame, this.idleCount++ % 6 === 0);
          if (this.plate) this.#warm(pipe);
        }
        return frame;
      }
      // Wait briefly for this frame's own tracking so effects stick to you; on a slow machine carry on without it.
      if (primary && this.tracker === 'ready' && !this.pending) await Promise.race([this.#send(frame, this.phase !== 'idle'), sleep(WAIT_MS)]);

      const p = this.#progress();
      if (this.phase === 'idle' && !this.hint?.at.length) return frame;
      pipe.renderer ||= new MCM.Renderer();
      const R = pipe.renderer;
      if (this.phase === 'idle') return pipe.render(frame, 'charge', this.#chargeParams());
      if (!this.#plateFits(frame)) return frame.displayWidth && this.#blank(pipe, frame, p);
      R.setPlate(this.plate, this.plateVersion);
      const m = this.tracked.mask;
      if (m && R.maskId !== m.id) { R.setMask(m.mask, m.mw, m.mh); R.maskId = m.id; }
      if (primary) this.#matchLight(frame);
      R.seed = this.seed;
      return pipe.render(frame, this.phase === 'gone' || p >= 1 ? 'gone' : this.power.id, this.#params(p));
    }

    // A second stream with another shape (some calls open one) still must not show you: stretch the background to fit.
    #blank(pipe, frame, p) {
      if (!this.plate) return frame;
      pipe.renderer.setPlate(this.plate, this.plateVersion);
      return pipe.render(frame, p > 0.5 ? 'gone' : this.power.id, this.#params(p));
    }

    #chargeParams() {
      const t = now(), trail = new Float32Array(96), tint = hexToRgb(MCM.powerById[this.hint.id].color);
      this.trail = this.trail.filter((q) => t - q.t < 1.6);
      const step = Math.max(1, Math.ceil(this.trail.length / 24)), pts = this.trail.filter((_, i) => (this.trail.length - 1 - i) % step === 0).slice(-24);
      pts.forEach((q, i) => trail.set([q.x, q.y, 1 - (t - q.t) / 1.6, 0], i * 4));
      const at = this.hint.at, a = at[0] || { x: -9, y: -9 }, b = at[1] || { x: -9, y: -9 };
      return { ...this.#params(0), anchor: [a.x, a.y, b.x, b.y], trail, trailN: pts.length, tint, charge: this.hint.progress };
    }

    #maybeTrack(frame, seg) {
      if (this.pending && now() - this.lastTracked > 3) { // never let one lost reply stop tracking
        this.pending = null;
        if (++this.missed >= 2 && this.tracker === 'ready') this.#lost('Hand tracking stopped. Reload this tab to get gestures back. Shortcuts still work.');
      }
      if (this.tracker !== 'ready' || this.pending || now() - this.lastTracked < IDLE_TRACK_GAP) return;
      if (!seg && !this.settings.gestures && !this.onTracked) return;
      const copy = frame.clone();
      this.#send(copy, seg, () => copy.close());
    }

    #warm(pipe) {
      if (pipe.warmed || this.warming) return;
      this.warming = true;
      setTimeout(() => {
        this.warming = false;
        try { pipe.renderer ||= new MCM.Renderer(); if (!pipe.renderer.warm()) pipe.warmed = true; }
        catch (e) { pipe.warmed = true; this.fail(e); }
      }, 60);
    }

    // ---- clean background ----
    #plateFits(frame) {
      if (!this.plate) return false;
      const [w, h] = frame ? [frame.displayWidth, frame.displayHeight] : this.size || [this.plate.width, this.plate.height];
      return Math.abs(w / h - this.plate.width / this.plate.height) < 0.03;
    }

    #startCapture(force) {
      if (!this.pipelines.length) return;
      this.phase = 'idle'; this.power = null; this.hint = null; this.trail = []; this.notice = null;
      this.capture = { stage: 'countdown', endsAt: now() + COUNTDOWN, force, clear: 0, n: 0 };
      this.emit();
    }

    #checkClear(r) {
      const c = this.capture;
      if (c.stage !== 'checking') return;
      const empty = !r.face && !r.hands.length && (r.mask ? this.coverage < 0.03 : false);
      c.clear = empty ? c.clear + 1 : 0;
      if (c.clear >= 5) { c.stage = 'recording'; this.emit(); }
    }

    #captureStep(frame) {
      const c = this.capture;
      if (c.stage === 'countdown') {
        const left = Math.ceil(c.endsAt - now());
        if (left !== c.shown) { c.shown = left; this.emit(); }
        if (left <= 0) { c.stage = c.force || this.tracker === 'failed' ? 'recording' : 'checking'; c.since = now(); this.emit(); }
      } else if (c.stage === 'checking') {
        if (now() - c.since > 8) { c.stage = 'blocked'; this.emit(); }
      } else if (c.stage === 'recording') {
        const w = frame.displayWidth, h = frame.displayHeight;
        if (!c.ctx || c.w !== w || c.h !== h) {
          Object.assign(c, { w, h, n: 0, sum: new Float32Array(w * h * 3), ctx: new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }) });
        }
        c.ctx.drawImage(frame, 0, 0, w, h);
        const px = c.ctx.getImageData(0, 0, w, h), d = px.data, s = c.sum;
        for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { s[j] += d[i]; s[j + 1] += d[i + 1]; s[j + 2] += d[i + 2]; }
        if (++c.n < PLATE_FRAMES) return;
        // Averaging many frames removes sensor noise from the saved background.
        for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { d[i] = s[j] / c.n + 0.5; d[i + 1] = s[j + 1] / c.n + 0.5; d[i + 2] = s[j + 2] / c.n + 0.5; }
        c.ctx.putImageData(px, 0, 0);
        this.plate = c.ctx.canvas; this.plateVersion++; this.plateSmall = null; this.gain = [1, 1, 1]; this.stale = false;
        this.capture = null; this.reader.lock(now(), 1.5);
        this.#say('Background saved. Step back in and pick a power.', 'saved');
      }
    }

    // Rooms get brighter and dimmer. Compare the visible background with the saved one and correct the
    // saved one to match; if they differ in detail too, the camera has probably moved.
    #matchLight(frame) {
      const t = now(), first = !this.lastMeasure;
      if (t - this.lastMeasure < 1) return;
      this.lastMeasure = t;
      const W = 64, H = 36, m = this.tracked.mask;
      this.probe ||= new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
      if (!this.plateSmall) { this.probe.drawImage(this.plate, 0, 0, W, H); this.plateSmall = this.probe.getImageData(0, 0, W, H).data; }
      this.probe.drawImage(frame, 0, 0, W, H);
      const a = this.probe.getImageData(0, 0, W, H).data, b = this.plateSmall, ratio = [[], [], []], keep = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const v = m ? m.mask[Math.floor(((y + 0.5) / H) * m.mh) * m.mw + Math.floor(((x + 0.5) / W) * m.mw)] : 0;
        if (v > 20) continue;
        const i = (y * W + x) * 4; let ok = true;
        for (let k = 0; k < 3; k++) if (b[i + k] < 16 || b[i + k] > 244 || a[i + k] > 250) ok = false;
        if (!ok) continue;
        keep.push(i); for (let k = 0; k < 3; k++) ratio[k].push(a[i + k] / b[i + k]);
      }
      if (keep.length < 120) return;
      const g = ratio.map((r) => { r.sort((x, y) => x - y); return clamp(r[r.length >> 1], 0.6, 1.6); });
      this.gain = first ? g : this.gain.map((x, k) => x + (g[k] - x) * 0.35);
      let off = 0; for (const i of keep) { let e = 0; for (let k = 0; k < 3; k++) e = Math.max(e, Math.abs(a[i + k] - b[i + k] * g[k])); if (e > 38) off++; }
      const stale = off / keep.length > 0.3;
      if (stale !== this.stale) { this.stale = stale; this.emit(); }
    }
  };
})();
