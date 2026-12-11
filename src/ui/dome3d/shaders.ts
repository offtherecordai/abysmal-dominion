/**
 * GLSL for the Dominion 3D view. One lit material for everything solid (metal panels, stone, plants, windows),
 * a glass material, the open ocean seen through the dome, instanced sea life and citizens, particles, and the
 * post chain (bloom, tone mapping, grading).
 *
 * Lighting: a soft sun from the surface with a shadow map, a sea-coloured hemisphere ambient, the baked light map
 * (lamp pools, window spill, the crystal's glow, contact occlusion) as a cheap stand-in for global illumination,
 * moving caustics on upward faces, emissive windows and strips, and depth fog toward the deep.
 */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Shared helpers: noise, the caustic pattern and the colour of open water in a direction. */
const COMMON = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
// Tileable water caustics (two warped sine lattices).
float caustic(vec2 uv, float t){
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.;
  vec2 i = p; float c = 1., inten = .005;
  for (int n = 0; n < 4; n++){
    float tt = t * (1. - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1. / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.; c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.), 0., 2.);
}
uniform float uTime;
uniform vec3 uWaterTop, uWaterMid, uWaterDeep;
vec3 ocean(vec3 d){
  float y = d.y;
  vec3 c = mix(uWaterDeep, uWaterMid, smoothstep(-.35, .3, y));
  c = mix(c, uWaterTop, smoothstep(.3, 1., y));
  float a = atan(d.x, d.z);
  float rays = pow(.5 + .5*sin(a*19. + sin(a*5. + uTime*.21)*2.3 + uTime*.11), 7.) * smoothstep(.05, .85, y);
  rays += pow(.5 + .5*sin(a*41. - uTime*.17 + sin(a*13.)*1.5), 10.) * smoothstep(.2, .95, y) * .6;
  c += uWaterTop * rays * .55;
  c += vec3(.55,.9,1.) * pow(max(y, 0.), 14.) * .9;
  // distant ridges of the trench along the horizon
  float ridge = -.02 + .09*fbm(vec2(a*2.2, 1.3)) + .05*fbm(vec2(a*7.1, 4.));
  c = mix(c, uWaterDeep*.55, smoothstep(ridge + .03, ridge - .02, y) * .8);
  return c;
}
`;

/** Lit solid material. Attributes: see mesh.ts. */
export const LIT_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aMat;
uniform mat4 uVP, uModel, uLightVP; uniform float uTime;
out vec3 vPos; out vec3 vNrm; out vec4 vCol; out vec4 vMat; out vec4 vSh;
void main(){
  vec3 p = aPos;
  vec4 w0 = uModel * vec4(p, 1.);
  if (aMat.w > 0.) {
    float h = aMat.w;
    w0.x += sin(uTime*1.3 + w0.x*.35 + w0.z*.21) * h * .45;
    w0.z += cos(uTime*1.05 + w0.z*.31 + w0.x*.17) * h * .3;
  }
  vPos = w0.xyz; vNrm = mat3(uModel) * aNrm.xyz; vCol = aCol; vMat = aMat; vSh = uLightVP * w0;
  gl_Position = uVP * w0;
}`;

