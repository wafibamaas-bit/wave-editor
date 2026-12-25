import {
  AppliedEffect,
  BlendMode,
  EffectDefinition,
  MediaTransform,
  ShaderProgramId,
} from '../types/editor';
import {
  computeAnimationMultiplier,
  hexToRgbNorm,
  isIdentityMediaTransform,
  resolveEffectParamsAtTime,
  resolveMediaTransformAtTime,
} from './keyframes';
import {
  BASE_TRANSFORM_SHADER,
  PASSTHROUGH_SHADER,
  POST_BLUR_GLOW_SHADER,
  SHADER_SOURCES,
  VERTEX_SHADER_SRC,
} from './shaders';

const BLEND_MODE_INDEX: Record<BlendMode, number> = {
  normal: 0,
  screen: 1,
  add: 2,
  overlay: 3,
  multiply: 4,
  'soft-light': 5,
  difference: 6,
};

interface CompiledProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

interface FBOTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vsSrc: string,
  fsSrc: string
): CompiledProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const program = gl.createProgram();
  if (!program) throw new Error('Failed to create WebGL program');
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${info}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  const uniformNames = [
    'uTex',
    'uOrigTex',
    'uRes',
    'uMediaAspect',
    'uMediaFit',
    'uTime',
    'uProgress',
    'uIntensity',
    'uOpacity',
    'uColorA',
    'uColorB',
    'uSize',
    'uSpeed',
    'uPos',
    'uScale',
    'uFlip',
    'uBlur',
    'uGlow',
    'uVisible',
    'uRotation',
    'uExtra',
    'uExtra2',
    'uVariant',
    'uBlendMode',
    'uSplitX',
    'uShowSplit',
    'uRippleCount',
    'uTouchPos',
    'uTouchActive',
    'uTouchTime',
  ];
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of uniformNames) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  uniforms.uRipples =
    gl.getUniformLocation(program, 'uRipples[0]') ??
    gl.getUniformLocation(program, 'uRipples');
  return { program, uniforms };
}

function createFBO(
  gl: WebGLRenderingContext,
  width: number,
  height: number
): FBOTarget {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    width,
    height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null
  );

  const framebuffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    texture,
    0
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { framebuffer, texture, width, height };
}

export class WaveWebGLEngine {
  public canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private programs = new Map<string, CompiledProgram>();
  private quadBuffer: WebGLBuffer;
  private sourceTex: WebGLTexture;
  private fboA: FBOTarget | null = null;
  private fboB: FBOTarget | null = null;
  private width = 1280;
  private height = 720;
  private ripplesBuffer = new Float32Array(12 * 4);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl =
      canvas.getContext('webgl2', {
        preserveDrawingBuffer: true,
        premultipliedAlpha: false,
        alpha: true,
        antialias: false,
      }) ||
      canvas.getContext('webgl', {
        preserveDrawingBuffer: true,
        premultipliedAlpha: false,
        alpha: true,
      });

    if (!gl) {
      throw new Error('WebGL GPU acceleration is not supported on this browser.');
    }
    this.gl = gl;

