import {
  BackRippleSettings,
  ImageSwingSettings,
  SwingAnimatableKey,
  SwingDirection,
  SwingPivotPreset,
  SwingStyle,
} from '../types/editor';
import type { BackTouchRippleNode } from './swingRenderer';
import { evaluateKeyframes } from './keyframes';

export interface SwingDirectionOption {
  id: SwingDirection;
  label: string;
  description: string;
}

export interface SwingStyleOption {
  id: SwingStyle;
  label: string;
  shortDesc: string;
}

export interface SwingPivotOption {
  id: SwingPivotPreset;
  label: string;
  x: number;
  y: number;
}

export const SWING_PARAM_LABELS: Record<SwingAnimatableKey, string> = {
  angle: 'زاوية التأرجح',
  speed: 'السرعة',
  intensity: 'الشدة',
  smoothness: 'النعومة',
  pivotX: 'الارتكاز X',
  pivotY: 'الارتكاز Y',
};

export const SWING_DIRECTIONS: SwingDirectionOption[] = [
  { id: 'pendulum', label: 'بندول', description: 'تأرجح بندولي طبيعي وسلس حول نقطة الارتكاز' },
  { id: 'horizontal', label: 'أفقي', description: 'تأرجح أفقي متزن مع ميل خفيف' },
  { id: 'vertical', label: 'عمودي', description: 'تأرجح عمودي ناعم بانسيابية' },
  { id: 'diagonal', label: 'قطري', description: 'تأرجح مائل سلس ومتوازن' },
  { id: 'circular', label: 'دائري', description: 'حركة مدارية متصلة وهادئة' },
];

export const SWING_STYLES: SwingStyleOption[] = [
  { id: 'classic', label: 'كلاسيكي', shortDesc: 'حركة جيبية نقية فائقة السلاسة' },
  { id: 'pendulum', label: 'بندول طبيعي', shortDesc: 'تسارع وتباطؤ متوازن كالبندول الحقيقي' },
  { id: 'elastic', label: 'مرن', shortDesc: 'ارتداد ناعم متصل بدون توقف' },
  { id: 'float', label: 'طفو هادئ', shortDesc: 'تمايل سينمائي لطيف ومستمر' },
  { id: 'snap', label: 'خاطف', shortDesc: 'تحول متزن ونهايات ناعمة' },
  { id: 'wave', label: 'موجة', shortDesc: 'تدفق موجي منتظم ومستمر' },
  { id: 'bounce', label: 'ارتداد', shortDesc: 'نبض إيقاعي متناسق وسلس' },
  { id: 'shake', label: 'اهتزاز إيقاعي', shortDesc: 'تذبذب حيوي متزن بدون تقطيع' },
];

export const SWING_PIVOT_PRESETS: SwingPivotOption[] = [
  { id: 'top-left', label: 'أعلى يسار', x: 0, y: 0 },
  { id: 'top', label: 'أعلى وسط', x: 0.5, y: 0 },
  { id: 'top-right', label: 'أعلى يمين', x: 1, y: 0 },
  { id: 'left', label: 'وسط يسار', x: 0, y: 0.5 },
  { id: 'center', label: 'المنتصف', x: 0.5, y: 0.5 },
  { id: 'right', label: 'وسط يمين', x: 1, y: 0.5 },
  { id: 'bottom-left', label: 'أسفل يسار', x: 0, y: 1 },
  { id: 'bottom', label: 'أسفل وسط', x: 0.5, y: 1 },
  { id: 'bottom-right', label: 'أسفل يمين', x: 1, y: 1 },
];

export function createDefaultImageSwing(): ImageSwingSettings {
  return {
    enabled: true,
    angle: 6.5,
    speed: 0.85,
    intensity: 1.0,
    direction: 'pendulum',
    smoothness: 0.85,
    pivotX: 0.5,
    pivotY: 0.1,
    style: 'pendulum',
    mirrorEdges: true,
    keyframes: {},
  };
}

export function createDefaultBackRipple(): BackRippleSettings {
  return {
    enabled: false,
    strength: 0.85,
    speed: 1.0,
    size: 0.95,
    ambientFlow: 0,
    recordedNodes: [],
    recordedSamples: [],
  };
}

