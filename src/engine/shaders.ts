import { ShaderProgramId } from '../types/editor';

export const VERTEX_SHADER_SRC = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

// Shared GLSL math library prepended to every fragment shader
const COMMON_GLSL = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uOrigTex;
uniform vec2 uRes;
uniform float uTime;
uniform float uProgress;
uniform float uIntensity;
uniform float uOpacity;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSize;
uniform float uSpeed;
uniform vec2 uPos;
uniform float uRotation;
uniform vec3 uExtra;
uniform vec2 uExtra2;
uniform float uVariant;
uniform int uBlendMode;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = rot * p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

vec3 safeTex(sampler2D t, vec2 uv) {
  return texture2D(t, clamp(uv, 0.001, 0.999)).rgb;
}

vec4 safeTex4(sampler2D t, vec2 uv) {
  return texture2D(t, clamp(uv, 0.001, 0.999));
}

vec3 applyBlend(vec3 base, vec3 top, int mode) {
  if (mode == 1) return 1.0 - (1.0 - base) * (1.0 - top); // screen
  if (mode == 2) return clamp(base + top, 0.0, 1.0); // add
  if (mode == 3) {
    return mix(2.0 * base * top, 1.0 - 2.0 * (1.0 - base) * (1.0 - top), step(0.5, base)); // overlay
  }
  if (mode == 4) return base * top; // multiply
  if (mode == 5) {
    return (1.0 - 2.0 * top) * base * base + 2.0 * top * base; // soft-light
  }
  if (mode == 6) return abs(base - top); // difference
  return top; // normal
}