export const LIT_FS = `${HEAD}
in vec3 vPos; in vec3 vNrm; in vec4 vCol; in vec4 vMat; in vec4 vSh;
uniform highp sampler2DShadow uShadow; uniform sampler2D uLM;
uniform vec4 uLMRect;            // x0, z0, 1/size, light-map strength
uniform vec3 uSunDir, uSunCol, uSky, uGnd, uCam, uFog, uStrip;
uniform float uFogD, uCaus, uShadowOn;
uniform vec4 uHi;                // highlight colour + amount (selection)
uniform vec4 uRing;              // selection ring on the ground: x, z, radius, strength
uniform vec4 uRing2;             // second ring (busy/upgrading): x, z, radius, strength
out vec4 frag;
${COMMON}
// Cutaway: a part of the dome that stands between the camera and the deck is not drawn, so the city is never hidden
// behind glass and ribs; the far wall, seen against the open sea, stays.
uniform float uCut, uDeckR;
float cutaway(vec3 P, vec3 cam){
  if (uCut < .5) return 1.;
  vec3 d = P - cam;
  if (d.y >= -1e-3) return 1.;
  vec2 g = P.xz + d.xz * (P.y / -d.y);
  return smoothstep(uDeckR - 4., uDeckR + 10., length(g));
}
float shadowAt(vec3 N){
  if (uShadowOn < .5) return 1.;
  vec3 s = vSh.xyz / vSh.w * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.;
  float bias = .0012 + .0025 * (1. - max(dot(N, uSunDir), 0.));
  vec2 ts = 1. / vec2(textureSize(uShadow, 0));
  float r = 0.;
  r += texture(uShadow, vec3(s.xy + vec2(-.6, -.6)*ts*1.5, s.z - bias));
  r += texture(uShadow, vec3(s.xy + vec2( .6, -.6)*ts*1.5, s.z - bias));
  r += texture(uShadow, vec3(s.xy + vec2(-.6,  .6)*ts*1.5, s.z - bias));
  r += texture(uShadow, vec3(s.xy + vec2( .6,  .6)*ts*1.5, s.z - bias));
  return r * .25;
}
// Deck surface: worn metal plates and stone flags, from the world position.
vec3 groundTex(vec3 base, vec2 p, out float rough){
  vec2 g = p / 3.2; vec2 id = floor(g), f = fract(g);
  // offset every other row like laid flags
  if (mod(id.y, 2.) > .5) { g.x += .5; id = floor(g); f = fract(g); }
  float h = hash12(id);
  float edge = min(min(f.x, 1.-f.x), min(f.y, 1.-f.y));
  float seam = smoothstep(.0, .035, edge);
  float n = fbm(p * .9) * .5 + fbm(p * 3.7) * .25;
  vec3 c = base * (.86 + .22 * h) * (.88 + .24 * n);
  c *= mix(.55, 1., seam);
  // faint bevel highlight on the plate edge
  c += base * .12 * (1. - smoothstep(.035, .07, edge)) * seam;
  rough = .55 + .3 * n;
  return c;
}
void main(){
  float cutK = cutaway(vPos, uCam);
  if (cutK < .5) discard;
  vec3 N = normalize(vNrm); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vPos);
  int anim = int(vMat.z * 255. + .5);
  float rough = vMat.x, metal = vMat.y;
  vec3 alb = pow(vCol.rgb, vec3(2.2));
  if (anim == 6) alb = groundTex(alb, vPos.xz, rough);
  if (anim == 10) {
    // plaza paving: rings of flags round the centre, alternating tone, with seams
    float r = length(vPos.xz), a = atan(vPos.z, vPos.x);
    float ring = floor(r / 2.4), seg = floor(a / 6.28318 * max(8., floor(r * 1.6)) );
    vec2 f = vec2(fract(r / 2.4), fract(a / 6.28318 * max(8., floor(r * 1.6))));
    float e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y) * 1.5);
    float h = hash12(vec2(ring, seg));
    alb *= (mod(ring, 2.) < 1. ? 1. : .82) * (.9 + .15 * h) * mix(.6, 1., smoothstep(0., .05, e));
    rough = .5 + .2 * h;
  }
  if (anim == 2) alb = mix(alb, uStrip, .85);
  if (anim == 9) {
    // hull plating: panel seams and a little per-panel variation, projected on the face's dominant plane
    vec3 an = abs(N);
    vec2 uv = an.y > .6 ? vPos.xz : (an.x > an.z ? vPos.zy : vPos.xy);
    vec2 g = uv / vec2(1.7, 1.15); vec2 f = fract(g);
    float e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y));
    float h = hash12(floor(g));
    alb *= mix(.68, 1., smoothstep(0., .045, e)) * (.93 + .1 * h);
    rough = clamp(rough + (h - .5) * .12, .05, 1.);
  }
  float sh = shadowAt(N);
  float ndl = max(dot(N, uSunDir), 0.);
  vec4 lm = texture(uLM, (vPos.xz - uLMRect.xy) * uLMRect.z);
  float hf = exp(-max(vPos.y, 0.) * .11);
  vec3 local = lm.rgb * lm.rgb * uLMRect.w * hf * (.55 + .45 * max(N.y, 0.) + .35 * (1. - abs(N.y)));
  vec3 amb = mix(uGnd, uSky, N.y * .5 + .5) * mix(1., lm.a, .85);
  vec3 H = normalize(uSunDir + V);
  float gloss = mix(180., 6., rough);
  float spec = pow(max(dot(N, H), 0.), gloss) * (gloss + 8.) / 40. * mix(.05, 1., metal) * sh;
  vec3 diff = alb * (1. - metal * .55);
  vec3 col = diff * (amb + uSunCol * ndl * sh + local);
  // light scattered by the water just above the deck: pools read as coloured glows even on dark plating
  col += local * .02 * hf;
  col += spec * uSunCol * mix(vec3(1.), alb, metal);
  // local lights also glint off metal
  col += local * metal * .35 * pow(max(dot(reflect(-V, N), vec3(0., 1., 0.)), 0.), 4.);
  // caustics drift over everything that faces the surface
  float ca = caustic(vPos.xz * .055 + vec2(uTime * .004, 0.), uTime * .55) * .8;
  col += alb * uSunCol * ca * max(N.y, 0.) * sh * uCaus;
  // sea light caught on edges
  float fr = pow(1. - max(dot(N, V), 0.), 4.);
  col += uSky * fr * .35 * (1. - rough * .6);
  // emissive
  float e = vCol.a * 8.;
  if (e > 0.) {
    float ph = hash12(floor(vPos.xz * .5));
    if (anim == 1) e *= .7 + .3 * sin(uTime * 1.7 + vPos.y * .4);
    else if (anim == 2) e *= .75 + .25 * sin(uTime * 1.2 - length(vPos.xz) * .08);
    else if (anim == 3) e *= step(.55, fract(uTime * .6 + ph));
    else if (anim == 5) e *= .88 + .12 * sin(uTime * (2. + ph * 3.) + ph * 20.);
    else if (anim == 7) e *= .5 + .5 * pow(.5 + .5 * sin(uTime * 2.4 + ph * 6.28), 3.);
    col += (anim == 2 ? uStrip : alb) * e;
  }
  if (anim == 8) col += alb * (1.2 + .6 * sin(uTime * 3. + vPos.y * 2.));
  // selection highlight
  col += uHi.rgb * uHi.a * (fr * 1.5 + .12);
  // selection rings painted on the ground
  if (uRing.w > 0. && vPos.y < 1.2) {
    float d = length(vPos.xz - uRing.xy);
    float band = smoothstep(.55, 0., abs(d - uRing.z)) + .35 * smoothstep(.9, 0., abs(d - uRing.z - 1.2 - .6 * sin(uTime * 3.)));
    col += vec3(.35, .95, 1.) * band * uRing.w * (1.4 + .4 * sin(uTime * 4.));
  }
  if (uRing2.w > 0. && vPos.y < 1.2) {
    float d = length(vPos.xz - uRing2.xy);
    float a = atan(vPos.z - uRing2.y, vPos.x - uRing2.x);
    float dash = step(.5, fract(a * 3.8197 + uTime * .5));
    col += vec3(1., .66, .2) * smoothstep(.4, 0., abs(d - uRing2.z)) * dash * uRing2.w * 1.5;
  }
  // depth fog toward the open sea
  float dist = length(vPos - uCam);
  float fog = 1. - exp(-dist * uFogD);
  col = mix(col, uFog, clamp(fog, 0., .92));
  frag = vec4(col, 1.);
}`;

