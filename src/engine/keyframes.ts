import {
  AnimatableParamKey,
  AnimationMode,
  AppliedEffect,
  EasingType,
  EffectParams,
  Keyframe,
  MediaTransform,
  TransformAnimatableKey,
} from '../types/editor';

export const ANIMATABLE_PARAM_LABELS: Record<AnimatableParamKey, string> = {
  intensity: 'القوة',
  opacity: 'الشفافية',
  size: 'الحجم',
  speed: 'السرعة',
  posX: 'الموضع X',
  posY: 'الموضع Y',
  rotation: 'الدوران',
  extraA: 'تحكم أ',
  extraB: 'تحكم ب',
  extraC: 'تحكم ج',
  extraD: 'التمويه',
  extraE: 'العشوائية',
};

export const TRANSFORM_PARAM_LABELS: Record<TransformAnimatableKey, string> = {
  x: 'الموضع X',
  y: 'الموضع Y',
  scaleX: 'مقياس العرض',
  scaleY: 'مقياس الارتفاع',
  rotation: 'الدوران',
  opacity: 'الشفافية',
  blur: 'التمويه',
  glow: 'التوهج',
};

export function normalizeAngle360(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function createDefaultMediaTransform(): MediaTransform {
  return {
    visible: true,
    locked: false,
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    lockAspect: true,
    rotation: 0,
    flipX: false,
    flipY: false,
    opacity: 1,
    blur: 0,
    glow: 0,
    glowColor: '#60a5fa',
    keyframes: {},
    expanded: false,
  };
}

export function resolveMediaTransformAtTime(
  transform: MediaTransform,
  timelineTime: number
): MediaTransform {
  const kf = transform.keyframes;
  return {
    ...transform,
    x: evaluateKeyframes(kf.x, timelineTime, transform.x),
    y: evaluateKeyframes(kf.y, timelineTime, transform.y),
    scaleX: Math.max(0.05, evaluateKeyframes(kf.scaleX, timelineTime, transform.scaleX)),
    scaleY: Math.max(0.05, evaluateKeyframes(kf.scaleY, timelineTime, transform.scaleY)),
    rotation: normalizeAngle360(evaluateKeyframes(kf.rotation, timelineTime, transform.rotation)),
    opacity: Math.max(0, Math.min(1, evaluateKeyframes(kf.opacity, timelineTime, transform.opacity))),
    blur: Math.max(0, Math.min(1, evaluateKeyframes(kf.blur, timelineTime, transform.blur))),
    glow: Math.max(0, Math.min(1, evaluateKeyframes(kf.glow, timelineTime, transform.glow))),
  };
}

export function isIdentityMediaTransform(t: MediaTransform): boolean {
  return (
    t.visible &&
    Math.abs(t.x) < 0.001 &&
    Math.abs(t.y) < 0.001 &&
    Math.abs(t.scaleX - 1) < 0.001 &&
    Math.abs(t.scaleY - 1) < 0.001 &&
    Math.abs(normalizeAngle360(t.rotation)) < 0.01 &&
    !t.flipX &&
    !t.flipY &&
    Math.abs(t.opacity - 1) < 0.001 &&
    t.blur < 0.001 &&
    t.glow < 0.001
  );
}

export function applyEasing(t: number, easing: EasingType): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'hold':
      return x < 1 ? 0 : 1;
    case 'ease-in':
      return x * x * x;
    case 'ease-out':
      return 1 - Math.pow(1 - x, 3);
    case 'ease-in-out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const u = x - 1.5 / d1;
        return n1 * u * u + 0.75;
      }
      if (x < 2.5 / d1) {
        const u = x - 2.25 / d1;
        return n1 * u * u + 0.9375;
      }
      const u = x - 2.625 / d1;
      return n1 * u * u + 0.984375;
    }
    case 'elastic': {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    case 'linear':
    default:
      return x;
  }
}

export function evaluateKeyframes(
  keyframes: Keyframe[] | undefined,
  time: number,
  fallback: number
): number {
  if (!keyframes || keyframes.length === 0) return fallback;
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) return sorted[0].value;
  if (time >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (time >= k0.time && time <= k1.time) {
      const span = Math.max(0.0001, k1.time - k0.time);
      const rawT = (time - k0.time) / span;
      const easedT = applyEasing(rawT, k0.easing);
      return k0.value + (k1.value - k0.value) * easedT;
    }
  }
  return fallback;
}

