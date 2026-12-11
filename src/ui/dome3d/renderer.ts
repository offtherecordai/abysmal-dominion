import { colorTarget, freeMesh, freeSceneTarget, freeTarget, program, sceneTarget, shadowTarget, type GL, type Instanced, type Mesh, type Program, type SceneTarget, type Target } from './gl';
import { invert, lookAt, mul, norm, ortho, perspective, type M4, type V3 } from './math';
import * as S from './shaders';

/** How hard the device is pushed. Chosen at start from the screen and GPU, then adjusted from measured frame times. */
export interface Quality { level: 0 | 1 | 2; dpr: number; msaa: number; shadow: number; bloom: boolean; caustics: number; particles: number }
export const QUALITY: Quality[] = [
  { level: 0, dpr: 1, msaa: 0, shadow: 0, bloom: false, caustics: .22, particles: .35 },
  { level: 1, dpr: 1.5, msaa: 2, shadow: 1024, bloom: true, caustics: .28, particles: .7 },
  { level: 2, dpr: 2, msaa: 4, shadow: 2048, bloom: true, caustics: .32, particles: 1 },
];

/** Something drawn with the lit material: a building, the deck, a prop cluster. */
export interface Obj {
  id: string;
  mesh: Mesh;
  glass?: Mesh | null;
  model: M4;
  /** Bounding sphere in world space, for culling and glass sorting. */
  center: V3;
  radius: number;
  hi: [number, number, number, number];
  shadow: boolean;
  visible: boolean;
  /** Dome parts: cut away where they stand between the camera and the deck. */
  cut?: boolean;
}

export interface Env {
  sunDir: V3; sunCol: V3; sky: V3; gnd: V3; fog: V3; fogD: number; strip: V3;
  waterTop: V3; waterMid: V3; waterDeep: V3; exposure: number; lmStrength: number; glassAlpha: number;
}

/** A painted building: a picture standing on its lot, facing the camera. */
export interface SpriteObj {
  id: string;
  tex: WebGLTexture;
  /** Lot centre on the deck. */
  at: V3;
  /** Width in world units; height follows the picture's aspect. */
  w: number; aspect: number;
  /** Fraction of the picture's height that hangs below the anchor (the front of its pad). */
  pivot: number;
  /** Distance from the anchor to the lot's front edge (the sprite takes its depth from there). */
  front: number;
  hi: [number, number, number, number];
  visible: boolean;
}

export interface Particles { vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number }

export class Camera {
  tx = 0; tz = 8; dist = 120; yaw = 0; fov = 30 * Math.PI / 180; aspect = 1;
  minDist = 38; maxDist = 330;
  /** Pitch eases from 40° close in (the angle the painted buildings are drawn at) to 56° far out, over the whole dome. */
  get pitch() { const t = Math.min(1, Math.max(0, (this.dist - this.minDist) / (this.maxDist - this.minDist))); return (40 + 16 * t) * Math.PI / 180; }
  eye(): V3 {
    const p = this.pitch, c = Math.cos(p);
    return [this.tx + Math.sin(this.yaw) * c * this.dist, Math.sin(p) * this.dist, this.tz + Math.cos(this.yaw) * c * this.dist];
  }
  view(): M4 { return lookAt(this.eye(), [this.tx, 0, this.tz], [0, 1, 0]); }
  proj(): M4 { return perspective(this.fov, this.aspect, Math.max(1, this.dist * .08), this.dist * 3 + 900); }
}

function planes(m: M4): number[][] {
  const r = (i: number) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = r(0), r1 = r(1), r2 = r(2), r3 = r(3);
  const ps = [r3.map((v, i) => v + r0[i]), r3.map((v, i) => v - r0[i]), r3.map((v, i) => v + r1[i]), r3.map((v, i) => v - r1[i]), r3.map((v, i) => v + r2[i]), r3.map((v, i) => v - r2[i])];
  return ps.map((p) => { const l = Math.hypot(p[0], p[1], p[2]); return p.map((v) => v / l); });
}
const inFrustum = (pl: number[][], c: V3, r: number) => pl.every((p) => p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] > -r);