/** Depth only, for the shadow map. */
export const DEPTH_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=3) in vec4 aMat;
uniform mat4 uVP, uModel; uniform float uTime;
void main(){
  vec4 w0 = uModel * vec4(aPos, 1.);
  if (aMat.w > 0.) { w0.x += sin(uTime*1.3 + w0.x*.35 + w0.z*.21) * aMat.w * .45; }
  gl_Position = uVP * w0;
}`;
export const DEPTH_FS = `${HEAD}
out vec4 frag; void main(){ frag = vec4(1.); }`;

/** Glass: fresnel-weighted reflection of the sea, a faint tint, sun glints and lit edges. */
export const GLASS_FS = `${HEAD}
in vec3 vPos; in vec3 vNrm; in vec4 vCol; in vec4 vMat; in vec4 vSh;
uniform vec3 uSunDir, uSunCol, uCam, uFog; uniform float uFogD, uAlpha;
out vec4 frag;
${COMMON}
// Cutaway: a part of the dome that stands between the camera and the deck is not drawn, so the city is never hidden
// behind glass and ribs; the far wall, seen against the open sea, stays.
uniform float uCut, uDeckR;
float cutaway(vec3 P, vec3 cam){
  if (uCut < .5) return 1.;
  vec3 d = P - cam;
  if (d.y >= -1e-3) return 1.;
  vec2 g = P.xz + d.xz * (P.y / -d.y);
  return smoothstep(uDeckR - 4., uDeckR + 10., length(g));
}
void main(){
  float cutK = cutaway(vPos, uCam);
  if (cutK < .01) discard;
  vec3 N = normalize(vNrm); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vPos);
  float ndv = abs(dot(N, V));
  float fr = .04 + .96 * pow(1. - ndv, 4.);
  vec3 R = reflect(-V, N);
  vec3 refl = ocean(normalize(vec3(R.x, abs(R.y) * .8 + .1, R.z)));
  float spec = pow(max(dot(R, uSunDir), 0.), 90.) * 2.5 + pow(max(dot(R, uSunDir), 0.), 12.) * .15;
  vec3 tint = pow(vCol.rgb, vec3(2.2));
  vec3 col = tint * .18 + refl * fr * 1.1 + uSunCol * spec;
  col += tint * vCol.a * 8.;
  float a = clamp(uAlpha * vMat.x * 2. + fr * .55 + spec * .3 + vCol.a, 0., .92) * cutK;
  float dist = length(vPos - uCam);
  col = mix(col, uFog, clamp(1. - exp(-dist * uFogD), 0., .9));
  frag = vec4(col * a, a);
}`;

/** The open ocean behind everything: a full-screen pass that turns each pixel into a view direction. */
export const SKY_VS = `${HEAD}
out vec2 vUv;
void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); vUv = p; gl_Position = vec4(p, .9999, 1.); }`;
export const SKY_FS = `${HEAD}
in vec2 vUv; uniform mat4 uInvVP; uniform vec3 uCam;
out vec4 frag;
${COMMON}
void main(){
  vec4 w = uInvVP * vec4(vUv, 1., 1.); vec3 d = normalize(w.xyz / w.w - uCam);
  vec3 c = ocean(d);
  // drifting specks of marine snow
  vec2 q = vec2(atan(d.x, d.z) * 30., d.y * 40. + uTime * .3);
  float sp = step(.985, hash12(floor(q))) * (.5 + .5 * sin(uTime + hash12(floor(q) + 3.) * 6.));
  c += vec3(.5, .8, .9) * sp * .25 * smoothstep(-.2, .6, d.y);
  frag = vec4(c, 1.);
}`;

/**
 * Sea life outside the glass, instanced. Per instance:
 *   iA = orbit radius, height, angular speed, phase
 *   iB = colour rgb, size
 *   iC = orbit centre x, z, vertical drift, glow
 * The model faces +x; its tail (x < 0) swings, and it banks into the turn.
 */
export const SWIM_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aMat;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
uniform mat4 uVP; uniform float uTime;
out vec3 vPos; out vec3 vNrm; out vec4 vCol; out float vGlow;
void main(){
  float ang = iA.w + uTime * iA.z;
  vec3 c = vec3(iC.x + cos(ang) * iA.x, iA.y + sin(uTime * .3 + iA.w * 3.) * iC.z, iC.y + sin(ang) * iA.x);
  float dir = sign(iA.z);
  vec3 fwd = normalize(vec3(-sin(ang), 0., cos(ang)) * dir);
  vec3 side = normalize(cross(vec3(0., 1., 0.), fwd));
  vec3 p = aPos * iB.w;
  float sw = sin(uTime * (6. / max(iB.w, .6)) + iA.w * 10.);
  p.z += sw * max(-aPos.x, 0.) * .22 * iB.w;
  vec3 n = aNrm.xyz;
  vec3 w = c + fwd * p.x + vec3(0., p.y, 0.) + side * (-p.z);
  vPos = w; vNrm = fwd * n.x + vec3(0., n.y, 0.) - side * n.z;
  vCol = vec4(pow(aCol.rgb * iB.rgb, vec3(2.2)), aCol.a); vGlow = iC.w;
  gl_Position = uVP * vec4(w, 1.);
}`;
export const SWIM_FS = `${HEAD}
in vec3 vPos; in vec3 vNrm; in vec4 vCol; in float vGlow;
uniform vec3 uCam, uFog, uSunDir; uniform float uFogD;
out vec4 frag;
void main(){
  vec3 N = normalize(vNrm); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vPos);
  float l = .35 + .65 * max(dot(N, uSunDir), 0.);
  vec3 col = vCol.rgb * l + vec3(.3, .7, .9) * pow(1. - abs(dot(N, V)), 3.) * .4 + vCol.rgb * vCol.a * 8. * vGlow;
  float dist = length(vPos - uCam);
  col = mix(col, uFog, clamp(1. - exp(-dist * uFogD * 1.6), 0., .95));
  frag = vec4(col, 1.);
}`;