export function evaluateRecordedRipplesAtTime(
  ripple: BackRippleSettings,
  timelineTime: number
): {
  touchPos: { x: number; y: number } | null;
  touchActive: boolean;
  nodes: BackTouchRippleNode[];
} {
  const t = Math.max(0, timelineTime);
  const rawNodes = ripple.recordedNodes ?? [];
  const activeNodes: BackTouchRippleNode[] = [];
  for (let i = 0; i < rawNodes.length; i++) {
    const n = rawNodes[i];
    const age = t - n.time;
    if (age >= -0.001 && age <= 5.2) {
      activeNodes.push({
        x: n.x,
        y: n.y,
        birthMs: n.time * 1000,
        strength: n.strength,
      });
    }
  }
  const nodes = activeNodes.length > 24 ? activeNodes.slice(-24) : activeNodes;

  const samples = ripple.recordedSamples ?? [];
  let touchActive = false;
  let touchPos: { x: number; y: number } | null = null;

  if (samples.length > 0) {
    let idx = -1;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].time <= t) {
        idx = i;
      } else {
        break;
      }
    }
    if (idx >= 0) {
      const s0 = samples[idx];
      if (s0.active) {
        touchActive = true;
        const s1 = idx + 1 < samples.length ? samples[idx + 1] : null;
        if (s1 && s1.active && s1.time > s0.time) {
          const frac = Math.max(0, Math.min(1, (t - s0.time) / (s1.time - s0.time)));
          touchPos = {
            x: s0.x + (s1.x - s0.x) * frac,
            y: s0.y + (s1.y - s0.y) * frac,
          };
        } else {
          touchPos = { x: s0.x, y: s0.y };
        }
      }
    }
  }

  return { touchPos, touchActive, nodes };
}

/**
 * Fixed-step midpoint integration for speed keyframes so phase is strictly
 * monotonic, smooth, and deterministic (zero ripple or jump across frames!).
 * O(1) exact path when speed is constant.
 */
function computeIntegratedPhase(
  settings: ImageSwingSettings,
  timelineTime: number,
  constantSpeed: number
): number {
  const t = Math.max(0, timelineTime);
  // Speed = 1.0 -> graceful 2.0s full back-and-forth cycle (π rad/s)
  const radPerUnitSpeed = Math.PI;
  const speedKfs = settings.keyframes.speed;

  if (!speedKfs || speedKfs.length < 2) {
    return t * constantSpeed * radPerUnitSpeed;
  }

  const fixedSteps = 128;
  const dt = t / fixedSteps;
  let area = 0;
  for (let i = 0; i < fixedSteps; i++) {
    const sampleT = (i + 0.5) * dt;
    const sp = Math.max(0.05, Math.min(5, evaluateKeyframes(speedKfs, sampleT, settings.speed)));
    area += sp;
  }
  return area * dt * radPerUnitSpeed;
}

/**
 * Pure C∞ harmonic waveform evaluator.
 * Every style passes smoothly through the center at steady peak speed with
 * balanced, graceful deceleration toward each edge — zero center stalls,
 * zero sharp reversals, zero exaggerated whip, zero cycle resets.
 */
function evalStyleWave(
  style: SwingStyle,
  phase: number,
  smoothness: number
): { primary: number; secondary: number; scaleMod: number } {
  const s = Math.max(0, Math.min(1, smoothness));
  const sin1 = Math.sin(phase);
  const cos1 = Math.cos(phase);

  // As smoothness rises toward 1.0, every style converges seamlessly toward pure harmonic sine
  const expressiveness = 1 - s * 0.72;

  switch (style) {
    case 'pendulum': {
      // Pure simple harmonic pendulum: maximum fluid speed right through the middle,
      // balanced symmetric acceleration & deceleration near the edges.
      return {
        primary: sin1,
        secondary: cos1 * 0.36,
        scaleMod: 0,
      };
    }
    case 'elastic': {
      // Subtle symmetric 3rd-harmonic spring curve damped gently by smoothness
      const k = 0.05 * expressiveness;
      const primary = (sin1 - k * Math.sin(3 * phase)) / (1 + k);
      return {
        primary,
        secondary: cos1 * 0.4,
        scaleMod: 0.005 * (1 - cos1) * 0.5 * expressiveness,
      };
    }
    case 'float': {
      // Serene layered drift keeping continuous momentum
      const mix = 0.18 + 0.08 * expressiveness;
      const primary = sin1 * (1 - mix) + Math.sin(phase * 0.5 + 0.4) * mix;
      const secondary = cos1 * 0.45 + Math.cos(phase * 0.5) * 0.2;
      return {
        primary,
        secondary,
        scaleMod: 0.006 * Math.sin(phase * 0.5),
      };
    }
    case 'snap': {
      // Very gentle ease-in/out using bounded tanh so edges linger smoothly without whipping
      const k = 0.6 + 0.85 * expressiveness;
      const primary = Math.tanh(sin1 * k) / Math.tanh(k);
      const secondary = Math.tanh(cos1 * k * 0.8) / Math.tanh(k * 0.8);
      return {
        primary,
        secondary,
        scaleMod: 0.005 * primary * primary,
      };
    }
    case 'wave': {
      // Smooth continuous wave motion with fluid velocity
      const h = 0.06 * expressiveness;
      const primary = (sin1 + h * Math.sin(2 * phase)) / (1 + h * 0.5);
      return {
        primary,
        secondary: cos1 * 0.48,
        scaleMod: 0.007 * cos1,
      };
    }
    case 'bounce': {
      // Symmetric C∞ rhythmic curve (never reverses slope discontinuously)
      const h = 0.075 * expressiveness;
      const primary = (sin1 - h * Math.sin(3 * phase)) / (1 + h);
      return {
        primary,
        secondary: cos1 * 0.45,
        scaleMod: 0.008 * (0.5 - 0.5 * Math.cos(2 * phase)),
      };
    }
    case 'shake': {
      // Rhythmic gentle dual-harmonic pulse without harsh jitter
      const h = 0.16 * expressiveness;
      const primary = (sin1 + h * Math.sin(3 * phase)) / (1 + h * 0.6);
      return {
        primary,
        secondary: cos1 * 0.4 + h * 0.4 * Math.cos(3 * phase),
        scaleMod: 0.004 * primary * primary,
      };
    }
    case 'classic':
    default: {
      return {
        primary: sin1,
        secondary: cos1 * 0.42,
        scaleMod: 0,
      };
    }
  }
}

