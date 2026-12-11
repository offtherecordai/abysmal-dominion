import { STRIDE, type MeshData } from './mesh';

/** Thin WebGL2 helpers: programs, static meshes, instanced meshes and render targets. */

export type GL = WebGL2RenderingContext;

export interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

export function program(gl: GL, vs: string, fs: string, name: string): Program {
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`[3d] ${name} ${type === gl.VERTEX_SHADER ? 'vs' : 'fs'}: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[3d] ${name} link: ${gl.getProgramInfoLog(p)}`);
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i)!; const key = info.name.replace(/\[0\]$/, ''); u[key] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

export interface Mesh { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; ibo: WebGLBuffer; count: number; min: [number, number, number]; max: [number, number, number] }

/** Upload a built mesh: one interleaved buffer, Uint32 indices. Attribute locations 0–3 (see mesh.ts). */
export function upload(gl: GL, d: MeshData): Mesh {
  const vao = gl.createVertexArray()!, vbo = gl.createBuffer()!, ibo = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, d.data, gl.STATIC_DRAW);
  meshAttribs(gl);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, count: d.count, min: d.min, max: d.max };
}
function meshAttribs(gl: GL) {
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, STRIDE, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20);
}
export function freeMesh(gl: GL, m: Mesh | null | undefined) {
  if (!m) return;
  gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo);
}

/** A mesh drawn many times: per-instance vec4 attributes at locations 4, 5, 6. */
export interface Instanced extends Mesh { inst: WebGLBuffer; instances: number }
export function uploadInstanced(gl: GL, d: MeshData, inst: Float32Array, perInstance = 3): Instanced {
  const m = upload(gl, d);
  const buf = gl.createBuffer()!;
  gl.bindVertexArray(m.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
  for (let k = 0; k < perInstance; k++) {
    gl.enableVertexAttribArray(4 + k); gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, perInstance * 16, k * 16); gl.vertexAttribDivisor(4 + k, 1);
  }
  gl.bindVertexArray(null);
  return { ...m, inst: buf, instances: inst.length / (perInstance * 4) };
}

export interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }

export function texture(gl: GL, w: number, h: number, internal: number, format: number, type: number, filter: number = gl.LINEAR): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export function colorTarget(gl: GL, w: number, h: number, hdr: boolean): Target {
  const tex = hdr ? texture(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : texture(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, w, h };
}
export function freeTarget(gl: GL, t: Target | null | undefined) { if (t) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); } }

/** The scene buffer: multisampled colour + depth renderbuffers (when available), resolved into a texture for post. */
export interface SceneTarget { msFb: WebGLFramebuffer | null; rbs: WebGLRenderbuffer[]; resolve: Target; depthTex: WebGLTexture | null; samples: number }
export function sceneTarget(gl: GL, w: number, h: number, hdr: boolean, samples: number): SceneTarget {
  const resolve = colorTarget(gl, w, h, hdr);
  const rbs: WebGLRenderbuffer[] = [];
  if (samples > 1) {
    const fb = gl.createFramebuffer()!, c = gl.createRenderbuffer()!, d = gl.createRenderbuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (ok) { rbs.push(c, d); return { msFb: fb, rbs, resolve, depthTex: null, samples }; }
    gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d);
  }
  // no MSAA: render straight into the resolve texture with a depth renderbuffer
  const d = gl.createRenderbuffer()!;
  gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, resolve.fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  rbs.push(d);
  return { msFb: null, rbs, resolve, depthTex: null, samples: 1 };
}
export function freeSceneTarget(gl: GL, t: SceneTarget | null | undefined) {
  if (!t) return;
  if (t.msFb) gl.deleteFramebuffer(t.msFb);
  for (const r of t.rbs) gl.deleteRenderbuffer(r);
  freeTarget(gl, t.resolve);
}

/** Depth texture for the sun's shadow map, sampled with hardware comparison (sampler2DShadow). */
export function shadowTarget(gl: GL, size: number): Target {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, w: size, h: size };
}