/**
 * Citizens walking the deck, instanced. iA = start x, z, end x, z; iB = speed, phase, uniform tint index, size.
 * They walk the segment, turn, and walk back; legs (sway weight > 0) swing as they go.
 */
export const WALK_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aMat;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
uniform mat4 uVP, uLightVP; uniform float uTime;
out vec3 vPos; out vec3 vNrm; out vec4 vCol; out vec4 vMat; out vec4 vSh;
void main(){
  vec2 a = iA.xy, b = iA.zw; float L = max(length(b - a), .01);
  float t = uTime * iB.x / L + iB.y;
  float u = abs(fract(t * .5) * 2. - 1.);
  float goingBack = step(.5, fract(t * .5));
  vec2 pos = mix(a, b, u);
  vec2 f = normalize(b - a) * (goingBack > .5 ? -1. : 1.);
  vec3 fwd = vec3(f.x, 0., f.y), side = vec3(-f.y, 0., f.x);
  vec3 p = aPos * iB.w;
  float step_ = sin(uTime * iB.x * 3.2 + iB.y * 20.);
  // legs: sway weight 1 = left leg, ~.5 = right leg
  if (aMat.w > .7) p.x += step_ * max(.6 - aPos.y, 0.) * .5 * iB.w;
  else if (aMat.w > .3) p.x -= step_ * max(.6 - aPos.y, 0.) * .5 * iB.w;
  p.y += abs(step_) * .04;
  vec3 w = vec3(pos.x, iC.x, pos.y) + fwd * p.x + vec3(0., p.y, 0.) + side * p.z;
  vec3 n = aNrm.xyz;
  vPos = w; vNrm = fwd * n.x + vec3(0., n.y, 0.) + side * n.z;
  vec3 tint = iB.z < .5 ? vec3(.16, .25, .45) : iB.z < 1.5 ? vec3(.85, .86, .9) : iB.z < 2.5 ? vec3(.12, .55, .6) : vec3(.55, .32, .18);
  // vertex colour .5 grey marks the uniform: tinted; other colours (skin, visor) stay
  vec3 c = abs(aCol.r - .5) < .02 && abs(aCol.g - .5) < .02 ? tint : aCol.rgb;
  vCol = vec4(c, aCol.a); vMat = vec4(aMat.xyz, 0.); vSh = uLightVP * vec4(w, 1.);
  gl_Position = uVP * vec4(w, 1.);
}`;
export const WALK_DEPTH_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
uniform mat4 uVP; uniform float uTime;
void main(){
  vec2 a = iA.xy, b = iA.zw; float L = max(length(b - a), .01);
  float t = uTime * iB.x / L + iB.y; float u = abs(fract(t * .5) * 2. - 1.);
  vec2 pos = mix(a, b, u);
  gl_Position = uVP * vec4(pos.x + aPos.x * iB.w, iC.x + aPos.y * iB.w, pos.y + aPos.z * iB.w, 1.);
}`;