vec4 finalizeColor(vec4 base, vec4 fx) {
  vec3 blended = applyBlend(base.rgb, fx.rgb, uBlendMode);
  vec3 outRgb = mix(base.rgb, blended, clamp(uOpacity, 0.0, 1.0));
  float outA = mix(base.a, fx.a, clamp(uOpacity, 0.0, 1.0));
  return vec4(clamp(outRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
`;

export const SHADER_SOURCES: Record<ShaderProgramId, string> = {
  // 1. NEON & GLOW
  neon_glow: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 px = (1.0 / max(uRes, vec2(1.0))) * (2.5 + uSize * 12.0);
    float thresh = mix(0.15, 0.85, uExtra.x);
    vec3 glow = vec3(0.0);
    float total = 0.0;
    for (int i = -2; i <= 2; i++) {
      for (int j = -2; j <= 2; j++) {
        vec2 off = vec2(float(i), float(j)) * px;
        float w = exp(-dot(vec2(float(i), float(j)), vec2(float(i), float(j))) * 0.25);
        vec3 s = safeTex(uTex, vUv + off);
        float m = smoothstep(thresh, min(1.0, thresh + 0.35), luma(s));
        glow += s * m * w;
        total += w;
      }
    }
    glow /= max(total, 0.001);
    vec2 center = vec2(0.5) + uPos * 0.45;
    vec2 p = vUv - center;
    float aspect = uRes.x / max(1.0, uRes.y);
    vec2 pa = vec2(p.x * aspect, p.y);
    vec3 tint = mix(uColorA, uColorB, clamp(0.5 + 0.5 * sin(atan(pa.y, pa.x) * (1.0 + floor(uVariant)) + uTime * uSpeed + uRotation), 0.0, 1.0));
    vec3 coloredGlow = mix(glow, glow * tint * 2.2, 0.45 + uExtra.y * 0.55);
    // Optional ambient halo ring or laser wash based on variant
    float d = length(pa);
    float halo = exp(-abs(d - (0.22 + uSize * 0.2)) * mix(10.0, 26.0, uExtra.z)) * (uVariant >= 1.0 ? 0.55 : 0.0);
    vec3 ambient = tint * halo * uIntensity;
    if (uVariant >= 2.0) {
      vec2 rp = rot2(uRotation) * pa;
      float grid = pow(max(0.0, abs(sin(rp.x * (12.0 + uExtra.z * 20.0)))), 18.0) + pow(max(0.0, abs(sin(rp.y * (12.0 + uExtra.z * 20.0)))), 18.0);
      ambient += tint * grid * 0.28 * uIntensity;
    }
    vec3 res = 1.0 - (1.0 - base.rgb) * (1.0 - clamp((coloredGlow * (1.2 + uIntensity * 1.9) + ambient) * uIntensity, 0.0, 1.0));
    gl_FragColor = finalizeColor(base, vec4(res, base.a));
  }`,

  // 2. EDGE NEON TRACER
  edge_neon: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 px = (1.0 / max(uRes, vec2(1.0))) * (1.0 + uSize * 2.4);
    float tl = luma(safeTex(uTex, vUv + px * vec2(-1.0, 1.0)));
    float tc = luma(safeTex(uTex, vUv + px * vec2(0.0, 1.0)));
    float tr = luma(safeTex(uTex, vUv + px * vec2(1.0, 1.0)));
    float ml = luma(safeTex(uTex, vUv + px * vec2(-1.0, 0.0)));
    float mr = luma(safeTex(uTex, vUv + px * vec2(1.0, 0.0)));
    float bl = luma(safeTex(uTex, vUv + px * vec2(-1.0, -1.0)));
    float bc = luma(safeTex(uTex, vUv + px * vec2(0.0, -1.0)));
    float br = luma(safeTex(uTex, vUv + px * vec2(1.0, -1.0)));
    float gx = -tl - 2.0*ml - bl + tr + 2.0*mr + br;
    float gy = -tl - 2.0*tc - tr + bl + 2.0*bc + br;
    float edge = sqrt(gx*gx + gy*gy);
    float thresh = mix(0.05, 0.65, uExtra.x);
    edge = smoothstep(thresh, thresh + 0.35, edge);
    float gradMix = clamp(0.5 + 0.5 * sin(vUv.x * 5.0 + vUv.y * 3.0 + uTime * uSpeed * 1.6 + uRotation), 0.0, 1.0);
    vec3 neon = mix(uColorA, uColorB, gradMix) * edge * (1.5 + uIntensity * 2.0);
    float bgDim = mix(1.0, 0.22, uExtra.y);
    vec3 outCol = base.rgb * bgDim + neon;
    gl_FragColor = finalizeColor(base, vec4(clamp(outCol, 0.0, 1.0), base.a));
  }`,

  // 3. STARBURST GLINTS
  starburst: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
    vec2 center = vec2(0.5) + uPos * 0.45;
    vec2 p = (vUv - center) * aspect;
    p = rot2(uRotation + uTime * uSpeed * 0.35) * p;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float rays = floor(4.0 + uExtra.z * 8.0);
    float spike = pow(max(0.0, abs(cos(ang * rays * 0.5))), 16.0);
    float burst = spike * exp(-r * (4.0 - uSize * 1.4)) * (1.2 + uIntensity);
    float core = exp(-r * (9.0 - uSize * 3.0)) * 1.1;
    // Also glint bright image areas
    vec3 s1 = safeTex(uTex, vUv + vec2(0.015 * uSize, 0.0));
    vec3 s2 = safeTex(uTex, vUv - vec2(0.015 * uSize, 0.0));
    vec3 s3 = safeTex(uTex, vUv + vec2(0.0, 0.015 * uSize));
    vec3 s4 = safeTex(uTex, vUv - vec2(0.0, 0.015 * uSize));
    float hi = smoothstep(mix(0.45, 0.9, uExtra.x), 1.0, max(max(luma(s1), luma(s2)), max(luma(s3), luma(s4))));
    vec3 col = mix(uColorA, uColorB, clamp(r * 2.0, 0.0, 1.0));
    vec3 res = base.rgb + col * (burst + core * 0.65 + hi * uExtra.y * 0.85) * uIntensity;
    gl_FragColor = finalizeColor(base, vec4(clamp(res, 0.0, 1.0), base.a));
  }`,

  // 4. COSMIC & PLASMA
  cosmic_plasma: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
    vec2 p = (vUv - (vec2(0.5) + uPos * 0.35)) * aspect;
    p = rot2(uRotation) * p;
    float t = uTime * (0.4 + uSpeed * 0.6);
    float sc = 2.0 + (2.0 - uSize) * 3.0;
    vec2 q = p * sc;
    float n1 = fbm(q + vec2(t * 0.35, -t * 0.25));
    float n2 = fbm(q + 2.2 * vec2(n1) + vec2(1.7, 9.2) + t * 0.28);
    float plasma;
    if (uVariant < 0.5) {
      // Aurora Ribbon
      plasma = pow(clamp(1.0 - abs(p.y * 2.4 - sin(p.x * 3.5 + t) * 0.45 - (n1 - 0.5) * 0.7), 0.0, 1.0), 2.5);
    } else if (uVariant < 1.5) {
      // Nebula Clouds
      plasma = smoothstep(0.25, 0.88, n2);
    } else if (uVariant < 2.5) {
      // Liquid Plasma Bands
      plasma = 0.5 + 0.5 * sin(n2 * 10.0 + q.x * 1.4 - t * 2.0);
    } else {
      // Solar / Dark Matter Core
      float r = length(p);
      plasma = exp(-r * (2.6 - uSize * 0.8)) * (0.6 + n2 * 1.2);
    }
    vec3 col = mix(uColorA, uColorB, clamp(n1 * 1.35 + uExtra.z * 0.3, 0.0, 1.0));
    float amt = clamp(plasma * uIntensity * (0.65 + uExtra.y * 0.75), 0.0, 1.0);
    vec3 screenCol = 1.0 - (1.0 - base.rgb) * (1.0 - col * amt);
    vec3 addCol = clamp(base.rgb + col * amt * 0.9, 0.0, 1.0);
    vec3 outCol = mix(screenCol, addCol, uExtra.x);
    gl_FragColor = finalizeColor(base, vec4(outCol, base.a));
  }`,

  // 5. STARFIELD & VORTEX
  starfield_vortex: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
    vec2 p = (vUv - (vec2(0.5) + uPos * 0.4)) * aspect;
    p = rot2(uRotation) * p;
    float r = length(p);
    float a = atan(p.y, p.x);
    float t = uTime * (0.5 + uSpeed);
    vec3 fx = vec3(0.0);
    if (uVariant < 1.0) {
      // Twinkling Starfield + streaks
      vec2 grid = vUv * (18.0 + (2.0 - uSize) * 14.0);
      vec2 id = floor(grid);
      vec2 f = fract(grid) - 0.5;
      float rnd = hash21(id);
      vec2 sp = vec2(hash21(id + 1.3) - 0.5, hash21(id + 5.7) - 0.5) * 0.65;
      float d = length(f - sp);
      float twinkle = 0.5 + 0.5 * sin(t * 4.0 + rnd * 40.0);
      float star = smoothstep(0.14 * uSize, 0.01, d) * step(mix(0.86, 0.5, uExtra.y), rnd) * twinkle;
      fx = mix(uColorA, uColorB, rnd) * star * (1.5 + uIntensity * 1.4);
    } else if (uVariant < 2.0) {
      // Swirl Galaxy / Vortex
      float swirl = a + r * (4.0 + uExtra.z * 8.0) - t * 1.4;
      float arms = pow(max(0.0, 0.5 + 0.5 * sin(swirl * 3.0)), 3.0);
      float n = fbm(vec2(cos(swirl), sin(swirl)) * (1.5 + r * 3.0) + t * 0.2);
      float mask = exp(-r * (2.8 - uSize * 0.9)) * smoothstep(0.02, 0.14, r);
      fx = mix(uColorA, uColorB, n) * (arms * 0.7 + n * 0.6) * mask * uIntensity * 1.5;
    } else {
      // Warp Tunnel / Eclipse Ring
      float ring = exp(-abs(r - (0.24 + uSize * 0.12)) * mix(16.0, 40.0, uExtra.x));
      float rays = pow(max(0.0, 0.5 + 0.5 * sin(a * 24.0 + t * 3.0)), 6.0) * smoothstep(0.08, 0.7, r);
      fx = mix(uColorA, uColorB, r * 1.5) * (ring * 1.3 + rays * 0.45 * uExtra.y) * uIntensity;
    }
    vec3 res = 1.0 - (1.0 - base.rgb) * (1.0 - clamp(fx, 0.0, 1.0));
    gl_FragColor = finalizeColor(base, vec4(res, base.a));
  }`,

  // 6. FIRE & ENERGY
  fire_energy: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 uv = vUv;
    vec2 p = uv - (vec2(0.5) + uPos * 0.35);
    p = rot2(uRotation) * p;
    float t = uTime * (1.1 + uSpeed * 1.4);
    float scale = 3.0 + (2.0 - uSize) * 3.0;
    float n = fbm(vec2(p.x * scale, (p.y * scale) - t * 1.8));
    float n2 = fbm(vec2(p.x * scale * 2.0 + n, (p.y * scale * 1.6) - t * 2.9));
    float flame = 0.0;
    if (uVariant < 1.0) {
      // Rising bottom flames
      float h = 1.0 - smoothstep(0.0, 0.42 + uSize * 0.35, uv.y);
      flame = smoothstep(0.28, 0.85, n2 * 1.15 + h * 0.85) * h;
    } else if (uVariant < 2.0) {
      // Floating Embers / Sparks
      vec2 grid = vec2(uv.x * 20.0, uv.y * 12.0 - t * 2.2);
      vec2 id = floor(grid);
      vec2 f = fract(grid) - 0.5;
      float r = hash21(id);
      vec2 off = vec2(sin(t * 2.0 + r * 20.0) * 0.25, cos(t + r * 15.0) * 0.2);
      float ember = smoothstep(0.16 * uSize, 0.015, length(f - off)) * step(mix(0.84, 0.48, uExtra.y), r);
      flame = ember * 1.6;
    } else {
      // Radiant Energy Core / Lava Veins
      float d = length(p * vec2(uRes.x / max(1.0, uRes.y), 1.0));
      float veins = pow(max(0.0, 1.0 - abs(n2 - 0.5) * 4.5), 2.5);
      flame = mix(veins, exp(-d * (3.2 - uSize)) * (0.6 + n), 0.45);
    }
    vec3 heat = mix(uColorB, uColorA, clamp(flame * 1.2, 0.0, 1.0));
    heat += vec3(1.0, 0.92, 0.72) * pow(clamp(flame, 0.0, 1.0), 3.0) * uExtra.x;
    vec3 res = 1.0 - (1.0 - base.rgb) * (1.0 - clamp(heat * flame * uIntensity * 1.5, 0.0, 1.0));
    // Optional heat shimmer distortion
    vec2 distUv = vUv + vec2((n - 0.5) * 0.012 * uExtra.z * uIntensity, (n2 - 0.5) * 0.008 * uExtra.z * uIntensity);
    vec3 baseDist = safeTex(uTex, distUv);
    res = mix(res, 1.0 - (1.0 - baseDist) * (1.0 - clamp(heat * flame * uIntensity * 1.3, 0.0, 1.0)), uExtra.z);
    gl_FragColor = finalizeColor(base, vec4(clamp(res, 0.0, 1.0), base.a));
  }`,

  // 7. LIGHTNING ARC
  lightning_arc: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
    vec2 p = (vUv - (vec2(0.5) + uPos * 0.4)) * aspect;
    p = rot2(uRotation) * p;
    float t = floor(uTime * (8.0 + uSpeed * 12.0));
    float bolts = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float offset = (fi - 1.0) * (0.14 + uExtra.y * 0.16);
      float jag = (fbm(vec2(p.x * (5.0 + uExtra.z * 6.0) + fi * 3.1, t * 0.37 + fi * 5.0)) - 0.5) * (0.28 + uSize * 0.2);
      float d = abs(p.y - offset - jag);
      float w = 0.004 + uSize * 0.012;
      bolts += exp(-d / max(w, 0.001)) * (i == 0 ? 1.0 : 0.65);
    }
    vec3 arc = mix(uColorA, vec3(1.0), clamp(bolts * 0.45, 0.0, 1.0)) * bolts * uIntensity;
    arc += uColorB * clamp(bolts * 0.35, 0.0, 1.0) * uIntensity;
    vec3 res = base.rgb + arc * (0.65 + 0.35 * step(0.15, hash21(vec2(t, 4.2))));
    gl_FragColor = finalizeColor(base, vec4(clamp(res, 0.0, 1.0), base.a));
  }`,

  // 8. SHOCKWAVE RING
  shockwave: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
    vec2 center = vec2(0.5) + uPos * 0.45;
    vec2 p = (vUv - center) * aspect;
    float d = length(p);
    float rad = fract(uTime * (0.35 + uSpeed * 0.5)) * (0.85 + uSize * 0.4);
    if (uExtra.x > 0.7) {
      rad = 0.18 + uSize * 0.28;
    }
    float thick = 0.04 + uSize * 0.06;
    float ring = exp(-pow((d - rad) / max(thick, 0.005), 2.0));
    vec2 dir = normalize(p + vec2(0.0001));
    float disp = ring * 0.055 * uIntensity;
    vec2 uvR = vUv - dir * disp * (1.0 + uExtra.z * 0.8);
    vec2 uvG = vUv - dir * disp;
    vec2 uvB = vUv - dir * disp * (1.0 - uExtra.z * 0.8);
    vec3 refracted = vec3(safeTex(uTex, uvR).r, safeTex(uTex, uvG).g, safeTex(uTex, uvB).b);
    vec3 glow = mix(uColorA, uColorB, clamp(ring, 0.0, 1.0)) * ring * (0.55 + uExtra.y * 0.9) * uIntensity;
    gl_FragColor = finalizeColor(base, vec4(clamp(refracted + glow, 0.0, 1.0), base.a));
  }`,

  // 9. RGB & GLITCH
  rgb_glitch: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float t = uTime * (1.0 + uSpeed * 3.0);
    float amt = uIntensity * (0.01 + uSize * 0.045);
    vec2 uv = vUv;
    float sliceT = floor(t * 6.0);
    float row = floor(uv.y * (12.0 + uExtra.y * 42.0));
    float rnd = hash21(vec2(row, sliceT));
    if (uVariant >= 0.5) {
      float tear = step(mix(0.92, 0.45, uExtra.x), rnd) * (hash21(vec2(row + 9.1, sliceT)) - 0.5) * 2.0;
      uv.x += tear * amt * 2.4;
    }
    float ang = uRotation;
    vec2 dir = vec2(cos(ang), sin(ang));
    float split = amt * (0.5 + 0.5 * sin(t * 2.5));
    if (uVariant >= 1.5) {
      // Radial Chromatic Zoom
      dir = normalize(uv - (vec2(0.5) + uPos * 0.4) + vec2(0.0001));
      split *= length(uv - vec2(0.5)) * 2.4;
    }
    float r = safeTex(uTex, uv + dir * split).r;
    float g = safeTex(uTex, uv).g;
    float b = safeTex(uTex, uv - dir * split).b;
    vec3 col = vec3(r, g, b);
    // Optional color strobe wash
    float scan = sin(uv.y * uRes.y * 0.8 + t * 8.0) * 0.5 + 0.5;
    col = mix(col, col * mix(uColorA, uColorB, scan) * 1.4, uExtra.z * 0.45 * uIntensity);
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 10. CRT & VHS TRACKING
  crt_vhs: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float t = uTime * (1.0 + uSpeed * 2.0);
    vec2 uv = vUv;
    // VHS tracking bar
    float trackY = fract(t * 0.14);
    float band = smoothstep(0.08 + uSize * 0.06, 0.0, abs(uv.y - trackY));
    uv.x += band * sin(uv.y * 180.0 + t * 40.0) * 0.03 * uIntensity;
    // Subtle tape wobble
    uv.x += sin(uv.y * 28.0 + t * 4.0) * 0.004 * uExtra.x * uIntensity;
    float chroma = (0.003 + uSize * 0.01) * uIntensity + band * 0.015;
    vec3 col = vec3(
      safeTex(uTex, uv + vec2(chroma, 0.0)).r,
      safeTex(uTex, uv).g,
      safeTex(uTex, uv - vec2(chroma, 0.0)).b
    );
    // Scanlines
    float scan = 1.0 - (0.28 * uExtra.y * uIntensity) * (0.5 + 0.5 * sin(uv.y * mix(220.0, 520.0, uExtra.z) + t * 6.0));
    col *= scan;
    // Tape snow grain
    float grain = (hash21(uv * uRes + vec2(t * 97.0, t * 53.0)) - 0.5) * (0.18 * uExtra.x * uIntensity + band * 0.25);
    col += grain;
    col = mix(col, col * mix(vec3(1.0), uColorA, 0.3), band * 0.5);
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 11. PIXEL SORT / MOSAIC / HALFTONE
  pixel_sort: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float t = uTime * (0.6 + uSpeed);
    vec3 col = base.rgb;
    if (uVariant < 1.0) {
      // Horizontal / vertical glitch pixel stretch
      vec2 cells = vec2(max(4.0, 48.0 - uSize * 30.0), max(4.0, 32.0 - uSize * 18.0));
      vec2 blockUv = floor(vUv * cells) / cells;
      float rnd = hash21(blockUv + floor(t * 4.0));
      float mask = step(mix(0.85, 0.2, uExtra.x), rnd);
      vec2 shiftUv = mix(vUv, blockUv, mask * uIntensity);
      col = safeTex(uTex, shiftUv);
      col = mix(col, mix(uColorA, uColorB, rnd), mask * uExtra.y * 0.35 * uIntensity);
    } else if (uVariant < 2.0) {
      // Halftone print glitch
      float scale = 28.0 + (2.0 - uSize) * 40.0;
      vec2 grid = rot2(uRotation) * (vUv * scale);
      vec2 f = fract(grid) - 0.5;
      float l = luma(base.rgb);
      float dotMask = smoothstep(l * 0.55 + 0.08, l * 0.55, length(f));
      col = mix(mix(uColorB, base.rgb, 0.25), mix(base.rgb, uColorA, uExtra.y * 0.5), dotMask);
      col = mix(base.rgb, col, clamp(uIntensity, 0.0, 1.0));
    } else {
      // Pixel sort streak based on luminance
      float l = luma(base.rgb);
      float dir = l > mix(0.25, 0.75, uExtra.x) ? 1.0 : 0.0;
      vec2 p = rot2(uRotation) * vec2(dir * 0.08 * uSize * uIntensity * (0.6 + 0.4 * sin(vUv.x * 20.0 + t * 2.0)), 0.0);
      col = mix(safeTex(uTex, vUv + p * 0.5), safeTex(uTex, vUv + p), 0.5);
    }
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 12. 3D PERSPECTIVE TRANSFORM
  transform_3d: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 p = (vUv - 0.5) * 2.0;
    float tiltX = (uExtra.x - 0.5) * 1.45 * uIntensity;
    float tiltY = (uExtra.y - 0.5) * 1.45 * uIntensity;
    float t = uTime * uSpeed;
    if (uVariant >= 1.0 && uVariant < 2.0) {
      tiltX += sin(t * 1.6) * 0.45 * uIntensity;
      tiltY += cos(t * 1.3) * 0.35 * uIntensity;
    } else if (uVariant >= 2.0) {
      // 3D Card Flip / Spin
      float spin = t * 1.2;
      p.x /= max(0.08, abs(cos(spin)));
    }
    p = rot2(uRotation) * p;
    float zoom = mix(0.55, 1.85, clamp(uSize * 0.55, 0.1, 1.0));
    p /= zoom;
    p -= uPos * 0.4;
    // Perspective homography projection
    float z = 1.0 + p.x * tiltX + p.y * tiltY;
    vec2 uv = (p / max(0.22, z)) * 0.5 + 0.5;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    // Subtle 3D frame shadow & reflection background
    vec3 bg = mix(uColorB * 0.18, uColorA * 0.18, vUv.y);
    vec3 card = safeTex(uTex, uv);
    // Optional glossy sheen across 3D card
    float sheen = smoothstep(0.18, 0.0, abs((uv.x + uv.y) * 0.5 - fract(t * 0.25 + 0.5))) * 0.22 * uExtra.z;
    card += sheen * uColorA;
    vec3 outCol = mix(bg, card, inside);
    gl_FragColor = finalizeColor(base, vec4(clamp(outCol, 0.0, 1.0), base.a));
  }`,

  // 13. FISHEYE / SPHERE / TUNNEL
  fisheye_sphere: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 center = vec2(0.5) + uPos * 0.35;
    vec2 p = vUv - center;
    float r = length(p);
    float theta = atan(p.y, p.x) + uRotation;
    float nr = r;
    if (uVariant < 1.0) {
      // Fisheye / Barrel Bulge
      float k = (uExtra.x - 0.5) * 4.0 * uIntensity;
      nr = r * (1.0 + k * r * r * (0.6 + uSize));
    } else if (uVariant < 2.0) {
      // Spherical Pinch / Orb
      nr = pow(max(0.0001, r * (1.4 - uSize * 0.3)), mix(0.45, 2.2, uExtra.x));
    } else {
      // 3D Infinite Tunnel
      nr = 0.22 / max(0.08, r) + uTime * uSpeed * 0.35;
      theta += sin(nr * 2.0) * 0.3 * uExtra.y;
    }
    vec2 uv = center + vec2(cos(theta), sin(theta)) * nr;
    vec3 col = texture2D(uTex, fract(uv)).rgb;
    if (uVariant < 2.0) {
      col = safeTex(uTex, uv);
    }
    // Edge shading for sphere depth
    float shade = 1.0 - smoothstep(0.32, 0.72, r) * uExtra.z * 0.55 * uIntensity;
    gl_FragColor = finalizeColor(base, vec4(clamp(col * shade, 0.0, 1.0), base.a));
  }`,

  // 14. KALEIDOSCOPE / MIRROR PRISM 3D
  kaleido_prism: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 center = vec2(0.5) + uPos * 0.35;
    vec2 p = vUv - center;
    float segs = max(2.0, floor(2.0 + uExtra.x * 10.0));
    float a = atan(p.y, p.x) + uRotation + uTime * uSpeed * 0.35;
    float r = length(p) * (0.7 + uSize * 0.55);
    float sector = 6.2831853 / segs;
    a = mod(a, sector);
    a = abs(a - sector * 0.5);
    vec2 uv = center + vec2(cos(a), sin(a)) * r;
    vec2 mirUv = abs(mod(uv + 1.0, 2.0) - 1.0);
    if (uVariant >= 1.0) {
      // Mirror Fold 2-way / 4-way
      vec2 mp = vUv - center;
      mirUv = vec2(abs(mp.x), uVariant >= 2.0 ? abs(mp.y) : mp.y) + center;
      mirUv = clamp(mirUv, 0.001, 0.999);
    }
    float ca = 0.008 * uExtra.z * uIntensity;
    vec3 col = vec3(
      safeTex(uTex, mirUv + vec2(ca, 0.0)).r,
      safeTex(uTex, mirUv).g,
      safeTex(uTex, mirUv - vec2(ca, 0.0)).b
    );
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 15. RADIAL ZOOM & SPIN BLUR
  radial_blur: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 center = vec2(0.5) + uPos * 0.45;
    vec2 dir = vUv - center;
    vec3 acc = vec3(0.0);
    float str = uIntensity * (0.04 + uSize * 0.22);
    float ca = uExtra.z * 0.015 * uIntensity;
    const int SAMPLES = 12;
    for (int i = 0; i < SAMPLES; i++) {
      float f = float(i) / float(SAMPLES - 1) - mix(0.0, 0.5, uExtra.x);
      vec2 uv;
      if (uVariant < 1.0) {
        // Zoom Radial Blur
        uv = center + dir * (1.0 - f * str);
      } else {
        // Spin Blur
        float ang = f * str * 3.0 + uRotation * 0.05;
        uv = center + rot2(ang) * dir;
      }
      if (ca > 0.0005) {
        acc.r += safeTex(uTex, uv + dir * ca).r;
        acc.g += safeTex(uTex, uv).g;
        acc.b += safeTex(uTex, uv - dir * ca).b;
      } else {
        acc += safeTex(uTex, uv);
      }
    }
    acc /= float(SAMPLES);
    gl_FragColor = finalizeColor(base, vec4(clamp(acc, 0.0, 1.0), base.a));
  }`,

  // 16. DIRECTIONAL MOTION BLUR
  directional_blur: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float ang = uRotation;
    vec2 dir = vec2(cos(ang), sin(ang)) * uIntensity * (0.01 + uSize * 0.09);
    vec3 acc = vec3(0.0);
    const int SAMPLES = 12;
    for (int i = 0; i < SAMPLES; i++) {
      float f = float(i) / float(SAMPLES - 1) - mix(0.5, 0.0, uExtra.x);
      acc += safeTex(uTex, vUv + dir * f);
    }
    acc /= float(SAMPLES);
    vec3 col = mix(base.rgb, acc, clamp(uIntensity * 1.15, 0.0, 1.0));
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 17. GAUSSIAN & BOKEH BLUR
  gaussian_bokeh: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 px = (1.0 / max(uRes, vec2(1.0))) * (uIntensity * (1.5 + uSize * 12.0));
    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    for (int i = -3; i <= 3; i++) {
      for (int j = -3; j <= 3; j++) {
        vec2 o = vec2(float(i), float(j));
        float dist = length(o);
        float w = uVariant >= 1.0 ? step(dist, 3.1) : exp(-dist * dist * 0.28);
        vec3 s = safeTex(uTex, vUv + o * px);
        if (uVariant >= 1.0) {
          float boost = 1.0 + smoothstep(0.6, 1.0, luma(s)) * (1.5 + uExtra.y * 2.5);
          acc += s * boost * w;
          wSum += w * (1.0 + (boost - 1.0) * 0.45);
        } else {
          acc += s * w;
          wSum += w;
        }
      }
    }
    acc /= max(wSum, 0.001);
    if (uExtra.x > 0.05) {
      // Soft Dream Glow blend
      acc = mix(acc, 1.0 - (1.0 - base.rgb) * (1.0 - acc), uExtra.x * 0.65);
    }
    gl_FragColor = finalizeColor(base, vec4(clamp(acc, 0.0, 1.0), base.a));
  }`,

  // 18. TILT-SHIFT & IRIS FOCUS
  tilt_shift: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 p = vUv - (vec2(0.5) + uPos * 0.45);
    p = rot2(uRotation) * p;
    float dist = uVariant >= 1.0 ? length(p * vec2(uRes.x / max(1.0, uRes.y), 1.0)) : abs(p.y);
    float blurMask = smoothstep(0.08 + uSize * 0.16, 0.26 + uSize * 0.34, dist);
    vec2 px = (1.0 / max(uRes, vec2(1.0))) * blurMask * uIntensity * (4.0 + uExtra.y * 14.0);
    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    for (int i = -2; i <= 2; i++) {
      for (int j = -2; j <= 2; j++) {
        vec2 o = vec2(float(i), float(j));
        float w = exp(-dot(o, o) * 0.25);
        acc += safeTex(uTex, vUv + o * px) * w;
        wSum += w;
      }
    }
    vec3 col = acc / max(wSum, 0.001);
    // Optional color saturation boost in sharp area
    float l = luma(col);
    col = mix(vec3(l), col, 1.0 + uExtra.x * 0.45 * (1.0 - blurMask));
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 19. SHAKE & IMPACT PUNCH
  shake_impact: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float t = uTime * (4.0 + uSpeed * 10.0);
    float amp = uIntensity * (0.015 + uSize * 0.055);
    float ox = (sin(t * 7.3) + cos(t * 13.7) * 0.5) * amp;
    float oy = (cos(t * 8.9) + sin(t * 11.3) * 0.5) * amp;
    float zoom = 1.0 + (amp * 2.2) + (uVariant >= 1.0 ? abs(sin(t * 2.2)) * 0.12 * uIntensity : 0.0);
    float rot = (sin(t * 5.3) * 0.06 * uExtra.x * uIntensity) + uRotation * 0.01;
    vec2 p = (vUv - 0.5) / zoom;
    p = rot2(rot) * p + vec2(ox, oy) + 0.5;
    // Mirror edges so shake never reveals ugly black borders
    vec2 mUv = abs(mod(p + 1.0, 2.0) - 1.0);
    float ca = amp * 0.4 * uExtra.z;
    vec3 col = vec3(
      safeTex(uTex, mUv + vec2(ca, 0.0)).r,
      safeTex(uTex, mUv).g,
      safeTex(uTex, mUv - vec2(ca, 0.0)).b
    );
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 20. WAVE / RIPPLE / LIQUID WARP
  wave_warp: `${COMMON_GLSL}
  uniform vec4 uRipples[12];
  uniform int uRippleCount;
  uniform vec2 uTouchPos;
  uniform float uTouchActive;
  uniform float uTouchTime;

  void main() {
    vec4 base = texture2D(uTex, vUv);
    float aspect = uRes.x / max(1.0, uRes.y);
    float t = uTime * (1.2 + uSpeed * 2.4);
    vec2 center = vec2(0.5) + uPos * 0.5;
    vec2 p = vUv - center;
    vec2 uv = vUv;
    float freq = 6.0 + uExtra.z * 26.0;
    float amp = uIntensity * (0.01 + uSize * 0.045);

    float hasInteractive = (uRippleCount > 0 || uTouchActive > 0.5) ? 1.0 : 0.0;

    if (uVariant < 1.0) {
      // Sine Wave Warp
      float baseScale = hasInteractive > 0.5 ? 0.35 : 1.0;
      uv.x += sin(uv.y * freq + t) * amp * baseScale;
      uv.y += cos(uv.x * freq * 0.7 + t * 0.8) * amp * uExtra.x * baseScale;
    } else if (uVariant < 2.0) {
      // Water Ripple from center when no touch ripples are active
      if (hasInteractive < 0.5) {
        vec2 pa = vec2(p.x * aspect, p.y);
        float d = length(pa);
        float w = sin(d * freq * 1.8 - t * 3.0) * exp(-d * (2.5 - uExtra.y * 1.5));
        vec2 dir = normalize(pa + vec2(0.0001));
        uv += vec2(dir.x / aspect, dir.y) * w * amp;
      }
    } else {
      // Liquid FBM Morph
      float baseScale = hasInteractive > 0.5 ? 0.35 : 1.0;
      float n1 = fbm(vUv * (3.0 + uExtra.z * 5.0) + t * 0.35);
      float n2 = fbm(vUv * (3.0 + uExtra.z * 5.0) - t * 0.25 + 4.3);
      uv += (vec2(n1, n2) - 0.5) * amp * 3.5 * baseScale;
    }

    // Real water ripples expanding from touch & drag points
    float rippleSpecular = 0.0;
    if (hasInteractive > 0.5) {
      vec2 totalOffset = vec2(0.0);
      float waveSpeed = 0.24 + uSpeed * 0.32;
      float rippleFreq = 26.0 + uExtra.z * 42.0;
      float dampingRate = mix(1.45, 0.38, clamp(uExtra.y, 0.0, 1.0));
      float packetWidth = 0.085 + uSize * 0.145;
      float rippleAmp = uIntensity * (0.015 + uSize * 0.044);

      for (int i = 0; i < 12; i++) {
        if (i >= uRippleCount) break;
        vec4 rp = uRipples[i];
        float age = rp.z;
        if (age >= 0.0 && age < 5.0) {
          vec2 dVec = (vUv - rp.xy) * vec2(aspect, 1.0);
          float dist = length(dVec);
          float frontR = age * waveSpeed;
          float behind = frontR - dist;

          // Causal circular wave front starting right at the touch origin and spreading outward
          float causal = smoothstep(-0.032, 0.018, behind);
          float trailFade = exp(-max(0.0, behind) / max(0.04, packetWidth));
          float timeFade = exp(-age * dampingRate);
          float spreadFade = 1.0 / (1.0 + dist * 2.35);
          float env = causal * trailFade * timeFade * spreadFade * rp.w;

          float centerSmooth = smoothstep(0.0, 0.012, dist + 0.002);
          float phase = (dist - frontR) * rippleFreq;
          float slope = cos(phase) * env * centerSmooth;

          vec2 dir = dVec / max(dist, 0.0005);
          totalOffset += dir * slope;
          rippleSpecular += max(0.0, slope) * 0.55;
        }
      }

      // Continuous live focal ripple moving smoothly with the finger
      if (uTouchActive > 0.5) {
        vec2 fVec = (vUv - uTouchPos) * vec2(aspect, 1.0);
        float fDist = length(fVec);
        float wakeRadius = 0.07 + uSize * 0.11;
        float fEnv = exp(-fDist / max(0.03, wakeRadius)) * (1.0 / (1.0 + fDist * 2.8));
        float fPhase = fDist * (rippleFreq * 1.1) - uTouchTime * (2.6 + uSpeed * 2.4);
        float fSlope = cos(fPhase) * fEnv * smoothstep(0.0, 0.01, fDist + 0.001);
        vec2 fDir = fVec / max(fDist, 0.0005);
        totalOffset += fDir * fSlope * 0.85;
        rippleSpecular += max(0.0, fSlope) * 0.45;
      }

      uv += vec2(totalOffset.x / aspect, totalOffset.y) * rippleAmp;
    }

    vec3 col = safeTex(uTex, abs(mod(uv + 1.0, 2.0) - 1.0));
    if (rippleSpecular > 0.001) {
      float glint = pow(clamp(rippleSpecular, 0.0, 1.2), 2.2) * 0.10 * clamp(uIntensity, 0.0, 1.5);
      col = clamp(col + vec3(0.88, 0.95, 1.0) * glint, 0.0, 1.0);
    }
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 21. GLASS SHATTER (VORONOI)
  glass_shatter: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float cells = 4.0 + (2.0 - uSize) * 8.0;
    vec2 st = vUv * cells;
    vec2 iSt = floor(st);
    vec2 fSt = fract(st);
    float mDist = 10.0;
    vec2 mPt = vec2(0.0);
    vec2 mId = vec2(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 nb = vec2(float(x), float(y));
        vec2 id = iSt + nb;
        vec2 pt = vec2(hash21(id), hash21(id + 17.3));
        pt = 0.5 + 0.42 * sin(uTime * uSpeed * 0.8 + 6.2831 * pt);
        vec2 diff = nb + pt - fSt;
        float dist = length(diff);
        if (dist < mDist) {
          mDist = dist;
          mPt = diff;
          mId = id;
        }
      }
    }
    vec2 offset = (vec2(hash21(mId + 2.1), hash21(mId + 8.9)) - 0.5) * 0.14 * uIntensity;
    vec3 col = safeTex(uTex, vUv + offset);
    float edge = smoothstep(0.04, 0.0, mDist) * 0.0;
    float crack = smoothstep(0.96, 1.0, abs(mPt.x) + abs(mPt.y)) * uExtra.x * uIntensity;
    col += mix(uColorA, vec3(1.0), 0.5) * (crack + edge);
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 22. CINEMATIC COLOR GRADING
  color_grade: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec3 col = base.rgb;
    float l = luma(col);
    // Contrast S-curve
    float contrast = mix(0.65, 1.65, uExtra.y);
    col = clamp((col - 0.5) * contrast + 0.5, 0.0, 1.0);
    // Lift / Gain split toning via uColorA (highlights) and uColorB (shadows)
    vec3 shadows = mix(col, col * uColorB * 1.45, (1.0 - smoothstep(0.0, 0.55, l)) * uIntensity * 0.65);
    vec3 highs = mix(shadows, shadows + (uColorA - 0.5) * 0.45, smoothstep(0.35, 1.0, l) * uIntensity * 0.65);
    col = clamp(highs, 0.0, 1.0);
    // Saturation control via uExtra.x
    float sat = mix(0.0, 1.85, uExtra.x);
    col = mix(vec3(luma(col)), col, sat);
    // Film Grain + Vignette via uExtra.z
    float grain = (hash21(vUv * uRes + uTime * 23.0) - 0.5) * 0.09 * uExtra.z * uIntensity;
    col += grain;
    float vig = smoothstep(0.88, 0.25, length(vUv - 0.5));
    col *= mix(1.0, mix(0.45, 1.0, vig), uExtra.z * 0.75 * uIntensity);
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 23. DUOTONE / LUT GRADE
  duotone_lut: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float l = luma(base.rgb);
    float contrast = mix(0.75, 1.65, uExtra.y);
    l = clamp((l - 0.5) * contrast + 0.5, 0.0, 1.0);
    vec3 duo = mix(uColorB, uColorA, smoothstep(uExtra.x * 0.35, 1.0 - uExtra.x * 0.2, l));
    vec3 col = mix(base.rgb, duo, clamp(uIntensity, 0.0, 1.0));
    float grain = (hash21(vUv * uRes + uTime * 19.0) - 0.5) * 0.07 * uExtra.z;
    gl_FragColor = finalizeColor(base, vec4(clamp(col + grain, 0.0, 1.0), base.a));
  }`,

  // 24. TRANSITIONS
  transition_fx: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    // Progress loops smoothly if speed > 0 and timeline isn't explicitly scrubbing
    float p = clamp(uProgress, 0.0, 1.0);
    if (uVariant >= 0.0 && uExtra.z > 0.85) {
      p = 0.5 + 0.5 * sin(uTime * (1.2 + uSpeed));
    }
    vec2 center = vec2(0.5) + uPos * 0.35;
    vec2 q = vUv - center;
    float aspect = uRes.x / max(1.0, uRes.y);
    vec3 col = base.rgb;
    float v = floor(uVariant + 0.5);
    if (v == 0.0) {
      // Zoom Flash / Exposure Dip
      float bell = sin(p * 3.14159);
      float z = 1.0 + bell * 0.55 * uSize * uIntensity;
      vec2 zUv = center + q / z;
      col = safeTex(uTex, zUv) + mix(uColorA, vec3(1.0), 0.7) * pow(max(0.0, bell), 2.0) * uIntensity * 0.9;
    } else if (v == 1.0) {
      // Iris / Diamond Reveal
      float d = uExtra.x > 0.5 ? (abs(q.x * aspect) + abs(q.y)) : length(vec2(q.x * aspect, q.y));
      float edge = smoothstep(p * 1.15 - 0.06, p * 1.15 + 0.06, d);
      col = mix(base.rgb, uColorB * 0.08, edge * uIntensity);
      float ring = exp(-abs(d - p * 1.15) * 32.0) * uExtra.y;
      col += uColorA * ring * uIntensity;
    } else if (v == 2.0) {
      // Split Curtain / Diagonal / Blinds Wipe
      vec2 rq = rot2(uRotation) * q;
      float coord = uExtra.x > 0.5 ? fract(rq.y * (4.0 + uSize * 8.0)) : abs(rq.x) * 2.0;
      float mask = smoothstep(p - 0.05, p + 0.05, coord);
      col = mix(base.rgb, uColorB * 0.1, mask * uIntensity);
    } else if (v == 3.0) {
      // Whip Pan Slide + Motion Blur
      float slide = (1.0 - p) * 0.75 * uIntensity;
      vec2 dir = rot2(uRotation) * vec2(slide, 0.0);
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        float f = float(i) / 5.0;
        acc += safeTex(uTex, fract(vUv + dir * (0.5 + f * 0.5)));
      }
      col = acc / 6.0;
    } else {
      // Luma Burn / Fade
      float burn = smoothstep(p - 0.2, p + 0.2, luma(base.rgb));
      col = mix(uColorB * 0.05, base.rgb + uColorA * (1.0 - burn) * 0.6, burn);
      col = mix(base.rgb, col, uIntensity);
    }
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 25. MASKING & SHAPES & COLOR ISOLATE
  mask_key: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 center = vec2(0.5) + uPos * 0.4;
    vec2 p = rot2(uRotation) * (vUv - center);
    float aspect = uRes.x / max(1.0, uRes.y);
    vec2 pa = vec2(p.x * aspect, p.y);
    float feather = max(0.005, uExtra.x * 0.25);
    float size = 0.15 + uSize * 0.42;
    float mask = 1.0;
    float v = floor(uVariant + 0.5);
    vec3 col = base.rgb;
    float alpha = base.a;
    if (v == 0.0) {
      // Circle / Oval Spotlight
      mask = smoothstep(size + feather, size - feather, length(pa));
      col = mix(base.rgb * (1.0 - uIntensity * (0.65 + uExtra.y * 0.35)), base.rgb, mask);
    } else if (v == 1.0) {
      // Letterbox / Split Cinema Bars
      float bar = 0.5 - (0.28 + uSize * 0.16);
      mask = step(bar, vUv.y) * step(vUv.y, 1.0 - bar);
      col = mix(uColorB * 0.02, base.rgb, mix(1.0, mask, uIntensity));
    } else if (v == 2.0) {
      // Diamond / Arch / Star shape cutout
      float d = abs(pa.x) + abs(pa.y);
      mask = smoothstep(size + feather, size - feather, d);
      col = mix(uColorB * 0.08, base.rgb, mix(1.0, mask, uIntensity));
      alpha = mix(base.a, mask * base.a, uExtra.z * uIntensity);
    } else if (v == 3.0) {
      // Color Isolate (keep hue near uColorA, desaturate everything else!)
      vec3 hImg = rgb2hsv(base.rgb);
      vec3 hKey = rgb2hsv(uColorA);
      float dh = abs(hImg.x - hKey.x);
      dh = min(dh, 1.0 - dh);
      float tol = 0.04 + uSize * 0.18;
      float keep = smoothstep(tol + feather, tol, dh) * smoothstep(0.12, 0.35, hImg.y);
      float g = luma(base.rgb);
      col = mix(vec3(g * (1.0 - uExtra.y * 0.3)), base.rgb, mix(1.0 - uIntensity, 1.0, keep));
    } else {
      // Linear Gradient Mask
      float g = smoothstep(-size, size, p.y);
      col = mix(uColorB * 0.1, base.rgb, mix(1.0, g, uIntensity));
      alpha = mix(base.a, g * base.a, uExtra.z * uIntensity);
    }
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 1.0)));
  }`,

  // 26. CHROMA & LUMA BACKGROUND REMOVAL
  chroma_key: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float keyAlpha = 1.0;
    float tol = 0.05 + uExtra.x * 0.55;
    float feather = max(0.01, uExtra.y * 0.25);
    if (uVariant < 1.5) {
      // Chroma Key RGB distance to uColorA
      float dist = distance(base.rgb, uColorA);
      keyAlpha = smoothstep(tol, tol + feather, dist);
    } else if (uVariant < 2.5) {
      // Luma Key Dark (remove dark bg)
      keyAlpha = smoothstep(tol, tol + feather, luma(base.rgb));
    } else {
      // Luma Key Bright (remove bright bg)
      keyAlpha = smoothstep(1.0 - tol, 1.0 - tol - feather, luma(base.rgb));
    }
    // Replace removed background with uColorB or transparent checkerboard via uExtra.z
    vec3 outCol = mix(uColorB, base.rgb, keyAlpha);
    float outA = mix(mix(1.0, 0.0, uExtra.z), base.a, keyAlpha);
    gl_FragColor = finalizeColor(base, vec4(clamp(outCol, 0.0, 1.0), clamp(outA, 0.0, 1.0)));
  }`,

  // 27. FOOTBALL: PLAYER SPOTLIGHT
  football_spotlight: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
    vec2 center = vec2(0.5) + uPos * 0.45;
    vec2 p = (vUv - center) * aspect;
    float radius = 0.14 + uSize * 0.26;
    float soft = 0.06 + uExtra.x * 0.24;
    float spot = smoothstep(radius + soft, radius - soft * 0.5, length(p));
    // Overhead stadium beam cone
    float cone = smoothstep(radius * 2.2, 0.0, abs(p.x * (1.2 - vUv.y * 0.45))) * smoothstep(0.0, 0.85, vUv.y);
    vec3 dimBg = base.rgb * mix(1.0, 0.18 + (1.0 - uExtra.y) * 0.28, uIntensity);
    vec3 lit = base.rgb * (1.0 + uIntensity * 0.35);
    vec3 outCol = mix(dimBg, lit, spot) + uColorA * cone * 0.18 * uIntensity;
    // Rim halo around player spotlight edge
    float ring = exp(-abs(length(p) - radius) * 28.0) * uExtra.z * uIntensity * 0.5;
    outCol += uColorB * ring;
    gl_FragColor = finalizeColor(base, vec4(clamp(outCol, 0.0, 1.0), base.a));
  }`,

  // 28. FOOTBALL: STADIUM FLOODLIGHTS
  football_floodlight: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float t = uTime * (0.4 + uSpeed);
    vec2 p = vUv - vec2(0.5 + uPos.x * 0.3, 1.05);
    vec2 pL = vUv - vec2(0.08 + uPos.x * 0.2, 0.96);
    vec2 pR = vUv - vec2(0.92 + uPos.x * 0.2, 0.96);
    float beamL = exp(-pow(abs(pL.x + pL.y * (0.55 + sin(t) * 0.08)), 1.5) * (6.0 - uSize * 2.2)) * smoothstep(0.1, 1.0, vUv.y);
    float beamR = exp(-pow(abs(pR.x - pR.y * (0.55 + cos(t) * 0.08)), 1.5) * (6.0 - uSize * 2.2)) * smoothstep(0.1, 1.0, vUv.y);
    float flareL = exp(-length(pL * vec2(1.4, 1.0)) * (4.5 - uSize)) * 0.9;
    float flareR = exp(-length(pR * vec2(1.4, 1.0)) * (4.5 - uSize)) * 0.9;
    vec3 lights = (uColorA * (beamL + flareL) + uColorB * (beamR + flareR)) * uIntensity * (0.6 + uExtra.x * 0.7);
    // Atmospheric mist boost
    float mist = fbm(vUv * vec2(3.5, 2.0) + vec2(t * 0.08, 0.0)) * uExtra.y * 0.22 * uIntensity;
    vec3 col = 1.0 - (1.0 - base.rgb) * (1.0 - clamp(lights + uColorA * mist * vUv.y, 0.0, 1.0));
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 29. FOOTBALL: GOAL IMPACT SHAKE + FLASH + ZOOM
  football_impact: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    float t = uTime * (3.0 + uSpeed * 7.0);
    vec2 center = vec2(0.5) + uPos * 0.4;
    float punch = pow(max(0.0, 0.5 + 0.5 * sin(t * 2.0)), 4.0) * uIntensity;
    float zoom = 1.0 + punch * (0.14 + uSize * 0.14);
    vec2 shake = vec2(sin(t * 17.0), cos(t * 19.0)) * 0.015 * punch * uExtra.x;
    vec2 uv = center + (vUv - center) / zoom + shake;
    vec2 mUv = abs(mod(uv + 1.0, 2.0) - 1.0);
    float ca = (0.004 + punch * 0.016) * uExtra.z;
    vec3 col = vec3(
      safeTex(uTex, mUv + vec2(ca, 0.0)).r,
      safeTex(uTex, mUv).g,
      safeTex(uTex, mUv - vec2(ca, 0.0)).b
    );
    // Subtle speed streaks radiating from center
    vec2 p = (vUv - center) * vec2(uRes.x / max(1.0, uRes.y), 1.0);
    float ang = atan(p.y, p.x);
    float streaks = pow(max(0.0, sin(ang * 28.0 + t * 2.0)), 14.0) * smoothstep(0.18, 0.65, length(p));
    col += mix(uColorA, uColorB, 0.5) * (streaks * 0.45 + punch * 0.22 * uExtra.y);
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 30. FOOTBALL: PITCH TURF POP & BROADCAST GRADE
  football_pitch: `${COMMON_GLSL}
  void main() {
    vec4 base = texture2D(uTex, vUv);
    vec3 col = base.rgb;
    vec3 hsv = rgb2hsv(col);
    // Boost greens (turf pitch) around hue 0.30
    float dGreen = abs(hsv.x - 0.31);
    float greenMask = smoothstep(0.14, 0.03, dGreen) * smoothstep(0.12, 0.35, hsv.y);
    hsv.y = clamp(hsv.y * (1.0 + greenMask * 0.65 * uIntensity * uExtra.x), 0.0, 1.0);
    hsv.z = clamp(hsv.z * (1.0 + greenMask * 0.14 * uIntensity), 0.0, 1.0);
    col = hsv2rgb(hsv);
    // Crisp broadcast contrast & clarity
    float contrast = mix(0.95, 1.45, uExtra.y);
    col = clamp((col - 0.5) * contrast + 0.5, 0.0, 1.0);
    // Subtle cool night-derby / golden-boot split tone
    float l = luma(col);
    col = mix(col, mix(col * uColorB * 1.3, col + uColorA * 0.18, l), uExtra.z * 0.42 * uIntensity);
    gl_FragColor = finalizeColor(base, vec4(clamp(col, 0.0, 1.0), base.a));
  }`,

  // 31. RAINFALL (Video Star-inspired light, natural, continuously falling raindrops)
  rainfall: `${COMMON_GLSL}
  void sampleNaturalRain(
    vec2 uvAspect,
    float gridScale,
    float density,
    float sizeNorm,
    float speedVal,
    float timeVal,
    float seed,
    inout float rainMask,
    inout float rainGlint,
    inout vec2 rainRefract
  ) {
    // Gentle 5-degree natural breeze angle
    float angle = 0.087;
    float ca = cos(angle);
    float sa = sin(angle);
    vec2 rp = vec2(uvAspect.x * ca - uvAspect.y * sa, uvAspect.x * sa + uvAspect.y * ca);

    vec2 q = rp * gridScale;
    float yStretch = 0.30;
    float ix = floor(q.x);

    for (int i = -1; i <= 1; i++) {
      float nx = ix + float(i);
      float hCol1 = hash21(vec2(nx, 4.17 + seed));
      float hCol2 = hash21(vec2(nx, 23.89 + seed));
      float colSpeed = max(0.0, speedVal) * (0.72 + 0.62 * hCol1);
      float colPhase = hCol2 * 17.0;
      float qy = q.y * yStretch + timeVal * colSpeed * 1.65 + colPhase;
      float iy = floor(qy);

      for (int j = -1; j <= 1; j++) {
        float ny = iy + float(j);
        vec2 cellId = vec2(nx, ny + seed * 29.0);

        float hSpawn = hash21(cellId + 1.31);
        if (hSpawn > mix(0.04, 0.92, clamp(density, 0.0, 1.0))) continue;

        float hX = hash21(cellId + 13.73);
        float hY = hash21(cellId + 41.29);
        float hLen = hash21(cellId + 67.51);
        float hThick = hash21(cellId + 89.17);
        float hBright = hash21(cellId + 53.07);

        float cx = nx + 0.5 + (hX - 0.5) * 0.72;
        float cy = ny + 0.5 + (hY - 0.5) * 0.56;

        float dx = q.x - cx;
        float dy = (qy - cy) / yStretch;

        float halfW = mix(0.022, 0.048, hThick) * mix(0.60, 1.40, sizeNorm);
        float halfL = mix(0.32, 0.78, hLen) * mix(0.62, 1.32, sizeNorm);

        if (abs(dx) > halfW * 1.6 || abs(dy) > halfL) continue;

        // Taper tail gently toward top (dy > 0 in bottom-up vUv) and round leading bottom tip (dy < 0)
        float nyNorm = clamp(dy / max(0.001, halfL), -1.0, 1.0);
        float tailFade = smoothstep(1.0, -0.45, nyNorm) * (1.0 - smoothstep(-0.70, -1.0, nyNorm));
        float taperW = halfW * mix(1.10, 0.42, smoothstep(-0.65, 1.0, nyNorm));
        float across = 1.0 - smoothstep(taperW * 0.25, taperW * 1.15, abs(dx));
        float headBoost = smoothstep(-0.15, -0.82, nyNorm) * (1.0 - smoothstep(-0.84, -1.0, nyNorm));

        float drop = across * tailFade * (0.42 + 0.58 * headBoost) * (0.65 + 0.35 * hBright);
        if (drop > rainMask) {
          rainMask = drop;
          rainGlint = headBoost * across * (0.55 + 0.45 * hBright);
          float nxNorm = dx / max(0.001, taperW);
          rainRefract = vec2(nxNorm * 0.0032, -0.0015) * drop;
        }
      }
    }
  }

  void main() {
    vec4 base = texture2D(uTex, vUv);
    float aspect = uRes.x / max(1.0, uRes.y);
    vec2 uvAspect = vec2(vUv.x * aspect, vUv.y);

    float density = clamp(uExtra.x, 0.0, 1.0);
    float sizeNorm = clamp((uSize - 0.05) / 1.95, 0.0, 1.0);
    float baseScale = mix(22.0, 8.2, sizeNorm);
    float speedVal = max(0.0, uSpeed);

    float rainMask = 0.0;
    float rainGlint = 0.0;
    vec2 rainRefract = vec2(0.0);

    // Three staggered natural rain depth layers
    sampleNaturalRain(uvAspect, baseScale, density * 0.72, sizeNorm, speedVal * 1.25, uTime, 0.0, rainMask, rainGlint, rainRefract);
    sampleNaturalRain(uvAspect + vec2(0.37, 0.61), baseScale * 1.48, density * 0.90, sizeNorm * 0.88, speedVal * 0.95, uTime, 7.0, rainMask, rainGlint, rainRefract);
    sampleNaturalRain(uvAspect + vec2(0.73, 0.19), baseScale * 2.15, density, sizeNorm * 0.76, speedVal * 0.72, uTime, 15.0, rainMask, rainGlint, rainRefract);

    vec3 outCol = base.rgb;
    if (rainMask > 0.002 && density > 0.002) {
      vec3 through = safeTex(uTex, vUv - rainRefract);
      vec3 dropTint = mix(through * 1.08 + vec3(0.04, 0.06, 0.09), vec3(0.88, 0.95, 1.0), 0.24 + rainGlint * 0.36);
      outCol = mix(base.rgb, clamp(dropTint, 0.0, 1.0), rainMask * clamp(uIntensity, 0.0, 1.5));
    }

    gl_FragColor = finalizeColor(base, vec4(clamp(outCol, 0.0, 1.0), base.a));
  }`,
};

