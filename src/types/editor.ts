export type EffectCategoryId =
  | 'neon-glow'
  | 'cosmic-plasma'
  | 'fire-energy'
  | 'rgb-glitch'
  | '3d-effects'
  | 'blur-motion'
  | 'shake-distortion'
  | 'color-grading'
  | 'transitions'
  | 'masking-bg'
  | 'football-editing';

export type ProjectMode = 'video' | 'photo';

export type BlendMode =
  | 'normal'
  | 'screen'
  | 'add'
  | 'overlay'
  | 'multiply'
  | 'soft-light'
  | 'difference';

export type EasingType =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'bounce'
  | 'elastic'
  | 'hold';

export type AnimationMode =
  | 'static'
  | 'pulse'
  | 'sweep'
  | 'beat'
  | 'spin'
  | 'wave'
  | 'flicker'
  | 'burst';

export type AspectRatioOption = '1:1' | '9:16' | '16:9' | '4:5' | '3:4' | 'custom';

export interface CustomDimensions {
  width: number;
  height: number;
}

export type ShaderProgramId =
  | 'neon_glow'
  | 'edge_neon'
  | 'starburst'
  | 'cosmic_plasma'
  | 'starfield_vortex'
  | 'fire_energy'
  | 'lightning_arc'
  | 'shockwave'
  | 'rgb_glitch'
  | 'crt_vhs'
  | 'pixel_sort'
  | 'transform_3d'
  | 'fisheye_sphere'
  | 'kaleido_prism'
  | 'radial_blur'
  | 'directional_blur'
  | 'gaussian_bokeh'
  | 'tilt_shift'
  | 'shake_impact'
  | 'wave_warp'
  | 'glass_shatter'
  | 'color_grade'
  | 'duotone_lut'
  | 'transition_fx'
  | 'mask_key'
  | 'chroma_key'
  | 'football_spotlight'
  | 'football_floodlight'
  | 'football_impact'
  | 'football_pitch'
  | 'rainfall';

export interface TouchRipplePoint {
  id: string;
  x: number; // 0 to 1 UV X
  y: number; // 0 to 1 UV Y (WebGL bottom-up)
  birthTime: number; // timeline seconds
  birthWallMs?: number; // wall-clock timestamp for zero-delay live response while paused
  strength: number; // 0.3 to 1.5
}

export interface EffectParams {
  intensity: number; // 0 to 1 (or 0 to 2)
  opacity: number; // 0 to 1
  colorA: string; // hex
  colorB: string; // hex
  size: number; // 0.05 to 2.0
  speed: number; // 0 to 3.0
  posX: number; // -1 to 1 (0 is center)
  posY: number; // -1 to 1 (0 is center)
  rotation: number; // -180 to 180 degrees
  animation: AnimationMode;
  extraA: number; // 0 to 1 (threshold / spread / angle / feathers)
  extraB: number; // 0 to 1 (contrast / density / tolerance / vignette)
  extraC: number; // 0 to 1 (grain / chromatic / frequency / hue)
  extraD?: number; // 0 to 1 (blur / softness)
  extraE?: number; // 0 to 1 (randomness / variation)
  variant: number; // integer sub-mode within a shader program
  touchRipples?: TouchRipplePoint[]; // interactive touch-spawned water ripple points
}

export type AnimatableParamKey =
  | 'intensity'
  | 'opacity'
  | 'size'
  | 'speed'
  | 'posX'
  | 'posY'
  | 'rotation'
  | 'extraA'
  | 'extraB'
  | 'extraC'
  | 'extraD'
  | 'extraE';

export type TransformAnimatableKey =
  | 'x'
  | 'y'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'opacity'
  | 'blur'
  | 'glow';

export interface MediaTransform {
  visible: boolean;
  locked: boolean;
  x: number; // -1.5 to 1.5
  y: number; // -1.5 to 1.5
  scaleX: number; // 0.1 to 4.0 (independent width scale)
  scaleY: number; // 0.1 to 4.0 (independent height scale)
  lockAspect: boolean;
  rotation: number; // 0 to 360 degrees
  flipX: boolean;
  flipY: boolean;
  opacity: number; // 0 to 1
  blur: number; // 0 to 1
  glow: number; // 0 to 1
  glowColor: string;
  audioMuted?: boolean;
  audioRemoved?: boolean;
  audioVolume?: number; // 0 to 2 (default 1)
  keyframes: Partial<Record<TransformAnimatableKey, Keyframe[]>>;
  expanded?: boolean;
}

export interface Keyframe {
  id: string;
  time: number; // seconds
  value: number;
  easing: EasingType;
}

export interface ExtraParamMeta {
  key: 'extraA' | 'extraB' | 'extraC' | 'extraD' | 'extraE';
  label: string;
  min: number;
  max: number;
  step: number;
  format?: 'percent' | 'number' | 'degrees';
}

export interface EffectDefinition {
  id: string;
  name: string;
  category: EffectCategoryId;
  description: string;
  shader: ShaderProgramId;
  tags: string[];
  compatible: 'both' | 'video' | 'photo';
  defaults: EffectParams;
  supportsPosition?: boolean;
  supportsRotation?: boolean;
  supportsColors?: boolean;
  supportsAnimation?: boolean;
  extraParams: ExtraParamMeta[];
}