    // Full-screen quad
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.quadBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    // Source media texture (preserve exact original colors & lighting)
    this.sourceTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Pre-compile passthrough, base transform, and post blur/glow programs
    this.programs.set(
      '__passthrough__',
      createProgram(gl, VERTEX_SHADER_SRC, PASSTHROUGH_SHADER)
    );
    this.programs.set(
      '__base_transform__',
      createProgram(gl, VERTEX_SHADER_SRC, BASE_TRANSFORM_SHADER)
    );
    this.programs.set(
      '__post_blur_glow__',
      createProgram(gl, VERTEX_SHADER_SRC, POST_BLUR_GLOW_SHADER)
    );
  }

  private getProgram(shaderId: ShaderProgramId): CompiledProgram {
    const existing = this.programs.get(shaderId);
    if (existing) return existing;
    const compiled = createProgram(
      this.gl,
      VERTEX_SHADER_SRC,
      SHADER_SOURCES[shaderId]
    );
    this.programs.set(shaderId, compiled);
    return compiled;
  }

  private ensureSize(width: number, height: number) {
    const w = Math.max(64, Math.floor(width));
    const h = Math.max(64, Math.floor(height));
    if (
      this.width === w &&
      this.height === h &&
      this.fboA &&
      this.fboB &&
      this.canvas.width === w &&
      this.canvas.height === h
    ) {
      return;
    }
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.fboA) {
      this.gl.deleteFramebuffer(this.fboA.framebuffer);
      this.gl.deleteTexture(this.fboA.texture);
    }
    if (this.fboB) {
      this.gl.deleteFramebuffer(this.fboB.framebuffer);
      this.gl.deleteTexture(this.fboB.texture);
    }
    this.fboA = createFBO(this.gl, w, h);
    this.fboB = createFBO(this.gl, w, h);
  }

  private drawQuad(program: WebGLProgram) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    const loc = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  public uploadSource(source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      // Ignore transient video frame readiness glitches
    }
  }

  public renderFrame(options: {
    source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
    effects: AppliedEffect[];
    definitions: Map<string, EffectDefinition>;
    timelineTime: number;
    width: number;
    height: number;
    showSplit?: boolean;
    splitX?: number;
    mediaTransform?: MediaTransform;
    mediaFit?: 'contain' | 'cover';
    liveRippleOverride?: {
      instanceId: string;
      ripples: NonNullable<AppliedEffect['params']['touchRipples']>;
      touchPos: { x: number; y: number } | null;
      touchActive: boolean;
      posX: number;
      posY: number;
    } | null;
    useWallClockRipples?: boolean;
  }) {
    const {
      source,
      effects,
      definitions,
      timelineTime,
      width,
      height,
      showSplit = false,
      splitX = 0.5,
      mediaTransform,
      mediaFit = 'contain',
      liveRippleOverride = null,
      useWallClockRipples = false,
    } = options;
    const fitFlag = mediaFit === 'cover' ? 1 : 0;
    const nowWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    this.ensureSize(width, height);
    const gl = this.gl;
    this.uploadSource(source);

    // Filter active effects at current timeline time (respecting solo)
    const hasSolo = effects.some((e) => e.solo && e.enabled);
    const activeEffects = effects.filter((e) => {
      if (!e.enabled) return false;
      if (hasSolo && !e.solo) return false;
      return timelineTime >= e.startTime - 0.001 && timelineTime <= e.endTime + 0.001;
    });

    const hasMaskingEffect = activeEffects.some((e) => e.category === 'masking-bg');
    gl.clearColor(0, 0, 0, hasMaskingEffect ? 0 : 1);

    // Compute natural source media aspect ratio so images/videos never stretch
    let srcW = this.width;
    let srcH = this.height;
    if (source instanceof HTMLVideoElement) {
      if (source.videoWidth > 0 && source.videoHeight > 0) {
        srcW = source.videoWidth;
        srcH = source.videoHeight;
      }
    } else if (source instanceof HTMLImageElement) {
      if (source.naturalWidth > 0 && source.naturalHeight > 0) {
        srcW = source.naturalWidth;
        srcH = source.naturalHeight;
      }
    } else {
      if (source.width > 0 && source.height > 0) {
        srcW = source.width;
        srcH = source.height;
      }
    }
    const mediaAspect = srcW / Math.max(1, srcH);
    const canvasAspect = this.width / Math.max(1, this.height);
    const needsAspectFit = Math.abs(mediaAspect - canvasAspect) > 0.01;

    let readTex = this.sourceTex;
    let writeFBO = this.fboA!;
    let spareFBO = this.fboB!;

    // Run GPU base media transform pass whenever transform is modified OR media ratio differs from canvas
    const resolvedTr = mediaTransform
      ? resolveMediaTransformAtTime(mediaTransform, timelineTime)
      : null;
    if (needsAspectFit || (resolvedTr && !isIdentityMediaTransform(resolvedTr))) {
      const trProg = this.programs.get('__base_transform__')!;
      gl.useProgram(trProg.program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, writeFBO.framebuffer);
      gl.viewport(0, 0, this.width, this.height);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTex);
      gl.uniform1i(trProg.uniforms.uTex, 0);

      const [gr, gg, gb] = hexToRgbNorm(resolvedTr?.glowColor || '#60a5fa');
      gl.uniform2f(trProg.uniforms.uRes, this.width, this.height);
      gl.uniform1f(trProg.uniforms.uMediaAspect, mediaAspect);
      gl.uniform1i(trProg.uniforms.uMediaFit, fitFlag);
      gl.uniform2f(trProg.uniforms.uPos, resolvedTr?.x ?? 0, resolvedTr?.y ?? 0);
      gl.uniform2f(
        trProg.uniforms.uScale,
        resolvedTr?.scaleX ?? 1,
        resolvedTr?.scaleY ?? 1
      );
      gl.uniform1f(
        trProg.uniforms.uRotation,
        ((resolvedTr?.rotation ?? 0) * Math.PI) / 180
      );
      gl.uniform2f(
        trProg.uniforms.uFlip,
        resolvedTr?.flipX ? -1 : 1,
        resolvedTr?.flipY ? -1 : 1
      );
      gl.uniform1f(trProg.uniforms.uOpacity, resolvedTr?.opacity ?? 1);
      gl.uniform1f(trProg.uniforms.uBlur, resolvedTr?.blur ?? 0);
      gl.uniform1f(trProg.uniforms.uGlow, resolvedTr?.glow ?? 0);
      gl.uniform3f(trProg.uniforms.uColorA, gr, gg, gb);
      gl.uniform1f(trProg.uniforms.uVisible, resolvedTr?.visible === false ? 0 : 1);

      this.drawQuad(trProg.program);

      readTex = writeFBO.texture;
      const tmpTr = writeFBO;
      writeFBO = spareFBO;
      spareFBO = tmpTr;
    }

    for (const effect of activeEffects) {
      const def = definitions.get(effect.effectId);
      if (!def) continue;

      const { params, localTime, progress } = resolveEffectParamsAtTime(
        effect,
        timelineTime
      );
      const anim = computeAnimationMultiplier(
        params.animation,
        localTime,
        params.speed,
        Math.max(0.05, effect.endTime - effect.startTime)
      );

      const prog = this.getProgram(def.shader);
      gl.useProgram(prog.program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, writeFBO.framebuffer);
      gl.viewport(0, 0, this.width, this.height);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTex);
      gl.uniform1i(prog.uniforms.uTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
      gl.uniform1i(prog.uniforms.uOrigTex, 1);

      const [rA, gA, bA] = hexToRgbNorm(params.colorA);
      const [rB, gB, bB] = hexToRgbNorm(params.colorB);

      const useLiveOverride =
        liveRippleOverride !== null &&
        liveRippleOverride.instanceId === effect.instanceId &&
        def.shader === 'wave_warp';

      const posXVal = useLiveOverride ? liveRippleOverride.posX : params.posX;
      const posYVal = useLiveOverride ? liveRippleOverride.posY : params.posY;

      gl.uniform2f(prog.uniforms.uRes, this.width, this.height);
      gl.uniform1f(prog.uniforms.uTime, timelineTime);
      gl.uniform1f(prog.uniforms.uProgress, progress);
      gl.uniform1f(prog.uniforms.uIntensity, params.intensity * anim.intensityMul);
      gl.uniform1f(prog.uniforms.uOpacity, params.opacity);
      gl.uniform3f(prog.uniforms.uColorA, rA, gA, bA);
      gl.uniform3f(prog.uniforms.uColorB, rB, gB, bB);
      gl.uniform1f(prog.uniforms.uSize, Math.max(0.05, params.size * anim.sizeMul));
      gl.uniform1f(prog.uniforms.uSpeed, params.speed);
      gl.uniform2f(prog.uniforms.uPos, posXVal, posYVal);
      gl.uniform1f(
        prog.uniforms.uRotation,
        ((params.rotation + anim.rotationOffset) * Math.PI) / 180
      );
      gl.uniform3f(prog.uniforms.uExtra, params.extraA, params.extraB, params.extraC);
      gl.uniform2f(prog.uniforms.uExtra2, params.extraD ?? 0, params.extraE ?? 0);
      gl.uniform1f(prog.uniforms.uVariant, params.variant);
      gl.uniform1i(prog.uniforms.uBlendMode, BLEND_MODE_INDEX[effect.blendMode] ?? 0);

      if (def.shader === 'wave_warp') {
        const rippleList = useLiveOverride
          ? liveRippleOverride.ripples
          : params.touchRipples ?? [];
        this.ripplesBuffer.fill(0);
        let activeCount = 0;
        const maxSlots = Math.min(12, rippleList.length);
        const startIdx = Math.max(0, rippleList.length - maxSlots);
        for (let i = startIdx; i < rippleList.length; i++) {
          const rp = rippleList[i];
          const age =
            useWallClockRipples && typeof rp.birthWallMs === 'number'
              ? (nowWallMs - rp.birthWallMs) / 1000
              : timelineTime - rp.birthTime;
          if (age >= -0.001 && age < 5.0) {
            const slot = activeCount * 4;
            this.ripplesBuffer[slot] = rp.x;
            this.ripplesBuffer[slot + 1] = rp.y;
            this.ripplesBuffer[slot + 2] = Math.max(0, age);
            this.ripplesBuffer[slot + 3] = rp.strength;
            activeCount++;
          }
        }
        if (prog.uniforms.uRipples) {
          gl.uniform4fv(prog.uniforms.uRipples, this.ripplesBuffer);
        }
        gl.uniform1i(prog.uniforms.uRippleCount, activeCount);
        const touchActive = useLiveOverride && liveRippleOverride.touchActive;
        const tPos = useLiveOverride ? liveRippleOverride.touchPos : null;
        gl.uniform2f(prog.uniforms.uTouchPos, tPos ? tPos.x : 0.5, tPos ? tPos.y : 0.5);
        gl.uniform1f(prog.uniforms.uTouchActive, touchActive ? 1.0 : 0.0);
        gl.uniform1f(
          prog.uniforms.uTouchTime,
          useWallClockRipples ? (nowWallMs % 60000) / 1000 : timelineTime
        );
      }

      this.drawQuad(prog.program);

      // Ping-pong buffers
      readTex = writeFBO.texture;
      let tmp = writeFBO;
      writeFBO = spareFBO;
      spareFBO = tmp;

      // Optional per-effect post blur & glow pass
      const pBlur = effect.postBlur ?? 0;
      const pGlow = effect.postGlow ?? 0;
      if (pBlur > 0.002 || pGlow > 0.002) {
        const postProg = this.programs.get('__post_blur_glow__')!;
        gl.useProgram(postProg.program);
        gl.bindFramebuffer(gl.FRAMEBUFFER, writeFBO.framebuffer);
        gl.viewport(0, 0, this.width, this.height);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, readTex);
        gl.uniform1i(postProg.uniforms.uTex, 0);
        gl.uniform2f(postProg.uniforms.uRes, this.width, this.height);
        gl.uniform1f(postProg.uniforms.uBlur, pBlur);
        gl.uniform1f(postProg.uniforms.uGlow, pGlow);
        gl.uniform3f(postProg.uniforms.uColorA, rA, gA, bA);

        this.drawQuad(postProg.program);

        readTex = writeFBO.texture;
        tmp = writeFBO;
        writeFBO = spareFBO;
        spareFBO = tmp;
      }
    }

    // Final blit to screen canvas (with optional split Before/After wipe)
    const pass = this.programs.get('__passthrough__')!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pass.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, readTex);
    gl.uniform1i(pass.uniforms.uTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(pass.uniforms.uOrigTex, 1);

    gl.uniform2f(pass.uniforms.uRes, this.width, this.height);
    gl.uniform1f(pass.uniforms.uMediaAspect, mediaAspect);
    gl.uniform1i(pass.uniforms.uMediaFit, fitFlag);
    gl.uniform1i(pass.uniforms.uShowSplit, showSplit ? 1 : 0);
    gl.uniform1f(pass.uniforms.uSplitX, splitX);

    this.drawQuad(pass.program);
  }

  public dispose() {
    const gl = this.gl;
    this.programs.forEach((p) => gl.deleteProgram(p.program));
    this.programs.clear();
    if (this.fboA) {
      gl.deleteFramebuffer(this.fboA.framebuffer);
      gl.deleteTexture(this.fboA.texture);
    }
    if (this.fboB) {
      gl.deleteFramebuffer(this.fboB.framebuffer);
      gl.deleteTexture(this.fboB.texture);
    }
    gl.deleteTexture(this.sourceTex);
    gl.deleteBuffer(this.quadBuffer);
  }
}