/** Particles: marine snow outside, motes rising from the crystal. iA = x, y, z, seed; iB = rgb, size; iC = kind, range, speed, -. */
export const PART_VS = `${HEAD}
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC;
uniform mat4 uVP; uniform float uTime, uPx; uniform vec3 uCam;
out vec4 vC;
void main(){
  vec3 p = iA.xyz; float s = iA.w;
  float a;
  if (iC.x < .5) { // drift down and loop
    p.y = iA.y - mod(uTime * iC.z + s * 97., iC.y);
    p.x += sin(uTime * .3 + s * 11.) * 1.5; p.z += cos(uTime * .27 + s * 7.) * 1.5;
    a = .5 + .5 * sin(uTime * 1.3 + s * 40.);
  } else { // rise from the crystal and fade
    float k = fract(uTime * iC.z / iC.y + s);
    p.y = iA.y + k * iC.y;
    float r = 1. + k * 3.;
    p.x += cos(s * 50. + uTime * .6) * r; p.z += sin(s * 50. + uTime * .6) * r;
    a = smoothstep(0., .15, k) * (1. - smoothstep(.6, 1., k));
  }
  vec4 c = uVP * vec4(p, 1.);
  gl_Position = c;
  gl_PointSize = clamp(iB.w * uPx / max(c.w, 1.), 1., 24.);
  vC = vec4(iB.rgb * a, 1.);
}`;
export const PART_FS = `${HEAD}
in vec4 vC; out vec4 frag;
void main(){ vec2 d = gl_PointCoord * 2. - 1.; float r = dot(d, d); if (r > 1.) discard; float f = exp(-r * 3.); frag = vec4(vC.rgb * f, f); }`;