export interface AppliedEffect {
  instanceId: string;
  effectId: string;
  name: string;
  category: EffectCategoryId;
  enabled: boolean;
  solo: boolean;
  locked?: boolean;
  blendMode: BlendMode;
  startTime: number; // seconds
  endTime: number; // seconds
  params: EffectParams;
  postBlur?: number; // 0 to 1 extra GPU blur on this effect pass
  postGlow?: number; // 0 to 1 extra GPU glow on this effect pass
  keyframes: Partial<Record<AnimatableParamKey, Keyframe[]>>;
  expanded?: boolean;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: 'image' | 'video';
  src: string;
  duration: number; // seconds (for photo default 8s)
  width: number;
  height: number;
  isSample?: boolean;
}

export interface AudioTrack {
  id: string;
  name: string;
  sourceMediaId?: string;
  sourceMediaName?: string;
  audioUrl: string; // lossless WAV object URL
  bufferId: string; // key into in-memory decoded AudioBuffer cache
  originalDuration: number; // full extracted audio duration in seconds
  sourceOffset: number; // start offset within original audio (seconds)
  startTime: number; // placement start on timeline (seconds)
  endTime: number; // placement end on timeline (seconds)
  volume: number; // 0 to 2 (default 1.0)
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  waveform: number[]; // normalized 0..1 peak amplitudes for full originalDuration
  sampleRate: number;
  channels: number;
}

export interface EffectCategoryMeta {
  id: EffectCategoryId;
  label: string;
  shortLabel: string;
  accent: string;
  description: string;
}

export interface SelectedKeyframeRef {
  instanceId: string; // '__media__' for base image/video layer, otherwise effect instanceId
  paramKey: AnimatableParamKey | TransformAnimatableKey;
  keyframeId: string;
  target?: 'effect' | 'media';
}

export type WorkspaceSection = 'effects' | 'back' | 'cutout' | 'design' | 'media';

export type SwingDirection =
  | 'pendulum'
  | 'horizontal'
  | 'vertical'
  | 'diagonal'
  | 'circular';

export type SwingStyle =
  | 'classic'
  | 'pendulum'
  | 'elastic'
  | 'float'
  | 'snap'
  | 'wave'
  | 'bounce'
  | 'shake';

export type SwingPivotPreset =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'center'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';

export type SwingAnimatableKey =
  | 'angle'
  | 'speed'
  | 'intensity'
  | 'smoothness'
  | 'pivotX'
  | 'pivotY';

export interface ImageSwingSettings {
  enabled: boolean;
  angle: number; // 0 to 60 degrees
  speed: number; // 0.1 to 5.0
  intensity: number; // 0 to 2.0 (0% to 200%)
  direction: SwingDirection;
  smoothness: number; // 0 to 1.0 (0% to 100%)
  pivotX: number; // 0 to 1
  pivotY: number; // 0 to 1
  style: SwingStyle;
  mirrorEdges: boolean;
  keyframes: Partial<Record<SwingAnimatableKey, Keyframe[]>>;
}

export interface RecordedRippleNode {
  time: number; // timeline timestamp in seconds (0..duration)
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  strength: number; // recorded touch intensity/velocity multiplier
}

export interface RecordedRippleSample {
  time: number; // timeline timestamp in seconds (0..duration)
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  active: boolean;
}

export interface BackRippleSettings {
  enabled: boolean;
  strength: number; // 0 to 1.5
  speed: number; // 0.1 to 3.5
  size: number; // 0.2 to 2.0
  ambientFlow: number; // 0 to 1.0 (0 = manual touch only)
  recordedNodes: RecordedRippleNode[];
  recordedSamples: RecordedRippleSample[];
}

export interface CutoutPoint {
  x: number; // 0..1000 normalized
  y: number; // 0..1000 normalized
}

export interface CutoutSegmentationResult {
  label: string;
  box: number[];
  polygon: CutoutPoint[];
  backgroundColors: string[];
  confidence: number;
}

export type DesignLayerType = 'image' | 'video' | 'text' | 'shape';

export type DesignAnimatableKey =
  | 'x'
  | 'y'
  | 'scale'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'opacity'
  | 'blur'
  | 'glow';

export type DesignShapeKind = 'rect' | 'rounded' | 'circle' | 'triangle' | 'star' | 'line';

export interface DesignLayer {
  id: string;
  name: string;
  type: DesignLayerType;
  visible: boolean;
  locked: boolean;
  startTime: number; // seconds
  endTime: number; // seconds
  blendMode: BlendMode;
  // Base transform (canvas normalized: x/y in -1..1, scale in 0.05..5, rotation in 0..360 deg, opacity in 0..1)
  x: number;
  y: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  lockAspect?: boolean;
  flipX?: boolean;
  flipY?: boolean;
  rotation: number;
  opacity: number;
  blur?: number;
  glow?: number;
  glowColor?: string;
  // Media properties
  src?: string;
  mediaId?: string;
  aspect?: number; // natural w/h
  // Text properties
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: '400' | '600' | '700';
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowBlur?: number;
  textAlign?: 'left' | 'center' | 'right';
  // Shape properties
  shape?: DesignShapeKind;
  fillColor?: string;
  borderRadius?: number;
  // Keyframes
  keyframes: Partial<Record<DesignAnimatableKey, Keyframe[]>>;
}

export interface DesignProject {
  id: string;
  name: string;
  aspectRatio: AspectRatioOption;
  duration: number;
  backgroundColor: string;
  backgroundGradientTo?: string;
  layers: DesignLayer[];
}

