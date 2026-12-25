/**
 * Dedicated hardware-accelerated WebGL renderer for the Image Swing (تأرجح الصورة) effect.
 * Implements seamless GPU edge mirroring (ping-pong reflection with half-texel seam guard)
 * so rotating/swinging images or videos never expose black corners, borders, or transparent gaps
 * while strictly preserving original aspect ratio and pixel sharpness.
 */

const SWING_VERTEX_SRC = `
attribute vec2 aPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const SWING_FRAGMENT_SRC = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uStageSize;
uniform vec2 uSrcSize;
uniform float uFitMode;
uniform float uMirror;
uniform vec2 uPivot;
uniform vec2 uTranslate;
uniform float uRotRad;
uniform float uScale;

// Back-section Water Surface & Multi-Touch Ripple uniforms
uniform float uRippleEnabled;
uniform float uRippleStrength;
uniform float uRippleSpeed;
uniform float uRippleSize;
uniform float uRippleAmbient;
uniform float uRippleTime;
uniform vec2 uTouchPos;
uniform float uTouchActive;
uniform int uRippleCount;
uniform vec4 uRipples[24];

varying vec2 vUv;

vec2 mirrorUV(vec2 uv) {
  // Seamless triangle-wave reflection across all boundaries & corners
  vec2 m = abs(mod(uv - 1.0, 2.0) - 1.0);
  // Half-texel inset prevents double-edge seam artifacts on mirror boundaries
  vec2 halfTexel = 0.5 / max(uSrcSize, vec2(1.0));
  return clamp(m, halfTexel, 1.0 - halfTexel);
}

void main() {
  // Convert GL bottom-up UV to screen top-down normalized coordinates [0..1, 0..1]
  vec2 screenNorm = vec2(vUv.x, 1.0 - vUv.y);
  float stageAspect = uStageSize.x / max(1.0, uStageSize.y);
  vec2 aspectVec = vec2(stageAspect, 1.0);

  vec2 rippleUVOffset = vec2(0.0);
  float waterGlint = 0.0;

  if (uRippleEnabled > 0.5 && uRippleStrength > 0.001) {
    float spd = max(0.08, uRippleSpeed);
    float sz = max(0.18, uRippleSize);
    float t = uRippleTime * (0.9 + spd * 1.15);

    // 1. Living water surface currents (organic multi-directional swells, curves & refractions)
    if (uRippleAmbient > 0.001) {
      vec2 wUv = screenNorm * aspectVec * (4.2 / sqrt(sz));
      float w1 = sin(wUv.x * 2.1 + wUv.y * 1.4 - t * 1.45);
      float w2 = cos(wUv.x * 1.6 - wUv.y * 2.3 + t * 1.2);
      float w3 = sin((wUv.x + wUv.y) * 3.1 + sin(wUv.x * 1.2 + t * 0.7) * 1.4 - t * 1.7);
      float w4 = cos((wUv.x - wUv.y) * 2.6 + cos(wUv.y * 1.5 - t * 0.6) * 1.2 + t * 1.35);

      vec2 surfSlope = vec2(
        w1 * 0.42 + w3 * 0.34 + w4 * 0.24,
        w2 * 0.42 - w3 * 0.28 + w4 * 0.34
      );
      float ambientAmp = uRippleStrength * uRippleAmbient * (0.005 + sz * 0.0085);
      rippleUVOffset += vec2(surfSlope.x / stageAspect, surfSlope.y) * ambientAmp;
      waterGlint += max(0.0, surfSlope.x * 0.55 + surfSlope.y * 0.55) * 0.22 * uRippleAmbient;
    }

    // 2. Concentric expanding water ripples originating from every touch point
    vec2 totalRippleSlope = vec2(0.0);
    float waveSpeed = 0.22 + spd * 0.28;
    float ringFreq = 24.0 + (2.1 - clamp(sz, 0.2, 2.0)) * 22.0;
    float packetWidth = 0.075 + sz * 0.135;
    float dampingRate = mix(1.15, 0.48, clamp((sz - 0.2) / 1.8, 0.0, 1.0));
    float touchAmp = uRippleStrength * (0.012 + sz * 0.032);

    for (int i = 0; i < 24; i++) {
      if (i >= uRippleCount) break;
      vec4 rp = uRipples[i];
      float age = rp.z;
      if (age >= 0.0 && age < 5.2) {
        vec2 dVec = (screenNorm - rp.xy) * aspectVec;
        float dist = length(dVec);
        float frontR = age * waveSpeed;
        float behind = frontR - dist;

        // Causal circular wave front starting at touch origin and expanding outward
        float causal = smoothstep(-0.03, 0.016, behind);
        float trailFade = exp(-max(0.0, behind) / max(0.04, packetWidth));
        float timeFade = exp(-age * dampingRate);
        float spreadFade = 1.0 / (1.0 + dist * 2.25);
        float env = causal * trailFade * timeFade * spreadFade * rp.w;

        float centerSmooth = smoothstep(0.0, 0.012, dist + 0.002);
        float phase = (dist - frontR) * ringFreq;
        float slope = cos(phase) * env * centerSmooth;

        vec2 dir = dVec / max(dist, 0.0005);
        totalRippleSlope += dir * slope;
        waterGlint += max(0.0, slope) * 0.55;
      }
    }

    // 3. Real-time continuous finger-following water disturbance
    if (uTouchActive > 0.5) {
      vec2 fVec = (screenNorm - uTouchPos) * aspectVec;
      float fDist = length(fVec);
      float wakeR = 0.065 + sz * 0.105;
      float fEnv = exp(-fDist / max(0.03, wakeR)) * (1.0 / (1.0 + fDist * 2.6));
      float fPhase = fDist * (ringFreq * 1.1) - uRippleTime * (2.6 + spd * 2.2);
      float fSlope = cos(fPhase) * fEnv * smoothstep(0.0, 0.01, fDist + 0.001);
      vec2 fDir = fVec / max(fDist, 0.0005);
      totalRippleSlope += fDir * fSlope * 0.9;
      waterGlint += max(0.0, fSlope) * 0.45;
    }

    rippleUVOffset += vec2(totalRippleSlope.x / stageAspect, totalRippleSlope.y) * touchAmp;
  }

  vec2 warpedScreen = screenNorm + rippleUVOffset;
  vec2 p = warpedScreen * uStageSize;
  vec2 pivotPx = uPivot * uStageSize;
  vec2 transPx = uTranslate * uStageSize;

  // Inverse of forward swing: p = pivot + scale * R(theta) * (q - pivot) + translate
  vec2 rel = (p - transPx - pivotPx) / max(0.0001, uScale);
  float c = cos(uRotRad);
  float s = sin(uRotRad);
  vec2 unrot = vec2(rel.x * c + rel.y * s, -rel.x * s + rel.y * c);
  vec2 qNorm = (pivotPx + unrot) / max(uStageSize, vec2(1.0));

  // Map pre-swing stage coordinates to original media UV with zero stretching or cropping
  float srcAspect = uSrcSize.x / max(1.0, uSrcSize.y);

  vec2 fitRatio;
  if (uFitMode > 0.5) {
    fitRatio = srcAspect > stageAspect
      ? vec2(stageAspect / srcAspect, 1.0)
      : vec2(1.0, srcAspect / stageAspect);
  } else {
    fitRatio = srcAspect > stageAspect
      ? vec2(1.0, srcAspect / stageAspect)
      : vec2(stageAspect / srcAspect, 1.0);
  }

  vec2 mediaUV = (qNorm - 0.5) * fitRatio + 0.5;

  vec3 col;
  if (uMirror > 0.5) {
    col = texture2D(uTex, mirrorUV(mediaUV)).rgb;
  } else {
    vec2 edgeDist = min(mediaUV, 1.0 - mediaUV);
    vec2 aa = 1.0 / max(uSrcSize * 0.5, vec2(1.0));
    float inside = smoothstep(-aa.x, aa.x, edgeDist.x) * smoothstep(-aa.y, aa.y, edgeDist.y);
    vec3 bg = vec3(0.0588, 0.0706, 0.0980);
    vec3 fg = texture2D(uTex, mirrorUV(mediaUV)).rgb;
    col = mix(bg, fg, inside);
  }

  if (waterGlint > 0.001) {
    float spec = pow(clamp(waterGlint, 0.0, 1.35), 2.1) * 0.13 * clamp(uRippleStrength, 0.0, 1.5);
    col = clamp(col + vec3(0.86, 0.95, 1.0) * spec, 0.0, 1.0);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export interface BackTouchRippleNode {
  x: number; // 0..1 screenNorm X
  y: number; // 0..1 screenNorm Y (top-down)
  birthMs: number;
  strength: number;
}

export interface SwingRenderFrameParams {
  source: HTMLImageElement | HTMLVideoElement | null;
  srcWidth: number;
  srcHeight: number;
  stageWidth: number;
  stageHeight: number;
  fitMode: 'contain' | 'cover';
  mirrorEdges: boolean;
  pivotX: number;
  pivotY: number;
  translateXPct: number;
  translateYPct: number;
  rotateDeg: number;
  scale: number;
  uploadTexture?: boolean;
  ripple?: {
    enabled: boolean;
    strength: number;
    speed: number;
    size: number;
    ambientFlow: number;
    timeSec: number;
    nowMs: number;
    touchPos: { x: number; y: number } | null;
    touchActive: boolean;
    ripples: BackTouchRippleNode[];
  };
}

export class SwingMirrorRenderer {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private tex: WebGLTexture;
  private vbo: WebGLBuffer;
  private hasTexture = false;
  private ripplesBuffer = new Float32Array(24 * 4);
  private uniforms: {
    uTex: WebGLUniformLocation | null;
    uStageSize: WebGLUniformLocation | null;
    uSrcSize: WebGLUniformLocation | null;
    uFitMode: WebGLUniformLocation | null;
    uMirror: WebGLUniformLocation | null;
    uPivot: WebGLUniformLocation | null;
    uTranslate: WebGLUniformLocation | null;
    uRotRad: WebGLUniformLocation | null;
    uScale: WebGLUniformLocation | null;
    uRippleEnabled: WebGLUniformLocation | null;
    uRippleStrength: WebGLUniformLocation | null;
    uRippleSpeed: WebGLUniformLocation | null;
    uRippleSize: WebGLUniformLocation | null;
    uRippleAmbient: WebGLUniformLocation | null;
    uRippleTime: WebGLUniformLocation | null;
    uTouchPos: WebGLUniformLocation | null;
    uTouchActive: WebGLUniformLocation | null;
    uRippleCount: WebGLUniformLocation | null;
    uRipples: WebGLUniformLocation | null;
  };

  constructor(private canvas: HTMLCanvasElement) {
    const opts: WebGLContextAttributes = {
      antialias: true,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    };
    const gl =
      (canvas.getContext('webgl', opts) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl', opts) as WebGLRenderingContext | null);
    if (!gl) {
      throw new Error('WebGL unavailable');
    }
    this.gl = gl;

    const vs = this.compile(gl.VERTEX_SHADER, SWING_VERTEX_SRC);
    const fs = this.compile(gl.FRAGMENT_SHADER, SWING_FRAGMENT_SRC);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Failed to create Swing WebGL program');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Swing program link failed: ${info}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;

    // Fullscreen quad: pos (x,y), uv (u,v)
    const quad = new Float32Array([
      -1, -1, 0, 0,
       1, -1, 1, 0,
      -1,  1, 0, 1,
       1,  1, 1, 1,
    ]);
    const vbo = gl.createBuffer();
    if (!vbo) throw new Error('Failed to create Swing VBO');
    this.vbo = vbo;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'aPos');
    const aUv = gl.getAttribLocation(prog, 'aUv');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create Swing texture');
    this.tex = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.uniforms = {
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uStageSize: gl.getUniformLocation(prog, 'uStageSize'),
      uSrcSize: gl.getUniformLocation(prog, 'uSrcSize'),
      uFitMode: gl.getUniformLocation(prog, 'uFitMode'),
      uMirror: gl.getUniformLocation(prog, 'uMirror'),
      uPivot: gl.getUniformLocation(prog, 'uPivot'),
      uTranslate: gl.getUniformLocation(prog, 'uTranslate'),
      uRotRad: gl.getUniformLocation(prog, 'uRotRad'),
      uScale: gl.getUniformLocation(prog, 'uScale'),
      uRippleEnabled: gl.getUniformLocation(prog, 'uRippleEnabled'),
      uRippleStrength: gl.getUniformLocation(prog, 'uRippleStrength'),
      uRippleSpeed: gl.getUniformLocation(prog, 'uRippleSpeed'),
      uRippleSize: gl.getUniformLocation(prog, 'uRippleSize'),
      uRippleAmbient: gl.getUniformLocation(prog, 'uRippleAmbient'),
      uRippleTime: gl.getUniformLocation(prog, 'uRippleTime'),
      uTouchPos: gl.getUniformLocation(prog, 'uTouchPos'),
      uTouchActive: gl.getUniformLocation(prog, 'uTouchActive'),
      uRippleCount: gl.getUniformLocation(prog, 'uRippleCount'),
      uRipples:
        gl.getUniformLocation(prog, 'uRipples[0]') ??
        gl.getUniformLocation(prog, 'uRipples'),
    };
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Shader creation failed');
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Swing shader error: ${info}`);
    }
    return shader;
  }

  public uploadSource(source: HTMLImageElement | HTMLVideoElement): boolean {
    const gl = this.gl;
    if (source instanceof HTMLVideoElement && source.readyState < 2) {
      return false;
    }
    if (source instanceof HTMLImageElement && (!source.complete || source.naturalWidth === 0)) {
      return false;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this.hasTexture = true;
    return true;
  }

  public render(params: SwingRenderFrameParams): void {
    const gl = this.gl;
    if (params.uploadTexture && params.source) {
      this.uploadSource(params.source);
    } else if (!this.hasTexture && params.source) {
      this.uploadSource(params.source);
    }
    if (!this.hasTexture) return;

    const w = Math.max(2, Math.round(params.stageWidth));
    const h = Math.max(2, Math.round(params.stageHeight));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.uniforms.uTex, 0);

    gl.uniform2f(this.uniforms.uStageSize, w, h);
    gl.uniform2f(
      this.uniforms.uSrcSize,
      Math.max(1, params.srcWidth),
      Math.max(1, params.srcHeight)
    );
    gl.uniform1f(this.uniforms.uFitMode, params.fitMode === 'cover' ? 1.0 : 0.0);
    gl.uniform1f(this.uniforms.uMirror, params.mirrorEdges ? 1.0 : 0.0);
    gl.uniform2f(this.uniforms.uPivot, params.pivotX, params.pivotY);
    gl.uniform2f(
      this.uniforms.uTranslate,
      params.translateXPct * 0.01,
      params.translateYPct * 0.01
    );
    gl.uniform1f(this.uniforms.uRotRad, (params.rotateDeg * Math.PI) / 180);
    gl.uniform1f(this.uniforms.uScale, Math.max(0.05, params.scale));

    const rip = params.ripple;
    if (rip && rip.enabled) {
      gl.uniform1f(this.uniforms.uRippleEnabled, 1.0);
      gl.uniform1f(this.uniforms.uRippleStrength, rip.strength);
      gl.uniform1f(this.uniforms.uRippleSpeed, rip.speed);
      gl.uniform1f(this.uniforms.uRippleSize, rip.size);
      gl.uniform1f(this.uniforms.uRippleAmbient, rip.ambientFlow);
      gl.uniform1f(this.uniforms.uRippleTime, rip.timeSec);
      gl.uniform2f(
        this.uniforms.uTouchPos,
        rip.touchPos ? rip.touchPos.x : 0.5,
        rip.touchPos ? rip.touchPos.y : 0.5
      );
      gl.uniform1f(this.uniforms.uTouchActive, rip.touchActive ? 1.0 : 0.0);

      this.ripplesBuffer.fill(0);
      let activeCount = 0;
      const list = rip.ripples;
      const startIdx = Math.max(0, list.length - 24);
      for (let i = startIdx; i < list.length; i++) {
        const node = list[i];
        const age = (rip.nowMs - node.birthMs) / 1000;
        if (age >= -0.001 && age < 5.2) {
          const slot = activeCount * 4;
          this.ripplesBuffer[slot] = node.x;
          this.ripplesBuffer[slot + 1] = node.y;
          this.ripplesBuffer[slot + 2] = Math.max(0, age);
          this.ripplesBuffer[slot + 3] = node.strength;
          activeCount++;
        }
      }
      if (this.uniforms.uRipples) {
        gl.uniform4fv(this.uniforms.uRipples, this.ripplesBuffer);
      }
      gl.uniform1i(this.uniforms.uRippleCount, activeCount);
    } else {
      gl.uniform1f(this.uniforms.uRippleEnabled, 0.0);
      gl.uniform1i(this.uniforms.uRippleCount, 0);
      gl.uniform1f(this.uniforms.uTouchActive, 0.0);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  public dispose(): void {
    const gl = this.gl;
    try {
      gl.deleteTexture(this.tex);
      gl.deleteBuffer(this.vbo);
      gl.deleteProgram(this.program);
    } catch {
      // ignore
    }
  }
}