export class Renderer {
  readonly gl: GL;
  readonly hdr: boolean;
  q: Quality;
  cam = new Camera();
  objs: Obj[] = [];
  /** Large transparent shells (the dome), drawn after the buildings' own glass. */
  shells: Obj[] = [];
  swim: Instanced[] = [];
  walkers: Instanced | null = null;
  sprites: SpriteObj[] = [];
  parts: Particles | null = null;
  lightMap: WebGLTexture | null = null;
  lmRect: [number, number, number] = [-130, -130, 1 / 260];
  deckR = 112;
  env: Env;
  ring: [number, number, number, number] = [0, 0, 0, 0];
  ring2: [number, number, number, number] = [0, 0, 0, 0];
  vp: M4 = new Float32Array(16);
  private P: Record<string, Program>;
  private scene: SceneTarget | null = null;
  private shadowT: Target | null = null;
  private bloomT: Target[] = [];
  private w = 0; private h = 0;
  private lightVP: M4 = new Float32Array(16);
  private emptyVao: WebGLVertexArrayObject;
  private blackTex: WebGLTexture;
  private model0 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  constructor(readonly canvas: HTMLCanvasElement, q: Quality, env: Env) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('[3d] WebGL2 unavailable');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.q = q; this.env = env;
    this.P = {
      lit: program(gl, S.LIT_VS, S.LIT_FS, 'lit'),
      depth: program(gl, S.DEPTH_VS, S.DEPTH_FS, 'depth'),
      glass: program(gl, S.LIT_VS, S.GLASS_FS, 'glass'),
      sky: program(gl, S.SKY_VS, S.SKY_FS, 'sky'),
      swim: program(gl, S.SWIM_VS, S.SWIM_FS, 'swim'),
      walk: program(gl, S.WALK_VS, S.LIT_FS, 'walk'),
      walkDepth: program(gl, S.WALK_DEPTH_VS, S.DEPTH_FS, 'walkDepth'),
      part: program(gl, S.PART_VS, S.PART_FS, 'part'),
      bright: program(gl, S.QUAD_VS, S.BRIGHT_FS, 'bright'),
      down: program(gl, S.QUAD_VS, S.DOWN_FS, 'down'),
      up: program(gl, S.QUAD_VS, S.UP_FS, 'up'),
      final: program(gl, S.QUAD_VS, S.FINAL_FS, 'final'),
      sprite: program(gl, S.SPRITE_VS, S.SPRITE_FS, 'sprite'),
    };
    this.emptyVao = gl.createVertexArray()!;
    this.blackTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.blackTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  /** Light map: RGBA8, rgb = light reaching the deck (×4 in the shader), a = ambient occlusion. Covers [x0, x0+size]². */
  setLightMap(px: Uint8Array, n: number, x0: number, z0: number, size: number) {
    const gl = this.gl;
    if (!this.lightMap) this.lightMap = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.lightMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.lmRect = [x0, z0, 1 / size];
  }

