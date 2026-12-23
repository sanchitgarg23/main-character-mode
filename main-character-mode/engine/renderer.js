// WebGL2 renderer: one camera frame plus tracking data in, one finished frame out.
(() => {
  const MCM = (globalThis.__MCM ||= {});
  const S = MCM.SHADERS;
  const SPARKS = { portal: [0, 1500], bifrost: [1, 500], mask: [2, 420], optic: [3, 500], rings: [4, 420] };
  const ASH_GRID = [320, 180];
  const MOUTH = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

  MCM.Renderer = class {
    constructor() {
      this.canvas = new OffscreenCanvas(16, 16);
      const gl = (this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }));
      if (!gl) throw new Error('WebGL2 is not available');
      this.canvas.addEventListener('webglcontextlost', () => { this.lost = true; });
      this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
      this.programs = {};
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.live = this.#texture(); this.plate = this.#texture(); this.mask = this.#texture();
      gl.bindTexture(gl.TEXTURE_2D, this.mask);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
      this.hasMask = false; this.plateVersion = -1; this.seed = 1;
      this.#initMesh();
    }

    #texture() {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    #program(key, vs, fs) {
      if (this.programs[key]) return this.programs[key];
      const gl = this.gl, prog = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
        sh.label = `${key} ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'}`;
      }
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
        const logs = gl.getAttachedShaders(prog).map((sh) => `${sh.label}: ${gl.getShaderInfoLog(sh)}`).join('\n');
        throw new Error(`Shader "${key}" failed: ${gl.getProgramInfoLog(prog)}\n${logs}`);
      }
      const u = {}, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(prog, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(prog, name); }
      return (this.programs[key] = { prog, u });
    }

    #sources(key) {
      if (key === 'gone') return [S.QUAD_VS, S.GONE];
      if (key === 'charge') return [S.QUAD_VS, S.CHARGE];
      if (key === 'spark') return [S.SPARK_VS, S.SPARK_FS];
      if (key === 'ash') return [S.ASH_VS, S.ASH_FS];
      if (key === 'steel') return [S.STEEL_VS, S.STEEL_FS];
      if (key === 'blur') return [S.QUAD_VS, S.BLUR];
      if (key === 'final') return [S.QUAD_VS, S.FINAL];
      return [S.QUAD_VS, S.powers[key]];
    }
    get(key) { return this.programs[key] || this.#program(key, ...this.#sources(key)); }

    // Compile one program per call so the first use of a power never stutters.
    warm() {
      const next = ['final', 'blur', 'gone', 'charge', ...Object.keys(S.powers), 'spark', 'ash', 'steel'].find((k) => !this.programs[k]);
      if (next) this.get(next);
      return !!next;
    }

    #resize(w, h) {
      if (this.w === w && this.h === h) return;
      const gl = this.gl;
      this.w = this.canvas.width = w; this.h = this.canvas.height = h;
      for (const t of this.targets ? Object.values(this.targets) : []) { t.tex.forEach((x) => gl.deleteTexture(x)); gl.deleteFramebuffer(t.fbo); if (t.depth) gl.deleteRenderbuffer(t.depth); }
      const target = (tw, th, count) => {
        const fbo = gl.createFramebuffer(), tex = [];
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        for (let i = 0; i < count; i++) {
          const t = this.#texture(), hdr = this.float && !(count === 2 && i === 0);
          gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, tw, th, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
          tex.push(t);
        }
        let depth = null;
        if (count === 2) { // only the steel mask needs depth, so the nose hides the far cheek
          depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, tw, th);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        }
        gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
        return { fbo, tex, depth, w: tw, h: th };
      };
      const q = (n) => [Math.max(1, Math.round(w / n)), Math.max(1, Math.round(h / n))];
      this.targets = { scene: target(w, h, 2), a1: target(...q(4), 1), b1: target(...q(4), 1), a2: target(...q(12), 1), b2: target(...q(12), 1) };
    }

    #initMesh() {
      const gl = this.gl, fan = [];
      for (let i = 1; i < MOUTH.length - 1; i++) fan.push(MOUTH[0], MOUTH[i], MOUTH[i + 1]);
      this.tris = new Uint16Array([...MCM.FACE_TRIANGLES, ...fan]);
      this.verts = new Float32Array(468 * 8);
      this.meshVao = gl.createVertexArray(); gl.bindVertexArray(this.meshVao);
      this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.verts.byteLength, gl.DYNAMIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([loc, n, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off); });
      const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.tris, gl.STATIC_DRAW);
      gl.bindVertexArray(this.vao);
    }

    // Positions, smooth normals and face-local coordinates for the mask, from raw landmarks.
    #meshFrom(face, aspect) {
      const P = (i) => [face[i * 3] * aspect, face[i * 3 + 1], face[i * 3 + 2] * aspect];
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
      const left = P(234), right = P(454), top = P(10), chin = P(152);
      const width = Math.hypot(...sub(right, left)), X = unit(sub(right, left));
      const down = sub(chin, top), Y = unit(sub(down, X.map((x) => x * dot(down, X))));
      const O = [0, 1, 2].map((k) => (left[k] + right[k]) / 2), local = (i) => { const d = sub(P(i), O); return [dot(d, X) / width, dot(d, Y) / width]; };
      const N = new Float32Array(468 * 3), T = this.tris;
      for (let i = 0; i < T.length; i += 3) {
        const a = P(T[i]), n = cross(sub(P(T[i + 1]), a), sub(P(T[i + 2]), a));
        const s = n[2] > 0 ? -1 : 1; // landmarks have z towards the camera negative; make normals face the viewer
        for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) N[T[i + k] * 3 + j] += n[j] * s;
      }
      const V = this.verts, grow = 1.045;
      for (let i = 0; i < 468; i++) {
        const p = P(i), l = local(i), n = unit([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]), o = i * 8;
        V[o] = (O[0] + (p[0] - O[0]) * grow) / aspect; V[o + 1] = O[1] + (p[1] - O[1]) * grow; V[o + 2] = p[2];
        V[o + 3] = n[0]; V[o + 4] = n[1]; V[o + 5] = -n[2]; V[o + 6] = l[0]; V[o + 7] = l[1];
      }
      const m = (a, b) => { const p = local(a), q = local(b); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
      return { slots: [...m(33, 133), ...m(362, 263)], mouth: [...m(13, 14), 0, 0] };
    }

    setMask(data, w, h) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.mask);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      this.hasMask = true;
    }
    setPlate(canvas, version) {
      if (this.plateVersion === version) return;
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.plate);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      this.plateVersion = version;
    }

    #use(key, p) {
      const gl = this.gl, { prog, u } = this.get(key);
      gl.useProgram(prog);
      if (u.uLive) gl.uniform1i(u.uLive, 0); if (u.uPlate) gl.uniform1i(u.uPlate, 1); if (u.uMask) gl.uniform1i(u.uMask, 2);
      gl.uniform1f(u.uP, p.p); gl.uniform1f(u.uTime, p.time); gl.uniform1f(u.uAspect, this.w / this.h);
      gl.uniform1f(u.uSeed, p.seed); gl.uniform1f(u.uHasMask, this.hasMask ? 1 : 0); gl.uniform1f(u.uDur, p.duration || 1);
      gl.uniform2f(u.uRes, this.w, this.h); gl.uniform3fv(u.uGain, p.gain);
      gl.uniform4fv(u.uFace, p.face); gl.uniform4fv(u.uEyes, p.eyes); gl.uniform4fv(u.uBody, p.body);
      gl.uniform4fv(u.uAnchor, p.anchor); gl.uniform4fv(u.uCircle, p.circle);
      return u;
    }

    // p: see Engine#params. key: a power id, 'gone' or 'charge'.
    render(frame, key, p) {
      const gl = this.gl;
      if (this.lost || gl.isContextLost()) throw new Error('graphics context lost');
      this.#resize(frame.displayWidth, frame.displayHeight);
      gl.bindVertexArray(this.vao); gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.live);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.plate);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.mask);

      const T = this.targets;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fbo); gl.viewport(0, 0, this.w, this.h);
      let u = this.#use(key, p);
      if (key === 'charge') {
        gl.uniform4fv(u.uTrail, p.trail); gl.uniform1i(u.uTrailN, p.trailN); gl.uniform3fv(u.uTint, p.tint); gl.uniform1f(u.uCharge, p.charge);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      if (key === 'mask' && p.landmarks) {
        const { slots, mouth } = this.#meshFrom(p.landmarks, this.w / this.h);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        u = this.#use('steel', p); gl.uniform4fv(u.uSlots, slots); gl.uniform4fv(u.uMouth, mouth);
        gl.bindVertexArray(this.meshVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.verts);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, this.tris.length, gl.UNSIGNED_SHORT, 0);
        gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.vao);
      }
      if (key === 'snap') {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        u = this.#use('ash', p); gl.uniform2i(u.uGrid, ...ASH_GRID);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, ASH_GRID[0] * ASH_GRID[1]);
      }
      if (SPARKS[key]) {
        gl.blendFunc(gl.ONE, gl.ONE);
        u = this.#use('spark', p); gl.uniform1i(u.uMode, SPARKS[key][0]);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, SPARKS[key][1]);
      }
      gl.disable(gl.BLEND);

      const blur = (src, dst, x, y) => {
        const b = this.get('blur'); gl.useProgram(b.prog);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo); gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(b.u.uTex, 3);
        gl.uniform2f(b.u.uStep, x / dst.w, y / dst.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      if (key !== 'gone') {
        blur(T.scene.tex[1], T.a1, 1, 0); blur(T.a1.tex[0], T.b1, 0, 1);
        blur(T.b1.tex[0], T.a2, 1, 0); blur(T.a2.tex[0], T.b2, 0, 1);
      } else for (const t of [T.b1, T.b2]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }

      const f = this.get('final'); gl.useProgram(f.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h);
      [T.scene.tex[0], T.scene.tex[1], T.b1.tex[0], T.b2.tex[0]].forEach((t, i) => { gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
      gl.uniform1i(f.u.uColor, 3); gl.uniform1i(f.u.uGlow, 4); gl.uniform1i(f.u.uB1, 5); gl.uniform1i(f.u.uB2, 6);
      gl.uniform1f(f.u.uTime, p.time); gl.uniform2f(f.u.uRes, this.w, this.h);
      gl.uniform1f(f.u.uGrain, key === 'charge' ? 0 : 0.012 * Math.min(1, p.p * 4)); // a still background needs a little camera noise to look live
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return this.canvas;
    }

    dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.lost = true; }
  };
})();