export interface ComputedSwingState {
  angle: number;
  speed: number;
  intensity: number;
  smoothness: number;
  pivotX: number;
  pivotY: number;
  rotateDeg: number;
  translateXPct: number;
  translateYPct: number;
  scale: number;
  phase: number;
}

export function computeImageSwingAtTime(
  settings: ImageSwingSettings,
  timelineTime: number
): ComputedSwingState {
  const kf = settings.keyframes;
  const angle = Math.max(0, Math.min(60, evaluateKeyframes(kf.angle, timelineTime, settings.angle)));
  const speed = Math.max(0.05, Math.min(5, evaluateKeyframes(kf.speed, timelineTime, settings.speed)));
  const intensity = Math.max(0, Math.min(2, evaluateKeyframes(kf.intensity, timelineTime, settings.intensity)));
  const smoothness = Math.max(0, Math.min(1, evaluateKeyframes(kf.smoothness, timelineTime, settings.smoothness)));
  const pivotX = Math.max(0, Math.min(1, evaluateKeyframes(kf.pivotX, timelineTime, settings.pivotX)));
  const pivotY = Math.max(0, Math.min(1, evaluateKeyframes(kf.pivotY, timelineTime, settings.pivotY)));

  if (!settings.enabled || intensity <= 0.0001 || angle <= 0.0001) {
    return {
      angle,
      speed,
      intensity,
      smoothness,
      pivotX,
      pivotY,
      rotateDeg: 0,
      translateXPct: 0,
      translateYPct: 0,
      scale: 1,
      phase: 0,
    };
  }

  const phase = computeIntegratedPhase(settings, timelineTime, speed);
  const { primary, secondary, scaleMod } = evalStyleWave(settings.style, phase, smoothness);

  // Moderate, elegant effective angle so edges never feel aggressive or exaggerated
  const amp = Math.min(1.5, intensity);
  const effectiveAngle = angle * amp;

  let rotateDeg = 0;
  let translateXPct = 0;
  let translateYPct = 0;

  switch (settings.direction) {
    case 'horizontal': {
      translateXPct = primary * effectiveAngle * 0.22;
      rotateDeg = primary * effectiveAngle * 0.42;
      translateYPct = (primary * primary - 0.5) * effectiveAngle * 0.025;
      break;
    }
    case 'vertical': {
      translateYPct = primary * effectiveAngle * 0.2;
      rotateDeg = secondary * effectiveAngle * 0.22;
      break;
    }
    case 'diagonal': {
      translateXPct = primary * effectiveAngle * 0.16;
      translateYPct = primary * effectiveAngle * 0.14;
      rotateDeg = primary * effectiveAngle * 0.55;
      break;
    }
    case 'circular': {
      const radiusPct = Math.min(6.5, effectiveAngle * 0.18);
      translateXPct = primary * radiusPct;
      translateYPct = -secondary * radiusPct * 1.45;
      rotateDeg = primary * effectiveAngle * 0.45;
      break;
    }
    case 'pendulum':
    default: {
      rotateDeg = primary * effectiveAngle;
      // Continuous subtle sway proportional to anchor distance from center
      const pivotBias = (pivotY - 0.5) * 0.06;
      translateXPct = primary * effectiveAngle * pivotBias;
      break;
    }
  }

  return {
    angle,
    speed,
    intensity,
    smoothness,
    pivotX,
    pivotY,
    rotateDeg,
    translateXPct,
    translateYPct,
    scale: 1 + scaleMod * Math.min(1.25, intensity),
    phase,
  };
}