  setParticles(data: Float32Array) {
    const gl = this.gl;
    if (this.parts) { gl.deleteVertexArray(this.parts.vao); gl.deleteBuffer(this.parts.buf); }
    const vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 48, k * 16); }
    gl.bindVertexArray(null);
    this.parts = { vao, buf, count: data.length / 12 };
  }

  setQuality(q: Quality) { if (q.level !== this.q.level) { this.q = q; this.w = this.h = 0; } }

  /** Size the drawing buffer to the canvas's CSS size × the quality's pixel ratio. */
  resize(cssW: number, cssH: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.dpr);
    const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    this.cam.aspect = cssW / Math.max(cssH, 1);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.canvas.width = w; this.canvas.height = h;
    const gl = this.gl;
    freeSceneTarget(gl, this.scene);
    const maxS = gl.getParameter(gl.MAX_SAMPLES) as number;
    this.scene = sceneTarget(gl, w, h, this.hdr, Math.min(this.q.msaa, maxS));
    for (const t of this.bloomT) freeTarget(gl, t);
    this.bloomT = [];
    if (this.q.bloom) { let bw = w >> 1, bh = h >> 1; for (let i = 0; i < 5 && bw > 4 && bh > 4; i++) { this.bloomT.push(colorTarget(gl, bw, bh, this.hdr)); bw >>= 1; bh >>= 1; } }
    freeTarget(gl, this.shadowT); this.shadowT = this.q.shadow ? shadowTarget(gl, this.q.shadow) : null;
  }

  get pixelRatio() { return this.w / Math.max(1, this.canvas.clientWidth || this.w); }

  private common(pr: Program, t: number) {
    const gl = this.gl, u = pr.u, e = this.env;
    gl.useProgram(pr.p);
    const lin = (c: V3) => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, this.vp);
    if (u.uLightVP) gl.uniformMatrix4fv(u.uLightVP, false, this.lightVP);
    if (u.uTime) gl.uniform1f(u.uTime, t);
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, e.sunDir);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, e.sunCol);
    if (u.uSky) gl.uniform3fv(u.uSky, e.sky);
    if (u.uGnd) gl.uniform3fv(u.uGnd, e.gnd);
    if (u.uFog) gl.uniform3fv(u.uFog, e.fog);
    if (u.uFogD) gl.uniform1f(u.uFogD, e.fogD);
    if (u.uStrip) gl.uniform3fv(u.uStrip, lin(e.strip));
    if (u.uWaterTop) gl.uniform3fv(u.uWaterTop, e.waterTop);
    if (u.uWaterMid) gl.uniform3fv(u.uWaterMid, e.waterMid);
    if (u.uWaterDeep) gl.uniform3fv(u.uWaterDeep, e.waterDeep);
    if (u.uCam) gl.uniform3fv(u.uCam, this.cam.eye());
    if (u.uCaus) gl.uniform1f(u.uCaus, this.q.caustics);
    if (u.uShadowOn) gl.uniform1f(u.uShadowOn, this.shadowT ? 1 : 0);
    if (u.uLMRect) gl.uniform4f(u.uLMRect, this.lmRect[0], this.lmRect[1], this.lmRect[2], e.lmStrength);
    if (u.uRing) gl.uniform4fv(u.uRing, this.ring);
    if (u.uRing2) gl.uniform4fv(u.uRing2, this.ring2);
    if (u.uAlpha) gl.uniform1f(u.uAlpha, e.glassAlpha);
    if (u.uCut) gl.uniform1f(u.uCut, 0);
    if (u.uDeckR) gl.uniform1f(u.uDeckR, this.deckR);
    if (u.uShadow) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadowT?.tex ?? null); gl.uniform1i(u.uShadow, 0); }
    if (u.uLM) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.lightMap ?? this.blackTex); gl.uniform1i(u.uLM, 1); }
  }

  /** Recompute the camera matrices without drawing (picking and gestures between frames). */
  updateVP() { this.vp = mul(this.cam.proj(), this.cam.view()); }

  render(t: number) {
    const gl = this.gl, cam = this.cam, scene = this.scene;
    if (!scene || !this.w) return;
    this.updateVP();
    const pl = planes(this.vp);
    const vis = this.objs.filter((o) => o.visible && inFrustum(pl, o.center, o.radius));

    // ---- sun shadow map, fitted round what the camera sees
    if (this.shadowT) {
      const L = norm(this.env.sunDir), ext = Math.min(200, Math.max(45, cam.dist * .78));
      const texel = (ext * 2) / this.shadowT.w;
      const cx = Math.round(cam.tx / texel) * texel, cz = Math.round((cam.tz - cam.dist * .08) / texel) * texel;
      const lv = lookAt([cx + L[0] * 250, L[1] * 250, cz + L[2] * 250], [cx, 0, cz], [0, 1, 0]);
      this.lightVP = mul(ortho(-ext, ext, -ext, ext, 10, 520), lv);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowT.fb);
      gl.viewport(0, 0, this.shadowT.w, this.shadowT.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      const sp = this.P.depth; gl.useProgram(sp.p);
      gl.uniformMatrix4fv(sp.u.uVP, false, this.lightVP); gl.uniform1f(sp.u.uTime, t);
      const lpl = planes(this.lightVP);
      for (const o of this.objs) {
        if (!o.visible || !o.shadow || !inFrustum(lpl, o.center, o.radius)) continue;
        gl.uniformMatrix4fv(sp.u.uModel, false, o.model);
        gl.bindVertexArray(o.mesh.vao); gl.drawElements(gl.TRIANGLES, o.mesh.count, gl.UNSIGNED_INT, 0);
      }
      if (this.walkers) {
        const wp = this.P.walkDepth; gl.useProgram(wp.p);
        gl.uniformMatrix4fv(wp.u.uVP, false, this.lightVP); gl.uniform1f(wp.u.uTime, t);
        gl.bindVertexArray(this.walkers.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.walkers.count, gl.UNSIGNED_INT, 0, this.walkers.instances);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // ---- scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.msFb ?? scene.resolve.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // open ocean
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    const sky = this.P.sky; this.common(sky, t);
    gl.uniformMatrix4fv(sky.u.uInvVP, false, invert(this.vp) ?? this.vp);
    gl.bindVertexArray(this.emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // solids
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    const lit = this.P.lit; this.common(lit, t);
    for (const o of vis) {
      gl.uniformMatrix4fv(lit.u.uModel, false, o.model);
      gl.uniform4fv(lit.u.uHi, o.hi);
      gl.uniform1f(lit.u.uCut, o.cut ? 1 : 0);
      gl.bindVertexArray(o.mesh.vao); gl.drawElements(gl.TRIANGLES, o.mesh.count, gl.UNSIGNED_INT, 0);
    }
    if (this.walkers) {
      const wk = this.P.walk; this.common(wk, t);
      gl.uniform4f(wk.u.uHi, 0, 0, 0, 0);
      gl.bindVertexArray(this.walkers.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.walkers.count, gl.UNSIGNED_INT, 0, this.walkers.instances);
    }
    if (this.swim.length) {
      const sw = this.P.swim; this.common(sw, t);
      gl.disable(gl.CULL_FACE);
      for (const m of this.swim) { gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, m.instances); }
    }
    // painted buildings, far to near (flat depth from each lot's front edge)
    if (this.sprites.length) {
      const sp = this.P.sprite; this.common(sp, t);
      const v = cam.view();
      gl.uniform3f(sp.u.uRight, v[0], v[4], v[8]); gl.uniform3f(sp.u.uUp, v[1], v[5], v[9]);
      gl.uniform1f(sp.u.uExposure, this.env.exposure);
      gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const e = cam.eye();
      const list = this.sprites.filter((o) => o.visible && inFrustum(pl, [o.at[0], o.at[1] + o.w * 0.3, o.at[2]], o.w)).sort((a, b) => ((b.at[0] - e[0]) ** 2 + (b.at[2] - e[2]) ** 2) - ((a.at[0] - e[0]) ** 2 + (a.at[2] - e[2]) ** 2));
      gl.activeTexture(gl.TEXTURE2); gl.uniform1i(sp.u.uTex, 2);
      gl.bindVertexArray(this.emptyVao);
      for (const o of list) {
        gl.bindTexture(gl.TEXTURE_2D, o.tex);
        gl.uniform4f(sp.u.uA, o.at[0], o.at[1], o.at[2], o.w);
        gl.uniform4f(sp.u.uB, o.w * o.aspect, o.pivot, o.front, 0);
        gl.uniform4fv(sp.u.uHi, o.hi);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      gl.disable(gl.BLEND);
    }
    // glass, far to near
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const eye = cam.eye();
    const d2 = (o: Obj) => (o.center[0] - eye[0]) ** 2 + (o.center[1] - eye[1]) ** 2 + (o.center[2] - eye[2]) ** 2;
    const glass = [...vis.filter((o) => o.glass), ...this.shells.filter((o) => o.visible && inFrustum(pl, o.center, o.radius))].sort((a, b) => d2(b) - d2(a));
    const gp = this.P.glass; this.common(gp, t);
    for (const o of glass) {
      const m = o.glass ?? o.mesh;
      gl.uniformMatrix4fv(gp.u.uModel, false, o.glass ? o.model : this.model0);
      gl.uniform1f(gp.u.uCut, o.cut ? 1 : 0);
      gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    }
    // particles
    if (this.parts && this.q.particles > 0) {
      gl.blendFunc(gl.ONE, gl.ONE);
      const pp = this.P.part; this.common(pp, t);
      gl.uniform1f(pp.u.uPx, this.h / (2 * Math.tan(cam.fov / 2)));
      gl.bindVertexArray(this.parts.vao); gl.drawArrays(gl.POINTS, 0, Math.floor(this.parts.count * this.q.particles));
    }
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindVertexArray(null);

    // ---- resolve MSAA
    if (scene.msFb) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.msFb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.resolve.fb);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVao);

    // ---- bloom: bright pass, blur down the chain, add back up
    let bloomTex: WebGLTexture = this.blackTex;
    if (this.bloomT.length) {
      const B = this.bloomT;
      const pass = (pr: Program, src: WebGLTexture, srcW: number, srcH: number, dst: Target) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h);
        gl.useProgram(pr.p);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr.u.uTex, 0);
        gl.uniform2f(pr.u.uTexel, 1 / srcW, 1 / srcH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      gl.useProgram(this.P.bright.p); gl.uniform1f(this.P.bright.u.uThresh, this.hdr ? 1.1 : .78);
      pass(this.P.bright, scene.resolve.tex, this.w, this.h, B[0]);
      for (let i = 1; i < B.length; i++) pass(this.P.down, B[i - 1].tex, B[i - 1].w, B[i - 1].h, B[i]);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = B.length - 1; i > 0; i--) pass(this.P.up, B[i].tex, B[i].w, B[i].h, B[i - 1]);
      gl.disable(gl.BLEND);
      bloomTex = B[0].tex;
    }

    // ---- final
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const fp = this.P.final; gl.useProgram(fp.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.resolve.tex); gl.uniform1i(fp.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloomTex); gl.uniform1i(fp.u.uBloom, 1);
    gl.uniform1f(fp.u.uExposure, this.env.exposure); gl.uniform1f(fp.u.uBloomAmt, this.bloomT.length ? .42 : 0); gl.uniform1f(fp.u.uTime, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  /** World point → CSS pixels in the canvas (null when behind the camera). */
  toScreen(p: V3): [number, number] | null {
    const m = this.vp;
    const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0) return null;
    return [(x / w * .5 + .5) * this.canvas.clientWidth, (1 - (y / w * .5 + .5)) * this.canvas.clientHeight];
  }
  /** Ray from the camera through a CSS pixel. */
  ray(px: number, py: number): { o: V3; d: V3 } {
    const inv = invert(this.vp)!, nx = px / this.canvas.clientWidth * 2 - 1, ny = 1 - py / this.canvas.clientHeight * 2;
    const un = (z: number): V3 => { const x = inv[0] * nx + inv[4] * ny + inv[8] * z + inv[12], y = inv[1] * nx + inv[5] * ny + inv[9] * z + inv[13], zz = inv[2] * nx + inv[6] * ny + inv[10] * z + inv[14], w = inv[3] * nx + inv[7] * ny + inv[11] * z + inv[15]; return [x / w, y / w, zz / w]; };
    const a = un(-1), b = un(1);
    return { o: a, d: norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) };
  }

  dropObj(o: Obj) { freeMesh(this.gl, o.mesh); freeMesh(this.gl, o.glass); }

  dispose() {
    const gl = this.gl;
    for (const o of [...this.objs, ...this.shells]) this.dropObj(o);
    for (const m of this.swim) freeMesh(gl, m);
    freeMesh(gl, this.walkers);
    freeSceneTarget(gl, this.scene); freeTarget(gl, this.shadowT); for (const t of this.bloomT) freeTarget(gl, t);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