/** Full-screen passes for post. */
export const QUAD_VS = `${HEAD}
out vec2 vUv;
void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
/** Bright pass with a soft knee, at half size. */
export const BRIGHT_FS = `${HEAD}
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThresh;
out vec4 frag;
void main(){
  vec3 c = texture(uTex, vUv + uTexel * vec2(-.5, -.5)).rgb + texture(uTex, vUv + uTexel * vec2(.5, -.5)).rgb
         + texture(uTex, vUv + uTexel * vec2(-.5, .5)).rgb + texture(uTex, vUv + uTexel * vec2(.5, .5)).rgb;
  c *= .25;
  float b = max(c.r, max(c.g, c.b));
  float k = clamp(b - uThresh + .5, 0., 1.); k = k * k * .5;
  float w = max(k, b - uThresh) / max(b, 1e-4);
  frag = vec4(min(c * w, vec3(5.)), 1.);
}`;
/** Dual-filter blur: down and up. */
export const DOWN_FS = `${HEAD}
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; out vec4 frag;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 4.;
  c += texture(uTex, vUv - uTexel).rgb + texture(uTex, vUv + uTexel).rgb;
  c += texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uTex, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
  frag = vec4(c / 8., 1.);
}`;
export const UP_FS = `${HEAD}
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; out vec4 frag;
void main(){
  vec3 c = texture(uTex, vUv + vec2(-uTexel.x * 2., 0.)).rgb + texture(uTex, vUv + vec2(uTexel.x * 2., 0.)).rgb
    + texture(uTex, vUv + vec2(0., -uTexel.y * 2.)).rgb + texture(uTex, vUv + vec2(0., uTexel.y * 2.)).rgb;
  c += (texture(uTex, vUv + uTexel).rgb + texture(uTex, vUv - uTexel).rgb + texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uTex, vUv - vec2(uTexel.x, -uTexel.y)).rgb) * 2.;
  frag = vec4(c / 12., 1.);
}`;
/** Final: bloom, ACES tone mapping, a cool-shadow/warm-highlight grade, vignette, dither. */
export const FINAL_FS = `${HEAD}
in vec2 vUv; uniform sampler2D uTex, uBloom; uniform float uExposure, uBloomAmt, uTime;
out vec4 frag;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c = texture(uTex, vUv).rgb;
  vec3 b = texture(uBloom, vUv).rgb;
  c = c * uExposure + b * uBloomAmt;
  c = aces(c);
  float l = dot(c, vec3(.299, .587, .114));
  c = mix(c, c * vec3(.92, 1.02, 1.08), (1. - l) * .35);
  c = mix(vec3(l), c, 1.08);
  vec2 q = vUv - .5;
  c *= 1. - dot(q, q) * .55;
  c = pow(c, vec3(1. / 2.2));
  c += (h(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
  frag = vec4(c, 1.);
}`;

/**
 * Painted building sprites: a camera-facing quad standing on its lot. Its depth is flat, taken from the lot's front
 * edge, so it hides what is behind the lot and is hidden by what stands in front (the usual 2.5D rule).
 * uA = anchor (lot centre on the deck) xyz, width; uB = sprite height, pivot (fraction of height below the anchor),
 * depth point z offset (front edge), -.
 */
export const SPRITE_VS = `${HEAD}
uniform mat4 uVP; uniform vec3 uRight, uUp; uniform vec4 uA, uB;
out vec2 vUv; out vec3 vPos;
void main(){
  int k = gl_VertexID;
  vec2 c = k == 0 ? vec2(0., 0.) : k == 1 ? vec2(1., 0.) : k == 2 ? vec2(1., 1.) : k == 3 ? vec2(0., 0.) : k == 4 ? vec2(1., 1.) : vec2(0., 1.);
  vec3 p = uA.xyz + uRight * (c.x - .5) * uA.w + uUp * (c.y - uB.y) * uB.x;
  vec4 clip = uVP * vec4(p, 1.);
  vec4 ref = uVP * vec4(uA.x, uA.y + .6, uA.z + uB.z, 1.);
  clip.z = ref.z / ref.w * clip.w;
  vPos = p; vUv = vec2(c.x, 1. - c.y);
  gl_Position = clip;
}`;
export const SPRITE_FS = `${HEAD}
in vec2 vUv; in vec3 vPos;
uniform sampler2D uTex; uniform vec3 uCam, uFog; uniform float uFogD, uExposure; uniform vec4 uHi;
out vec4 frag;
// The painting is already lit and graded: undo the final tone curve so it reaches the screen as it was painted.
vec3 unAces(vec3 y){
  y = clamp(y, 0., .985);
  vec3 a = 2.43 * y - 2.51, b = .59 * y - .03, c = .14 * y;
  vec3 x = (-b - sqrt(max(b * b - 4. * a * c, 0.))) / (2. * a);
  return max(x, 0.);
}
void main(){
  vec4 t = texture(uTex, vUv);
  if (t.a < .02) discard;
  // display value (sRGB) -> what the tone curve outputs -> the scene value that produces it
  vec3 lin = unAces(pow(t.rgb, vec3(2.2))) / max(uExposure, .01);
  lin += uHi.rgb * uHi.a * .35;
  float fog = clamp(1. - exp(-length(vPos - uCam) * uFogD), 0., .9) * .55;
  lin = mix(lin, uFog, fog);
  frag = vec4(lin * t.a, t.a);
}`;