// Singleton shared offscreen GPU thumbnail renderer
// Allows 240+ real GPU shader previews with ONLY 1 WebGL context!
let thumbEngine: WaveWebGLEngine | null = null;
const thumbCache = new Map<string, string>();

export function getThumbEngine(): WaveWebGLEngine | null {
  if (thumbEngine) return thumbEngine;
  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = 240;
    offscreen.height = 135;
    thumbEngine = new WaveWebGLEngine(offscreen);
    return thumbEngine;
  } catch {
    return null;
  }
}

export function renderEffectThumbnail(
  effect: EffectDefinition,
  source: HTMLImageElement | HTMLCanvasElement,
  sourceKey: string,
  time = 1.4
): string | null {
  const cacheKey = `${sourceKey}::${effect.id}::${time.toFixed(1)}`;
  const cached = thumbCache.get(cacheKey);
  if (cached) return cached;

  const engine = getThumbEngine();
  if (!engine) return null;

  const defs = new Map<string, EffectDefinition>();
  defs.set(effect.id, effect);

  const mockApplied: AppliedEffect = {
    instanceId: 'thumb',
    effectId: effect.id,
    name: effect.name,
    category: effect.category,
    enabled: true,
    solo: false,
    blendMode: 'normal',
    startTime: 0,
    endTime: 3,
    params: { ...effect.defaults },
    keyframes: {},
  };

  engine.renderFrame({
    source,
    effects: [mockApplied],
    definitions: defs,
    timelineTime: time,
    width: 240,
    height: 135,
  });

  const dataUrl = engine.canvas.toDataURL('image/jpeg', 0.8);
  thumbCache.set(cacheKey, dataUrl);
  return dataUrl;
}

export function clearThumbnailCache() {
  thumbCache.clear();
}