export function computeAnimationMultiplier(
  mode: AnimationMode,
  localTime: number,
  speed: number,
  duration: number
): { intensityMul: number; phase: number; rotationOffset: number; sizeMul: number } {
  const s = Math.max(0, speed);
  const w = localTime * (s * 2.2 + 0.0001);
  const norm = duration > 0 ? Math.max(0, Math.min(1, localTime / duration)) : 0;

  switch (mode) {
    case 'pulse':
      return {
        intensityMul: 0.55 + 0.45 * Math.sin(w * Math.PI),
        phase: w,
        rotationOffset: 0,
        sizeMul: 0.9 + 0.14 * Math.sin(w * Math.PI),
      };
    case 'sweep':
      return {
        intensityMul: 1,
        phase: (localTime * s * 0.45) % 1,
        rotationOffset: 0,
        sizeMul: 1,
      };
    case 'beat': {
      // Punchy 120 BPM-like curve scaled by speed
      const beatPeriod = Math.max(0.25, 0.5 / Math.max(0.25, s || 1));
      const frac = (localTime % beatPeriod) / beatPeriod;
      const punch = Math.pow(1 - frac, 3.2);
      return {
        intensityMul: 0.35 + 0.9 * punch,
        phase: localTime * s,
        rotationOffset: (punch - 0.15) * 4,
        sizeMul: 0.95 + 0.22 * punch,
      };
    }
    case 'spin':
      return {
        intensityMul: 1,
        phase: w,
        rotationOffset: localTime * s * 90,
        sizeMul: 1,
      };
    case 'wave':
      return {
        intensityMul: 0.8 + 0.2 * Math.sin(w * 2.0),
        phase: w,
        rotationOffset: Math.sin(w * 1.3) * 12,
        sizeMul: 1 + 0.08 * Math.cos(w * 1.7),
      };
    case 'flicker': {
      const f =
        Math.sin(localTime * 37.3 * (s + 0.3)) *
        Math.sin(localTime * 19.7 * (s + 0.5));
      const burst = f > 0.35 ? 1.25 : f < -0.5 ? 0.3 : 0.85;
      return {
        intensityMul: burst,
        phase: w * 1.5,
        rotationOffset: 0,
        sizeMul: 1,
      };
    }
    case 'burst': {
      const peak = Math.sin(Math.min(1, norm) * Math.PI);
      return {
        intensityMul: Math.pow(peak, 0.75) * 1.2,
        phase: norm,
        rotationOffset: 0,
        sizeMul: 0.85 + 0.35 * peak,
      };
    }
    case 'static':
    default:
      return {
        intensityMul: 1,
        phase: localTime * Math.max(0.05, s * 0.4),
        rotationOffset: 0,
        sizeMul: 1,
      };
  }
}

export function resolveEffectParamsAtTime(
  effect: AppliedEffect,
  timelineTime: number
): { params: EffectParams; localTime: number; progress: number } {
  const duration = Math.max(0.05, effect.endTime - effect.startTime);
  const localTime = Math.max(0, timelineTime - effect.startTime);
  const progress = Math.max(0, Math.min(1, localTime / duration));

  const p = effect.params;
  const kf = effect.keyframes;

  const base: EffectParams = {
    ...p,
    intensity: evaluateKeyframes(kf.intensity, timelineTime, p.intensity),
    opacity: evaluateKeyframes(kf.opacity, timelineTime, p.opacity),
    size: evaluateKeyframes(kf.size, timelineTime, p.size),
    speed: evaluateKeyframes(kf.speed, timelineTime, p.speed),
    posX: evaluateKeyframes(kf.posX, timelineTime, p.posX),
    posY: evaluateKeyframes(kf.posY, timelineTime, p.posY),
    rotation: evaluateKeyframes(kf.rotation, timelineTime, p.rotation),
    extraA: evaluateKeyframes(kf.extraA, timelineTime, p.extraA),
    extraB: evaluateKeyframes(kf.extraB, timelineTime, p.extraB),
    extraC: evaluateKeyframes(kf.extraC, timelineTime, p.extraC),
    extraD:
      p.extraD !== undefined || kf.extraD
        ? evaluateKeyframes(kf.extraD, timelineTime, p.extraD ?? 0)
        : undefined,
    extraE:
      p.extraE !== undefined || kf.extraE
        ? evaluateKeyframes(kf.extraE, timelineTime, p.extraE ?? 0)
        : undefined,
  };

  return { params: base, localTime, progress };
}

export function findKeyframeAtTime(
  keyframes: Keyframe[] | undefined,
  time: number,
  tolerance = 0.06
): Keyframe | undefined {
  if (!keyframes) return undefined;
  return keyframes.find((k) => Math.abs(k.time - time) <= tolerance);
}

export function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [isNaN(r) ? 1 : r, isNaN(g) ? 1 : g, isNaN(b) ? 1 : b];
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [isNaN(r) ? 1 : r, isNaN(g) ? 1 : g, isNaN(b) ? 1 : b];
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