export const PASSTHROUGH_SHADER = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uOrigTex;
uniform vec2 uRes;
uniform float uMediaAspect;
uniform int uMediaFit;
uniform float uSplitX;
uniform int uShowSplit;
void main() {
  vec4 fx = texture2D(uTex, vUv);
  if (uShowSplit == 1 && vUv.x < uSplitX) {
    float canvasAspect = uRes.x / max(1.0, uRes.y);
    vec2 p = vUv - vec2(0.5);
    if (uMediaAspect > 0.01 && abs(uMediaAspect - canvasAspect) > 0.01) {
      if (uMediaFit == 1) {
        if (uMediaAspect > canvasAspect) {
          p.x *= canvasAspect / uMediaAspect;
        } else {
          p.y *= uMediaAspect / canvasAspect;
        }
      } else {
        if (uMediaAspect > canvasAspect) {
          p.y *= uMediaAspect / canvasAspect;
        } else {
          p.x *= canvasAspect / uMediaAspect;
        }
      }
    }
    vec2 origUv = p + vec2(0.5);
    if (origUv.x < 0.0 || origUv.x > 1.0 || origUv.y < 0.0 || origUv.y > 1.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    gl_FragColor = texture2D(uOrigTex, origUv);
    return;
  }
  gl_FragColor = fx;
}
`;

export const BASE_TRANSFORM_SHADER = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uMediaAspect;
uniform int uMediaFit;
uniform vec2 uPos;
uniform vec2 uScale;
uniform float uRotation;
uniform vec2 uFlip;
uniform float uOpacity;
uniform float uBlur;
uniform float uGlow;
uniform vec3 uColorA;
uniform float uVisible;

vec4 sampleWithBlur(vec2 uv, float blurAmt) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4(0.0);
  }
  if (blurAmt < 0.002) {
    return texture2D(uTex, uv);
  }
  vec2 stepUv = (blurAmt * 18.0) / max(uRes, vec2(1.0));
  vec4 acc = texture2D(uTex, uv) * 0.22;
  acc += texture2D(uTex, clamp(uv + vec2(stepUv.x, 0.0), 0.0, 1.0)) * 0.12;
  acc += texture2D(uTex, clamp(uv - vec2(stepUv.x, 0.0), 0.0, 1.0)) * 0.12;
  acc += texture2D(uTex, clamp(uv + vec2(0.0, stepUv.y), 0.0, 1.0)) * 0.12;
  acc += texture2D(uTex, clamp(uv - vec2(0.0, stepUv.y), 0.0, 1.0)) * 0.12;
  acc += texture2D(uTex, clamp(uv + vec2(stepUv.x, stepUv.y) * 0.72, 0.0, 1.0)) * 0.075;
  acc += texture2D(uTex, clamp(uv + vec2(-stepUv.x, stepUv.y) * 0.72, 0.0, 1.0)) * 0.075;
  acc += texture2D(uTex, clamp(uv + vec2(stepUv.x, -stepUv.y) * 0.72, 0.0, 1.0)) * 0.075;
  acc += texture2D(uTex, clamp(uv + vec2(-stepUv.x, -stepUv.y) * 0.72, 0.0, 1.0)) * 0.075;
  return acc;
}

void main() {
  if (uVisible < 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }
  float aspect = uRes.x / max(1.0, uRes.y);
  // Move origin to center and apply user offset
  vec2 p = vUv - vec2(0.5) - uPos * 0.5;
  // Aspect-correct rotation
  p.x *= aspect;
  float s = sin(uRotation);
  float c = cos(uRotation);
  p = mat2(c, -s, s, c) * p;
  p.x /= aspect;
  // Independent width & height scale
  p /= max(uScale, vec2(0.05));
  // Preserve source media aspect ratio (never stretch or distort)
  if (uMediaAspect > 0.01 && abs(uMediaAspect - aspect) > 0.01) {
    if (uMediaFit == 1) {
      // Cover / Fill canvas edge-to-edge
      if (uMediaAspect > aspect) {
        p.x *= aspect / uMediaAspect;
      } else {
        p.y *= uMediaAspect / aspect;
      }
    } else {
      // Contain / Fit full media inside canvas
      if (uMediaAspect > aspect) {
        p.y *= uMediaAspect / aspect;
      } else {
        p.x *= aspect / uMediaAspect;
      }
    }
  }
  // Horizontal & vertical flip
  p *= uFlip;
  vec2 uv = p + vec2(0.5);

  vec4 col = sampleWithBlur(uv, uBlur);

  if (uGlow > 0.002 && col.a > 0.001) {
    vec2 gStep = (0.014 + uGlow * 0.025) * vec2(1.0, aspect);
    vec3 glowAcc = vec3(0.0);
    glowAcc += texture2D(uTex, clamp(uv + vec2(gStep.x, 0.0), 0.0, 1.0)).rgb;
    glowAcc += texture2D(uTex, clamp(uv - vec2(gStep.x, 0.0), 0.0, 1.0)).rgb;
    glowAcc += texture2D(uTex, clamp(uv + vec2(0.0, gStep.y), 0.0, 1.0)).rgb;
    glowAcc += texture2D(uTex, clamp(uv - vec2(0.0, gStep.y), 0.0, 1.0)).rgb;
    glowAcc *= 0.25;
    float lum = dot(glowAcc, vec3(0.2126, 0.7152, 0.0722));
    vec3 bloom = mix(glowAcc, uColorA, 0.35) * smoothstep(0.18, 0.9, lum) * uGlow * 1.15;
    col.rgb = clamp(col.rgb + bloom, 0.0, 1.0);
  }

  gl_FragColor = vec4(col.rgb, col.a * clamp(uOpacity, 0.0, 1.0));
}
`;

export const POST_BLUR_GLOW_SHADER = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uBlur;
uniform float uGlow;
uniform vec3 uColorA;

void main() {
  vec4 base = texture2D(uTex, vUv);
  vec3 col = base.rgb;

  if (uBlur > 0.002) {
    vec2 stepUv = (uBlur * 16.0) / max(uRes, vec2(1.0));
    vec3 acc = col * 0.22;
    acc += texture2D(uTex, clamp(vUv + vec2(stepUv.x, 0.0), 0.0, 1.0)).rgb * 0.12;
    acc += texture2D(uTex, clamp(vUv - vec2(stepUv.x, 0.0), 0.0, 1.0)).rgb * 0.12;
    acc += texture2D(uTex, clamp(vUv + vec2(0.0, stepUv.y), 0.0, 1.0)).rgb * 0.12;
    acc += texture2D(uTex, clamp(vUv - vec2(0.0, stepUv.y), 0.0, 1.0)).rgb * 0.12;
    acc += texture2D(uTex, clamp(vUv + vec2(stepUv.x, stepUv.y) * 0.72, 0.0, 1.0)).rgb * 0.075;
    acc += texture2D(uTex, clamp(vUv + vec2(-stepUv.x, stepUv.y) * 0.72, 0.0, 1.0)).rgb * 0.075;
    acc += texture2D(uTex, clamp(vUv + vec2(stepUv.x, -stepUv.y) * 0.72, 0.0, 1.0)).rgb * 0.075;
    acc += texture2D(uTex, clamp(vUv + vec2(-stepUv.x, -stepUv.y) * 0.72, 0.0, 1.0)).rgb * 0.075;
    col = acc;
  }

  if (uGlow > 0.002) {
    float aspect = uRes.x / max(1.0, uRes.y);
    vec2 gStep = (0.012 + uGlow * 0.022) * vec2(1.0, aspect);
    vec3 g = texture2D(uTex, clamp(vUv + vec2(gStep.x, 0.0), 0.0, 1.0)).rgb
           + texture2D(uTex, clamp(vUv - vec2(gStep.x, 0.0), 0.0, 1.0)).rgb
           + texture2D(uTex, clamp(vUv + vec2(0.0, gStep.y), 0.0, 1.0)).rgb
           + texture2D(uTex, clamp(vUv - vec2(0.0, gStep.y), 0.0, 1.0)).rgb;
    g *= 0.25;
    float lum = dot(g, vec3(0.2126, 0.7152, 0.0722));
    col = clamp(col + mix(g, uColorA, 0.3) * smoothstep(0.2, 0.9, lum) * uGlow * 1.1, 0.0, 1.0);
  }

  gl_FragColor = vec4(col, base.a);
}
`;

