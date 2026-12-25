import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Crosshair,
  Diamond,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hand,
  Maximize2,
  MoveDiagonal,
  Orbit,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Waves,
} from 'lucide-react';
import {
  computeImageSwingAtTime,
  createDefaultBackRipple,
  createDefaultImageSwing,
  evaluateRecordedRipplesAtTime,
  SWING_DIRECTIONS,
  SWING_PARAM_LABELS,
  SWING_PIVOT_PRESETS,
  SWING_STYLES,
} from '../engine/imageSwing';
import { BackTouchRippleNode, SwingMirrorRenderer } from '../engine/swingRenderer';
import { findKeyframeAtTime, formatTimecode } from '../engine/keyframes';
import {
  AspectRatioOption,
  BackRippleSettings,
  CustomDimensions,
  EasingType,
  ImageSwingSettings,
  Keyframe,
  MediaAsset,
  RecordedRippleNode,
  RecordedRippleSample,
  SwingAnimatableKey,
  SwingDirection,
} from '../types/editor';

const ASPECT_RATIO_DIMENSIONS: Record<
  Exclude<AspectRatioOption, 'custom'>,
  { w: number; h: number }
> = {
  '1:1': { w: 1080, h: 1080 },
  '9:16': { w: 720, h: 1280 },
  '16:9': { w: 1280, h: 720 },
  '4:5': { w: 800, h: 1000 },
  '3:4': { w: 900, h: 1200 },
};

const EASING_OPTIONS: { id: EasingType; label: string }[] = [
  { id: 'linear', label: 'خطي' },
  { id: 'ease-in', label: 'دخول ناعم' },
  { id: 'ease-out', label: 'خروج ناعم' },
  { id: 'ease-in-out', label: 'دخول وخروج' },
  { id: 'bounce', label: 'ارتداد' },
  { id: 'elastic', label: 'مرن' },
  { id: 'hold', label: 'ثابت' },
];

const DIRECTION_ICONS: Record<SwingDirection, React.FC<{ className?: string }>> = {
  pendulum: RotateCcw,
  horizontal: ArrowLeftRight,
  vertical: ArrowUpDown,
  diagonal: MoveDiagonal,
  circular: Orbit,
};

function makeKfId(): string {
  return `skf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface BackStudioProps {
  media: MediaAsset;
  aspectRatio: AspectRatioOption;
  onChangeAspectRatio: (ratio: AspectRatioOption) => void;
  customDims: CustomDimensions;
  swing: ImageSwingSettings;
  onChangeSwing: React.Dispatch<React.SetStateAction<ImageSwingSettings>>;
  ripple: BackRippleSettings;
  onChangeRipple: React.Dispatch<React.SetStateAction<BackRippleSettings>>;
  isRippleRecording: boolean;
  rippleRecordSessionId: number;
  onStartRippleRecording: () => void;
  onStopRippleRecording: () => void;
  mediaFit: 'contain' | 'cover';
  onChangeMediaFit: (fit: 'contain' | 'cover') => void;
  timelineTime: number;
  timelineTimeRef?: React.RefObject<number>;
  duration: number;
  isPlaying: boolean;
  loop: boolean;
  playbackSpeed: number;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (time: number) => void;
  onToggleLoop: () => void;
  onChangeSpeed: (speed: number) => void;
  onChangeDuration: (duration: number) => void;
  onVideoEnded: () => void;
}

export const BackStudio: React.FC<BackStudioProps> = ({
  media,
  aspectRatio,
  onChangeAspectRatio,
  customDims,
  swing,
  onChangeSwing,
  ripple,
  onChangeRipple,
  isRippleRecording,
  rippleRecordSessionId,
  onStartRippleRecording,
  onStopRippleRecording,
  mediaFit,
  onChangeMediaFit,
  timelineTime,
  timelineTimeRef,
  duration,
  isPlaying,
  loop,
  playbackSpeed,
  onTogglePlay,
  onStop,
  onSeek,
  onToggleLoop,
  onChangeSpeed,
  onChangeDuration,
  onVideoEnded,
}) => {
  const [selectedEffect, setSelectedEffect] = useState<'image-swing' | 'water-ripple'>(
    'image-swing'
  );
  const [mobileTab, setMobileTab] = useState<'controls' | 'effects' | 'timeline'>('controls');
  const [showPivotOverlay, setShowPivotOverlay] = useState(true);
  const [defaultEasing, setDefaultEasing] = useState<EasingType>('ease-in-out');
  const [selectedKf, setSelectedKf] = useState<{ key: SwingAnimatableKey; id: string } | null>(null);
  const [draggingPivot, setDraggingPivot] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const swingCanvasRef = useRef<HTMLCanvasElement>(null);
  const swingRendererRef = useRef<SwingMirrorRenderer | null>(null);
  const imageElRef = useRef<HTMLImageElement | null>(null);
  const mediaSizeRef = useRef<{ w: number; h: number }>({
    w: media.width || 1280,
    h: media.height || 720,
  });
  const timelineBarRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [draggingScrub, setDraggingScrub] = useState(false);
  const [mediaLoadedSeq, setMediaLoadedSeq] = useState(0);
  const [webglFailed, setWebglFailed] = useState(false);

  // Measure preview container for crisp stage aspect ratio sizing
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const update = () => {
      const style = window.getComputedStyle(el);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      setContainerSize({
        width: Math.max(0, el.clientWidth - padX),
        height: Math.max(0, el.clientHeight - padY),
      });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Sync video element with shared timeline when media is a video
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media.type !== 'video') return;
    vid.playbackRate = playbackSpeed;
    vid.loop = loop && !isRippleRecording;
    if (isPlaying) {
      const targetTime = timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current;
      if (vid.ended || Math.abs(vid.currentTime - targetTime) > 0.15) {
        try {
          vid.currentTime = Math.max(0, Math.min(targetTime, Math.max(0, (vid.duration || targetTime) - 0.02)));
        } catch {
          // ignore
        }
      }
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
    const handleEnded = () => {
      if (!loop || isRippleRecordingRef.current) {
        vid.pause();
        onVideoEnded();
      }
    };
    vid.addEventListener('ended', handleEnded);
    return () => vid.removeEventListener('ended', handleEnded);
  }, [isPlaying, isRippleRecording, loop, media.type, onVideoEnded, playbackSpeed, timelineTimeRef]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media.type !== 'video' || isPlaying) return;
    if (Math.abs(vid.currentTime - timelineTime) > 0.02) {
      try {
        vid.currentTime = Math.min(
          Math.max(0, timelineTime),
          Math.max(0, (vid.duration || 0) - 0.02)
        );
      } catch {
        // ignore
      }
    }
  }, [isPlaying, media.type, timelineTime]);

  const dims =
    aspectRatio === 'custom'
      ? {
          w: Math.max(256, Math.min(2160, Math.round(customDims.width) || 1080)),
          h: Math.max(256, Math.min(2160, Math.round(customDims.height) || 1080)),
        }
      : ASPECT_RATIO_DIMENSIONS[aspectRatio];

  const targetRatio = dims.w / Math.max(1, dims.h);
  let stageW = 0;
  let stageH = 0;
  if (containerSize.width > 0 && containerSize.height > 0) {
    const scaleFactor = selectedEffect === 'water-ripple' && isRippleRecording ? 0.98 : 0.92;
    if ((containerSize.width / containerSize.height) > targetRatio) {
      stageH = Math.floor(containerSize.height * scaleFactor);
      stageW = Math.floor(stageH * targetRatio);
    } else {
      stageW = Math.floor(containerSize.width * scaleFactor);
      stageH = Math.floor(stageW / targetRatio);
    }
  }

  // Deterministic live swing computation synced with timelineTime
  const computed = useMemo(
    () => computeImageSwingAtTime(swing, timelineTime),
    [swing, timelineTime]
  );

  // Direct GPU / WebGL refs so playback, mirror edges & direction/style transitions run at native 60/120Hz with zero React lag
  const swingLayerRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const swingSettingsRef = useRef(swing);
  swingSettingsRef.current = swing;
  const rippleSettingsRef = useRef(ripple);
  rippleSettingsRef.current = ripple;
  const selectedEffectRef = useRef(selectedEffect);
  selectedEffectRef.current = selectedEffect;
  const isRippleRecordingRef = useRef(isRippleRecording);
  isRippleRecordingRef.current = isRippleRecording;
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const clockOriginRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0
  );
  const activeRipplePointerRef = useRef<number | null>(null);
  const lastPointerSampleRef = useRef<{ x: number; y: number; tsMs: number } | null>(null);
  const recNodesRef = useRef<RecordedRippleNode[]>([]);
  const recSamplesRef = useRef<RecordedRippleSample[]>([]);
  const touchRipplesRef = useRef<{
    touchPos: { x: number; y: number } | null;
    touchActive: boolean;
    lastSpawnUv: { x: number; y: number } | null;
    lastSpawnMs: number;
    nodes: BackTouchRippleNode[];
  }>({
    touchPos: null,
    touchActive: false,
    lastSpawnUv: null,
    lastSpawnMs: 0,
    nodes: [],
  });
  const fallbackTimeRef = useRef(timelineTime);
  fallbackTimeRef.current = timelineTime;
  const draggingScrubRef = useRef(draggingScrub);
  draggingScrubRef.current = draggingScrub;
  const mediaFitRef = useRef(mediaFit);
  mediaFitRef.current = mediaFit;
  const mediaTypeRef = useRef(media.type);
  mediaTypeRef.current = media.type;
  const stageSizeRef = useRef({ w: stageW, h: stageH });
  stageSizeRef.current = { w: stageW, h: stageH };
  const webglFailedRef = useRef(webglFailed);
  webglFailedRef.current = webglFailed;

  // Initialize WebGL edge-mirroring renderer for Image Swing
  useEffect(() => {
    const canvas = swingCanvasRef.current;
    if (!canvas) return;
    try {
      const renderer = new SwingMirrorRenderer(canvas);
      swingRendererRef.current = renderer;
      setWebglFailed(false);
      return () => {
        renderer.dispose();
        swingRendererRef.current = null;
      };
    } catch {
      setWebglFailed(true);
      return undefined;
    }
  }, []);

  // Load image / video dimensions and upload texture whenever source changes
  useEffect(() => {
    mediaSizeRef.current = {
      w: media.width || 1280,
      h: media.height || 720,
    };

    if (media.type === 'image') {
      imageElRef.current = null;
      let cancelled = false;
      const img = new Image();
      if (
        typeof window !== 'undefined' &&
        media.src.startsWith('http') &&
        !media.src.startsWith(window.location.origin)
      ) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (cancelled) return;
        imageElRef.current = img;
        mediaSizeRef.current = {
          w: img.naturalWidth || media.width || 1280,
          h: img.naturalHeight || media.height || 720,
        };
        if (swingRendererRef.current) {
          try {
            swingRendererRef.current.uploadSource(img);
          } catch {
            setWebglFailed(true);
          }
        }
        setMediaLoadedSeq((s) => s + 1);
      };
      img.src = media.src;
      return () => {
        cancelled = true;
      };
    }

    // Video media: sync natural dimensions and texture frames on load & seek
    const vid = videoRef.current;
    if (!vid) return;
    const syncVideoFrame = () => {
      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
        mediaSizeRef.current = { w: vid.videoWidth, h: vid.videoHeight };
      }
      if (swingRendererRef.current && vid.readyState >= 2) {
        try {
          swingRendererRef.current.uploadSource(vid);
        } catch {
          setWebglFailed(true);
        }
      }
      setMediaLoadedSeq((s) => s + 1);
    };
    vid.addEventListener('loadeddata', syncVideoFrame);
    vid.addEventListener('seeked', syncVideoFrame);
    vid.addEventListener('resize', syncVideoFrame);
    if (vid.readyState >= 2) {
      syncVideoFrame();
    }
    return () => {
      vid.removeEventListener('loadeddata', syncVideoFrame);
      vid.removeEventListener('seeked', syncVideoFrame);
      vid.removeEventListener('resize', syncVideoFrame);
    };
  }, [media.height, media.src, media.type, media.width]);

  const smoothedStateRef = useRef({
    rotateDeg: computed.rotateDeg,
    translateXPct: computed.translateXPct,
    translateYPct: computed.translateYPct,
    scale: computed.scale,
    pivotX: computed.pivotX,
    pivotY: computed.pivotY,
  });

  const applySwingToDom = useCallback(
    (
      st: {
        rotateDeg: number;
        translateXPct: number;
        translateYPct: number;
        scale: number;
        pivotX: number;
        pivotY: number;
      },
      uploadVideoFrame = false
    ) => {
      const renderer = swingRendererRef.current;
      const stage = stageSizeRef.current;
      const srcSize = mediaSizeRef.current;
      const source =
        mediaTypeRef.current === 'video' ? videoRef.current : imageElRef.current;

      if (renderer && !webglFailedRef.current && stage.w > 0 && stage.h > 0 && source) {
        const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        const dpr = Math.min(2, Math.max(1, rawDpr));
        let renderW = Math.round(stage.w * dpr);
        let renderH = Math.round(stage.h * dpr);
        const maxSide = Math.max(renderW, renderH);
        if (maxSide > 2160) {
          const k = 2160 / maxSide;
          renderW = Math.round(renderW * k);
          renderH = Math.round(renderH * k);
        }

        try {
          const now = performance.now();
          const t = timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current;
          const ripCfg = rippleSettingsRef.current;
          const isRec = isRippleRecordingRef.current;
          const hasRecording = (ripCfg.recordedNodes?.length ?? 0) > 0;
          const touchState = touchRipplesRef.current;

          let ripplePayload:
            | {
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
              }
            | undefined;

          if (ripCfg.enabled) {
            if (isRec) {
              const nowMs = t * 1000;
              if (touchState.nodes.length > 0) {
                touchState.nodes = touchState.nodes.filter(
                  (n) => nowMs - n.birthMs <= 5400 && n.birthMs <= nowMs + 50
                );
              }
              ripplePayload = {
                enabled: true,
                strength: ripCfg.strength,
                speed: ripCfg.speed,
                size: ripCfg.size,
                ambientFlow: 0,
                timeSec: t,
                nowMs,
                touchPos: touchState.touchPos,
                touchActive: touchState.touchActive,
                ripples: touchState.nodes,
              };
            } else if (hasRecording) {
              const evaluated = evaluateRecordedRipplesAtTime(ripCfg, t);
              ripplePayload = {
                enabled: true,
                strength: ripCfg.strength,
                speed: ripCfg.speed,
                size: ripCfg.size,
                ambientFlow: 0,
                timeSec: t,
                nowMs: t * 1000,
                touchPos: evaluated.touchPos,
                touchActive: evaluated.touchActive,
                ripples: evaluated.nodes,
              };
            } else {
              if (touchState.nodes.length > 0) {
                touchState.nodes = touchState.nodes.filter((n) => now - n.birthMs <= 5400);
              }
              ripplePayload = {
                enabled: true,
                strength: ripCfg.strength,
                speed: ripCfg.speed,
                size: ripCfg.size,
                ambientFlow: 0,
                timeSec: (now - clockOriginRef.current) / 1000,
                nowMs: now,
                touchPos: touchState.touchPos,
                touchActive: touchState.touchActive,
                ripples: touchState.nodes,
              };
            }
          }

          renderer.render({
            source,
            srcWidth: srcSize.w,
            srcHeight: srcSize.h,
            stageWidth: renderW,
            stageHeight: renderH,
            fitMode: mediaFitRef.current,
            mirrorEdges:
              (swingSettingsRef.current.enabled && swingSettingsRef.current.mirrorEdges) ||
              ripCfg.enabled,
            pivotX: st.pivotX,
            pivotY: st.pivotY,
            translateXPct: st.translateXPct,
            translateYPct: st.translateYPct,
            rotateDeg: st.rotateDeg,
            scale: st.scale,
            uploadTexture: uploadVideoFrame,
            ripple: ripplePayload,
          });
        } catch {
          setWebglFailed(true);
        }
      }

      if (webglFailedRef.current) {
        const layer = swingLayerRef.current;
        if (layer) {
          layer.style.transformOrigin = `${(st.pivotX * 100).toFixed(3)}% ${(st.pivotY * 100).toFixed(3)}%`;
          layer.style.transform = `translate3d(${st.translateXPct.toFixed(4)}%, ${st.translateYPct.toFixed(4)}%, 0) rotate(${st.rotateDeg.toFixed(4)}deg) scale(${st.scale.toFixed(5)})`;
        }
      }

      const badge = readoutRef.current;
      if (badge) {
        badge.textContent = `${st.rotateDeg >= 0 ? '+' : ''}${st.rotateDeg.toFixed(1)}°`;
      }
    },
    [timelineTimeRef]
  );

  // Frame-accurate instant update when paused / scrubbing / settings or stage resize
  useEffect(() => {
    if (isPlaying && !draggingScrub) return;
    smoothedStateRef.current = {
      rotateDeg: computed.rotateDeg,
      translateXPct: computed.translateXPct,
      translateYPct: computed.translateYPct,
      scale: computed.scale,
      pivotX: computed.pivotX,
      pivotY: computed.pivotY,
    };
    applySwingToDom(smoothedStateRef.current, media.type === 'video');
  }, [
    applySwingToDom,
    computed,
    draggingScrub,
    isPlaying,
    media.type,
    mediaFit,
    mediaLoadedSeq,
    ripple,
    stageH,
    stageW,
    swing.mirrorEdges,
    webglFailed,
  ]);

  // Unified native 60/120fps rAF compositor loop during playback OR live water ripple animation
  useEffect(() => {
    if (!isPlaying && !ripple.enabled) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current;
      const target = computeImageSwingAtTime(swingSettingsRef.current, t);
      const cur = smoothedStateRef.current;

      if (!isPlaying || draggingScrubRef.current) {
        cur.rotateDeg = target.rotateDeg;
        cur.translateXPct = target.translateXPct;
        cur.translateYPct = target.translateYPct;
        cur.scale = target.scale;
        cur.pivotX = target.pivotX;
        cur.pivotY = target.pivotY;
      } else {
        // High-response exponential smoothing (tau ~ 45ms): silky on direction/style switches, virtually zero lag on normal swing
        const alpha = 1 - Math.exp(-dt * 20);
        cur.rotateDeg += (target.rotateDeg - cur.rotateDeg) * alpha;
        cur.translateXPct += (target.translateXPct - cur.translateXPct) * alpha;
        cur.translateYPct += (target.translateYPct - cur.translateYPct) * alpha;
        cur.scale += (target.scale - cur.scale) * alpha;
        cur.pivotX += (target.pivotX - cur.pivotX) * alpha;
        cur.pivotY += (target.pivotY - cur.pivotY) * alpha;
      }

      applySwingToDom(cur, isPlaying && mediaTypeRef.current === 'video');
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [applySwingToDom, isPlaying, ripple.enabled, timelineTimeRef]);

  // Brief smooth transition when switching direction/style while paused
  const lastModeRef = useRef({ direction: swing.direction, style: swing.style });
  useEffect(() => {
    const modeChanged =
      lastModeRef.current.direction !== swing.direction ||
      lastModeRef.current.style !== swing.style;
    if (!modeChanged) return;
    lastModeRef.current = { direction: swing.direction, style: swing.style };
    if (isPlaying || draggingScrub) return;

    const from = { ...smoothedStateRef.current };
    const startMs = performance.now();
    let rafId = 0;
    const animate = () => {
      const elapsed = performance.now() - startMs;
      const rawT = Math.max(0, Math.min(1, elapsed / 240));
      const e = 1 - Math.pow(1 - rawT, 3);
      const t = timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current;
      const target = computeImageSwingAtTime(swingSettingsRef.current, t);
      const cur = {
        rotateDeg: from.rotateDeg + (target.rotateDeg - from.rotateDeg) * e,
        translateXPct: from.translateXPct + (target.translateXPct - from.translateXPct) * e,
        translateYPct: from.translateYPct + (target.translateYPct - from.translateYPct) * e,
        scale: from.scale + (target.scale - from.scale) * e,
        pivotX: from.pivotX + (target.pivotX - from.pivotX) * e,
        pivotY: from.pivotY + (target.pivotY - from.pivotY) * e,
      };
      smoothedStateRef.current = cur;
      applySwingToDom(cur);
      if (rawT < 1) rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [applySwingToDom, draggingScrub, isPlaying, swing.direction, swing.style, timelineTimeRef]);

  // Drive mini thumbnail animation directly via DOM ref (zero React re-renders!)
  const thumbInnerRef = useRef<HTMLDivElement>(null);
  const thumbConfigRef = useRef({ enabled: swing.enabled, angle: swing.angle, speed: swing.speed });
  thumbConfigRef.current = { enabled: swing.enabled, angle: swing.angle, speed: swing.speed };

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const el = thumbInnerRef.current;
      if (el) {
        const cfg = thumbConfigRef.current;
        if (!cfg.enabled || cfg.angle <= 0.05) {
          el.style.transform = 'none';
        } else {
          const t = (now - start) / 1000;
          const phase = t * Math.max(0.4, Math.min(1.6, cfg.speed)) * Math.PI;
          const deg = Math.sin(phase) * Math.min(10, Math.max(3.5, cfg.angle));
          el.style.transform = `translate3d(0,0,0) rotate(${deg.toFixed(3)}deg)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Update a parameter & auto-update keyframe if playhead sits on one
  const updateSwingParam = useCallback(
    (key: SwingAnimatableKey, value: number) => {
      onChangeSwing((prev) => {
        const list = prev.keyframes[key];
        const existing = findKeyframeAtTime(list, timelineTime);
        if (existing && list) {
          return {
            ...prev,
            [key]: value,
            keyframes: {
              ...prev.keyframes,
              [key]: list.map((k) => (k.id === existing.id ? { ...k, value } : k)),
            },
          };
        }
        return { ...prev, [key]: value };
      });
    },
    [onChangeSwing, timelineTime]
  );

  const toggleKeyframeAtPlayhead = useCallback(
    (key: SwingAnimatableKey) => {
      onChangeSwing((prev) => {
        const list = prev.keyframes[key] ?? [];
        const existing = findKeyframeAtTime(list, timelineTime);
        if (existing) {
          const next = list.filter((k) => k.id !== existing.id);
          return {
            ...prev,
            keyframes: { ...prev.keyframes, [key]: next },
          };
        }
        const resolvedVal = computed[key];
        const newKf: Keyframe = {
          id: makeKfId(),
          time: Number(timelineTime.toFixed(2)),
          value: Number(resolvedVal.toFixed(3)),
          easing: defaultEasing,
        };
        setSelectedKf({ key, id: newKf.id });
        return {
          ...prev,
          keyframes: {
            ...prev.keyframes,
            [key]: [...list, newKf].sort((a, b) => a.time - b.time),
          },
        };
      });
    },
    [computed, defaultEasing, onChangeSwing, timelineTime]
  );

  const addAllKeyframesAtPlayhead = useCallback(() => {
    const keys: SwingAnimatableKey[] = ['angle', 'speed', 'intensity', 'smoothness', 'pivotX', 'pivotY'];
    onChangeSwing((prev) => {
      const nextKfs = { ...prev.keyframes };
      for (const key of keys) {
        const list = nextKfs[key] ?? [];
        const existing = findKeyframeAtTime(list, timelineTime);
        const val = Number(computed[key].toFixed(3));
        if (existing) {
          nextKfs[key] = list.map((k) => (k.id === existing.id ? { ...k, value: val } : k));
        } else {
          nextKfs[key] = [
            ...list,
            {
              id: makeKfId(),
              time: Number(timelineTime.toFixed(2)),
              value: val,
              easing: defaultEasing,
            },
          ].sort((a, b) => a.time - b.time);
        }
      }
      return { ...prev, keyframes: nextKfs };
    });
  }, [computed, defaultEasing, onChangeSwing, timelineTime]);

  const deleteKeyframe = useCallback(
    (key: SwingAnimatableKey, id: string) => {
      onChangeSwing((prev) => {
        const list = prev.keyframes[key] ?? [];
        return {
          ...prev,
          keyframes: {
            ...prev.keyframes,
            [key]: list.filter((k) => k.id !== id),
          },
        };
      });
      setSelectedKf((curr) => (curr && curr.id === id ? null : curr));
    },
    [onChangeSwing]
  );

  const changeKeyframeEasing = useCallback(
    (key: SwingAnimatableKey, id: string, easing: EasingType) => {
      onChangeSwing((prev) => {
        const list = prev.keyframes[key] ?? [];
        return {
          ...prev,
          keyframes: {
            ...prev.keyframes,
            [key]: list.map((k) => (k.id === id ? { ...k, easing } : k)),
          },
        };
      });
    },
    [onChangeSwing]
  );

  // Interactive Pivot Point dragging directly on the preview stage
  const updatePivotFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, Number(((clientX - rect.left) / Math.max(1, rect.width)).toFixed(3))));
      const ny = Math.max(0, Math.min(1, Number(((clientY - rect.top) / Math.max(1, rect.height)).toFixed(3))));
      updateSwingParam('pivotX', nx);
      updateSwingParam('pivotY', ny);
    },
    [updateSwingParam]
  );

  const handlePivotPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingPivot(true);
    updatePivotFromPointer(e.clientX, e.clientY);
  };

  const handlePivotPointerMove = (e: React.PointerEvent) => {
    if (!draggingPivot) return;
    e.stopPropagation();
    updatePivotFromPointer(e.clientX, e.clientY);
  };

  const handlePivotPointerUp = (e: React.PointerEvent) => {
    if (!draggingPivot) return;
    e.stopPropagation();
    setDraggingPivot(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Lifecycle synchronization for manual touch ripple recording
  const prevRecordingRef = useRef(isRippleRecording);
  const lastResetSessionRef = useRef<number>(-1);
  useEffect(() => {
    const wasRec = prevRecordingRef.current;
    prevRecordingRef.current = isRippleRecording;

    if (isRippleRecording && (!wasRec || lastResetSessionRef.current !== rippleRecordSessionId)) {
      lastResetSessionRef.current = rippleRecordSessionId;
      recNodesRef.current = [];
      recSamplesRef.current = [];
      lastPointerSampleRef.current = null;
      activeRipplePointerRef.current = null;
      touchRipplesRef.current = {
        touchPos: null,
        touchActive: false,
        lastSpawnUv: null,
        lastSpawnMs: 0,
        nodes: [],
      };
      const vid = videoRef.current;
      if (vid && media.type === 'video') {
        try {
          vid.currentTime = 0;
        } catch {
          // ignore
        }
      }
      applySwingToDom(smoothedStateRef.current, false);
      return;
    }

    if (wasRec && !isRippleRecording) {
      const t = Math.max(
        0,
        Math.min(
          durationRef.current,
          timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current
        )
      );
      if (touchRipplesRef.current.touchActive && touchRipplesRef.current.touchPos) {
        recSamplesRef.current.push({
          time: t,
          x: touchRipplesRef.current.touchPos.x,
          y: touchRipplesRef.current.touchPos.y,
          active: false,
        });
      }
      touchRipplesRef.current.touchActive = false;
      touchRipplesRef.current.touchPos = null;
      touchRipplesRef.current.nodes = [];
      activeRipplePointerRef.current = null;
      lastPointerSampleRef.current = null;

      const finalNodes = [...recNodesRef.current];
      const finalSamples = [...recSamplesRef.current];
      onChangeRipple((prev) => ({
        ...prev,
        enabled: true,
        ambientFlow: 0,
        recordedNodes: finalNodes,
        recordedSamples: finalSamples,
      }));
      onSeek(0);
    }
  }, [applySwingToDom, isRippleRecording, media.type, onChangeRipple, onSeek, rippleRecordSessionId, timelineTimeRef]);

  // If user pauses/stops transport manually during recording, finish recording cleanly
  useEffect(() => {
    if (!isPlaying && isRippleRecording) {
      onStopRippleRecording();
    }
  }, [isPlaying, isRippleRecording, onStopRippleRecording]);

  // Zero-latency direct touch & drag water ripple interaction + timeline recording on the stage
  const getNormalizedStagePoint = useCallback((clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  }, []);

  const handleStageRipplePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (selectedEffectRef.current !== 'water-ripple' || !rippleSettingsRef.current.enabled) {
        return;
      }
      const pt = getNormalizedStagePoint(e.clientX, e.clientY);
      if (!pt) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      activeRipplePointerRef.current = e.pointerId;
      const now = performance.now();
      const state = touchRipplesRef.current;
      const isRec = isRippleRecordingRef.current;
      const t = Math.max(
        0,
        Math.min(
          durationRef.current,
          timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current
        )
      );
      const tapStrength = 1.15;

      if (isRec) {
        recNodesRef.current.push({
          time: Number(t.toFixed(4)),
          x: Number(pt.x.toFixed(4)),
          y: Number(pt.y.toFixed(4)),
          strength: tapStrength,
        });
        recSamplesRef.current.push({
          time: Number(t.toFixed(4)),
          x: Number(pt.x.toFixed(4)),
          y: Number(pt.y.toFixed(4)),
          active: true,
        });
        const nowMs = t * 1000;
        state.nodes = [
          ...state.nodes.filter((n) => nowMs - n.birthMs <= 5400),
          { x: pt.x, y: pt.y, birthMs: nowMs, strength: tapStrength },
        ].slice(-24);
      } else {
        state.nodes = [
          ...state.nodes.filter((n) => now - n.birthMs <= 5400),
          { x: pt.x, y: pt.y, birthMs: now, strength: tapStrength },
        ].slice(-24);
      }

      state.touchPos = pt;
      state.touchActive = true;
      state.lastSpawnUv = pt;
      state.lastSpawnMs = now;
      lastPointerSampleRef.current = { x: pt.x, y: pt.y, tsMs: now };
      applySwingToDom(smoothedStateRef.current, false);
    },
    [applySwingToDom, getNormalizedStagePoint, timelineTimeRef]
  );

  const handleStageRipplePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = touchRipplesRef.current;
      if (!state.touchActive) return;
      if (activeRipplePointerRef.current !== null && e.pointerId !== activeRipplePointerRef.current) {
        return;
      }
      if (selectedEffectRef.current !== 'water-ripple' || !rippleSettingsRef.current.enabled) {
        return;
      }
      const pt = getNormalizedStagePoint(e.clientX, e.clientY);
      if (!pt) return;

      const now = performance.now();
      state.touchPos = pt;

      const st = stageSizeRef.current;
      const aspect = st.w > 0 && st.h > 0 ? st.w / st.h : 1;
      const prevSample = lastPointerSampleRef.current;
      const dtSec = prevSample ? Math.max(0.008, (now - prevSample.tsMs) / 1000) : 0.016;
      const stepDist = prevSample
        ? Math.hypot((pt.x - prevSample.x) * aspect, pt.y - prevSample.y)
        : 0;
      const velocity = stepDist / dtSec;
      const dynamicStrength = Number(
        Math.max(0.78, Math.min(1.38, 0.8 + velocity * 0.35)).toFixed(3)
      );
      lastPointerSampleRef.current = { x: pt.x, y: pt.y, tsMs: now };

      const last = state.lastSpawnUv;
      const dist = last ? Math.hypot((pt.x - last.x) * aspect, pt.y - last.y) : 1;
      const isRec = isRippleRecordingRef.current;
      const t = Math.max(
        0,
        Math.min(
          durationRef.current,
          timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current
        )
      );

      if (isRec) {
        const samples = recSamplesRef.current;
        const lastSample = samples.length > 0 ? samples[samples.length - 1] : null;
        if (
          !lastSample ||
          !lastSample.active ||
          t - lastSample.time >= 0.014 ||
          Math.hypot(pt.x - lastSample.x, pt.y - lastSample.y) >= 0.005
        ) {
          samples.push({
            time: Number(t.toFixed(4)),
            x: Number(pt.x.toFixed(4)),
            y: Number(pt.y.toFixed(4)),
            active: true,
          });
        }
      }

      if (dist >= 0.042 || (now - state.lastSpawnMs >= 55 && dist >= 0.014)) {
        if (isRec) {
          recNodesRef.current.push({
            time: Number(t.toFixed(4)),
            x: Number(pt.x.toFixed(4)),
            y: Number(pt.y.toFixed(4)),
            strength: dynamicStrength,
          });
          const nowMs = t * 1000;
          state.nodes = [
            ...state.nodes.filter((n) => nowMs - n.birthMs <= 5400),
            { x: pt.x, y: pt.y, birthMs: nowMs, strength: dynamicStrength },
          ].slice(-24);
        } else {
          state.nodes = [
            ...state.nodes.filter((n) => now - n.birthMs <= 5400),
            { x: pt.x, y: pt.y, birthMs: now, strength: dynamicStrength },
          ].slice(-24);
        }
        state.lastSpawnUv = pt;
        state.lastSpawnMs = now;
      }
      applySwingToDom(smoothedStateRef.current, false);
    },
    [applySwingToDom, getNormalizedStagePoint, timelineTimeRef]
  );

  const handleStageRipplePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeRipplePointerRef.current === e.pointerId) {
        activeRipplePointerRef.current = null;
      }
      if (isRippleRecordingRef.current && touchRipplesRef.current.touchActive) {
        const pt = getNormalizedStagePoint(e.clientX, e.clientY) ?? touchRipplesRef.current.touchPos;
        const t = Math.max(
          0,
          Math.min(
            durationRef.current,
            timelineTimeRef ? timelineTimeRef.current : fallbackTimeRef.current
          )
        );
        if (pt) {
          recSamplesRef.current.push({
            time: Number(t.toFixed(4)),
            x: Number(pt.x.toFixed(4)),
            y: Number(pt.y.toFixed(4)),
            active: false,
          });
        }
      }
      touchRipplesRef.current.touchActive = false;
      lastPointerSampleRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    },
    [getNormalizedStagePoint, timelineTimeRef]
  );

  const clearTouchRipples = useCallback(() => {
    recNodesRef.current = [];
    recSamplesRef.current = [];
    touchRipplesRef.current.nodes = [];
    touchRipplesRef.current.touchActive = false;
    touchRipplesRef.current.touchPos = null;
    touchRipplesRef.current.lastSpawnUv = null;
    lastPointerSampleRef.current = null;
    onChangeRipple((prev) => ({
      ...prev,
      recordedNodes: [],
      recordedSamples: [],
    }));
    applySwingToDom(smoothedStateRef.current, false);
  }, [applySwingToDom, onChangeRipple]);

  // Timeline scrubbing helper (LTR time axis for natural playhead drag)
  const seekFromTimelinePointer = useCallback(
    (clientX: number) => {
      const el = timelineBarRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onSeek(Number((frac * duration).toFixed(2)));
    },
    [duration, onSeek]
  );

  const allKeyframesList = useMemo(() => {
    const keys: SwingAnimatableKey[] = ['angle', 'speed', 'intensity', 'smoothness', 'pivotX', 'pivotY'];
    const items: { key: SwingAnimatableKey; kf: Keyframe }[] = [];
    for (const key of keys) {
      for (const kf of swing.keyframes[key] ?? []) {
        items.push({ key, kf });
      }
    }
    return items.sort((a, b) => a.kf.time - b.kf.time);
  }, [swing.keyframes]);

  const totalKeyframeCount = allKeyframesList.length;

  const renderSliderControl = (
    key: SwingAnimatableKey,
    label: string,
    min: number,
    max: number,
    step: number,
    displayValue: string
  ) => {
    const val = computed[key];
    const kfs = swing.keyframes[key] ?? [];
    const activeKf = findKeyframeAtTime(kfs, timelineTime);
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => toggleKeyframeAtPlayhead(key)}
              title={activeKf ? 'حذف الإطار المفتاحي عند المؤشر' : 'إضافة إطار مفتاحي عند المؤشر'}
              className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                activeKf
                  ? 'bg-[#3b2f0b] border-[#f59e0b] text-[#fbbf24]'
                  : kfs.length > 0
                  ? 'bg-[#1a1f2b] border-[#4b5563] text-[#fcd34d]'
                  : 'bg-[#141720] border-[#262b38] text-[#7d869c] hover:text-[#f2f4f8]'
              }`}
            >
              <Diamond className={`w-3.5 h-3.5 ${activeKf ? 'fill-current' : ''}`} />
            </button>
            <span className="text-xs font-medium text-[#e2e8f0] truncate">{label}</span>
            {kfs.length > 0 && (
              <span className="text-[10px] font-mono-tabular text-[#fbbf24]/80" dir="ltr">
                ({kfs.length})
              </span>
            )}
          </div>
          <span className="text-xs font-mono-tabular text-[#93c5fd] shrink-0" dir="ltr">
            {displayValue}
          </span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={val}
          onChange={(e) => updateSwingParam(key, parseFloat(e.target.value))}
          className="w-full h-2 accent-[#3b82f6] bg-[#1e2432] rounded-lg cursor-pointer touch-pan-x"
        />
      </div>
    );
  };

  const swingTransformStyle: React.CSSProperties = {
    backfaceVisibility: 'hidden',
  };

  const playheadPct = duration > 0 ? Math.max(0, Math.min(100, (timelineTime / duration) * 100)) : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#06070a]" dir="rtl">
      <main className="flex-1 flex flex-col lg:flex-row lg:gap-4 min-h-0 overflow-hidden">
        {/* RIGHT PANEL (Desktop RTL order-1): باك Effect Selector */}
        <aside
          className={`${
            mobileTab === 'effects'
              ? 'flex flex-col order-3 flex-1 min-h-0 overflow-hidden'
              : 'hidden'
          } lg:flex lg:flex-col lg:order-1 lg:w-[270px] xl:w-[290px] lg:flex-none bg-[#0d0f14] lg:border-l border-[#232732]`}
        >
          <div className="shrink-0 px-3.5 py-3 border-b border-[#1c202b] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#f2f4f8]">باك</h2>
              <p className="text-[11px] text-[#8b93a7] mt-0.5">
                تأثيرات حركية منفصلة متزامنة مع الخط الزمني
              </p>
            </div>
            <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-[#141720] border border-[#232732] text-[#93c5fd]">
              2
            </span>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-y-contain p-3 space-y-2.5">
            {/* Individual Selectable Effect Card: تأرجح الصورة (Image Swing) */}
            <div
              onClick={() => {
                setSelectedEffect('image-swing');
                setMobileTab('controls');
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedEffect('image-swing');
                  setMobileTab('controls');
                }
              }}
              className={`rounded-lg border p-2.5 transition-colors cursor-pointer ${
                selectedEffect === 'image-swing'
                  ? 'bg-[#121d33] border-[#3b82f6] ring-1 ring-[#3b82f6]/35'
                  : 'bg-[#12151e] border-[#232732] hover:border-[#374151]'
              }`}
            >
              {/* Live Animated Preview Thumbnail */}
              <div className="relative h-28 rounded-md overflow-hidden bg-[#080a0f] border border-[#1f2432] mb-2.5 flex items-center justify-center">
                <div
                  ref={thumbInnerRef}
                  className="w-[74%] h-[78%] rounded overflow-hidden shadow-lg border border-white/10 will-change-transform"
                  style={{
                    transformOrigin: `${swing.pivotX * 100}% ${swing.pivotY * 100}%`,
                    backfaceVisibility: 'hidden',
                  }}
                >
                  {media.type === 'video' ? (
                    <video
                      src={media.src}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={media.src}
                      alt="تأرجح الصورة"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <span
                  className="absolute w-2 h-2 rounded-full bg-[#38bdf8] border border-white/90 pointer-events-none"
                  style={{
                    left: `${13 + swing.pivotX * 74}%`,
                    top: `${11 + swing.pivotY * 78}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                />
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#f2f4f8]">
                    تأرجح الصورة
                  </div>
                  <div className="text-[11px] text-[#8b93a7] mt-0.5 leading-snug">
                    Image Swing · تأرجح سلس مع تحكم كامل بالزاوية والسرعة ونقطة الارتكاز والأنماط والإطارات المفتاحية.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeSwing((prev) => ({ ...prev, enabled: !prev.enabled }));
                  }}
                  title={swing.enabled ? 'تعطيل التأثير' : 'تفعيل التأثير'}
                  aria-label={swing.enabled ? 'تعطيل تأرجح الصورة' : 'تفعيل تأرجح الصورة'}
                  className={`p-2 rounded-md border shrink-0 transition-colors cursor-pointer ${
                    swing.enabled
                      ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                      : 'bg-[#141720] border-[#232732] text-[#6b7280]'
                  }`}
                >
                  {swing.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Individual Selectable Effect Card: تموّج (Water Surface & Interactive Touch Ripples) */}
            <div
              onClick={() => {
                setSelectedEffect('water-ripple');
                setMobileTab('controls');
                onChangeRipple((prev) => (prev.enabled ? prev : { ...prev, enabled: true }));
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedEffect('water-ripple');
                  setMobileTab('controls');
                  onChangeRipple((prev) => (prev.enabled ? prev : { ...prev, enabled: true }));
                }
              }}
              className={`rounded-lg border p-2.5 transition-colors cursor-pointer ${
                selectedEffect === 'water-ripple'
                  ? 'bg-[#0e2236] border-[#38bdf8] ring-1 ring-[#38bdf8]/35'
                  : 'bg-[#12151e] border-[#232732] hover:border-[#374151]'
              }`}
            >
              {/* Water Ripple Preview Thumbnail */}
              <div className="relative h-28 rounded-md overflow-hidden bg-[#080a0f] border border-[#1f2432] mb-2.5 flex items-center justify-center">
                {media.type === 'video' ? (
                  <video
                    src={media.src}
                    muted
                    playsInline
                    className="w-full h-full object-cover opacity-80"
                  />
                ) : (
                  <img
                    src={media.src}
                    alt="تموّج"
                    className="w-full h-full object-cover opacity-80"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#061322]/75 via-[#0ea5e9]/10 to-transparent pointer-events-none" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="w-16 h-16 rounded-full border border-[#38bdf8]/50 animate-ping [animation-duration:2.6s]" />
                  <span className="absolute w-11 h-11 rounded-full border border-[#7dd3fc]/65" />
                  <span className="absolute w-6 h-6 rounded-full border border-[#bae6fd]/80 bg-[#0ea5e9]/20 flex items-center justify-center">
                    <Waves className="w-3.5 h-3.5 text-[#e0f2fe]" />
                  </span>
                </div>
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[#f2f4f8]">تموّج</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0c2942] border border-[#38bdf8]/35 text-[#7dd3fc]">
                      باللمس
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8b93a7] mt-0.5 leading-snug">
                    سطح ماء متحرك مع تموجات وتشوهات واقعية تتبع لمسة الإصبع والسحب فوراً.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeRipple((prev) => ({ ...prev, enabled: !prev.enabled }));
                  }}
                  title={ripple.enabled ? 'تعطيل التأثير' : 'تفعيل التأثير'}
                  aria-label={ripple.enabled ? 'تعطيل تموّج' : 'تفعيل تموّج'}
                  className={`p-2 rounded-md border shrink-0 transition-colors cursor-pointer ${
                    ripple.enabled
                      ? 'bg-[#0e2d4a] border-[#38bdf8] text-[#7dd3fc]'
                      : 'bg-[#141720] border-[#232732] text-[#6b7280]'
                  }`}
                >
                  {ripple.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* CENTER LIVE PREVIEW VIEWPORT (Desktop order-2; mobile order-1 always visible) */}
        <section
          className={`flex order-1 lg:order-2 flex-col shrink-0 lg:flex-1 ${
            mobileTab === 'timeline'
              ? 'h-[48dvh] min-h-[275px] max-h-[520px]'
              : selectedEffect === 'water-ripple'
              ? 'h-[43dvh] min-h-[265px] max-h-[440px]'
              : 'h-[39dvh] min-h-[235px] max-h-[410px]'
          } lg:h-auto lg:min-h-0 lg:max-h-none min-w-0 lg:border-x lg:border-[#1c212d] bg-[#090a0d]`}
        >
          {/* Preview toolbar */}
          <div className="h-9 shrink-0 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-[#1c202b] bg-[#0b0d12]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#93c5fd] shrink-0">باك</span>
              <span className="text-[#334155]">·</span>
              <span className="text-xs font-medium text-[#f2f4f8] truncate">
                {selectedEffect === 'water-ripple' ? 'تموّج' : 'تأرجح الصورة'}
              </span>
              <span className="hidden sm:inline text-[10px] font-mono-tabular text-[#7d869c]" dir="ltr">
                {dims.w}×{dims.h}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="hidden sm:flex items-center gap-0.5 p-0.5 bg-[#13161e] border border-[#232732] rounded shrink-0" dir="ltr">
                {(['1:1', '9:16', '16:9', '4:5', '3:4'] as AspectRatioOption[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onChangeAspectRatio(r)}
                    className={`px-1.5 py-0.5 text-[10px] font-mono-tabular rounded cursor-pointer ${
                      aspectRatio === r ? 'bg-[#252a37] text-[#f2f4f8]' : 'text-[#7d869c] hover:text-[#cbd5e1]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onChangeMediaFit(mediaFit === 'contain' ? 'cover' : 'contain')}
                className="px-2 py-1 text-[10px] font-medium rounded border bg-[#13161e] border-[#232732] text-[#cbd5e1] hover:text-white cursor-pointer shrink-0 flex items-center gap-1"
              >
                <Maximize2 className="w-3 h-3" />
                <span>{mediaFit === 'contain' ? 'إطار كامل' : 'ملء'}</span>
              </button>
              {selectedEffect === 'image-swing' && (
                <button
                  type="button"
                  onClick={() => setShowPivotOverlay((v) => !v)}
                  title="إظهار / إخفاء مقبض نقطة الارتكاز"
                  className={`px-2 py-1 text-[10px] font-medium rounded border cursor-pointer shrink-0 flex items-center gap-1 ${
                    showPivotOverlay
                      ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                      : 'bg-[#13161e] border-[#232732] text-[#8b93a7]'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span className="hidden sm:inline">نقطة الارتكاز</span>
                </button>
              )}
            </div>
          </div>

          {/* Live Stage */}
          <div
            ref={previewContainerRef}
            dir="ltr"
            className="flex-1 min-h-0 flex items-center justify-center p-3 overflow-hidden relative bg-[#07080c] select-none"
          >
            <div
              ref={stageRef}
              onPointerDown={handleStageRipplePointerDown}
              onPointerMove={handleStageRipplePointerMove}
              onPointerUp={handleStageRipplePointerUp}
              onPointerCancel={handleStageRipplePointerUp}
              className={`relative overflow-hidden rounded-sm bg-[#0f1219] border border-[#232836] shadow-2xl ${
                selectedEffect === 'water-ripple' && ripple.enabled
                  ? 'touch-none cursor-crosshair'
                  : ''
              }`}
              style={{
                width: stageW > 0 ? `${stageW}px` : '100%',
                height: stageH > 0 ? `${stageH}px` : '100%',
              }}
            >
              {/* Hardware-accelerated WebGL Canvas with Seamless Mirror Edges */}
              <canvas
                ref={swingCanvasRef}
                className={
                  webglFailed
                    ? 'hidden'
                    : 'block w-full h-full relative z-[1] pointer-events-none'
                }
              />

              {/* Video decoder / CSS fallback layer (keeps video actively decoding on iOS Safari while canvas renders) */}
              {(media.type === 'video' || webglFailed) && (
                <div
                  ref={swingLayerRef}
                  className={
                    webglFailed
                      ? 'w-full h-full will-change-transform'
                      : 'absolute inset-0 w-full h-full opacity-0 pointer-events-none'
                  }
                  style={webglFailed ? swingTransformStyle : undefined}
                >
                  {media.type === 'video' ? (
                    <video
                      ref={videoRef}
                      src={media.src}
                      playsInline
                      muted={false}
                      className={`w-full h-full ${mediaFit === 'cover' ? 'object-cover' : 'object-contain'} pointer-events-none`}
                    />
                  ) : (
                    <img
                      src={media.src}
                      alt={media.name}
                      draggable={false}
                      className={`w-full h-full ${mediaFit === 'cover' ? 'object-cover' : 'object-contain'} pointer-events-none`}
                    />
                  )}
                </div>
              )}

              {/* Interactive Draggable Pivot Point Handle */}
              {selectedEffect === 'image-swing' && showPivotOverlay && (
                <button
                  type="button"
                  onPointerDown={handlePivotPointerDown}
                  onPointerMove={handlePivotPointerMove}
                  onPointerUp={handlePivotPointerUp}
                  onPointerCancel={handlePivotPointerUp}
                  title="اسحب لتغيير نقطة الارتكاز"
                  aria-label="تحريك نقطة الارتكاز"
                  style={{
                    left: `${computed.pivotX * 100}%`,
                    top: `${computed.pivotY * 100}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center touch-none cursor-grab active:cursor-grabbing z-20"
                >
                  <span className="w-5 h-5 rounded-full border-2 border-[#38bdf8] bg-[#0b1726]/70 shadow-[0_0_0_2px_rgba(0,0,0,0.45)] flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </span>
                </button>
              )}

              {/* Subtle live readout badge for Image Swing */}
              {selectedEffect === 'image-swing' && (
                <div
                  ref={readoutRef}
                  className="pointer-events-none absolute top-2 left-2 z-20 px-2 py-0.5 rounded bg-black/60 border border-white/10 text-[10px] font-mono-tabular text-[#cbd5e1]"
                />
              )}
            </div>
          </div>

          {/* Quick Manual Ripple Recording Strip directly beneath stage when تموّج is active */}
          {selectedEffect === 'water-ripple' && (
            <div
              className="shrink-0 px-2.5 sm:px-3 py-1.5 border-t border-[#1c202b] bg-[#0a111a] flex items-center justify-between gap-2 flex-wrap"
              dir="rtl"
            >
              <div className="flex items-center gap-1.5">
                {isRippleRecording ? (
                  <button
                    type="button"
                    onClick={onStopRippleRecording}
                    className="px-3 py-1.5 rounded-md bg-[#b91c1c] hover:bg-[#991b1b] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>إيقاف</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartRippleRecording}
                    className="px-3 py-1.5 rounded-md bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>بدء</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onStartRippleRecording}
                  className="px-2.5 py-1.5 rounded-md bg-[#132538] hover:bg-[#19324b] border border-[#38bdf8]/40 text-[#bae6fd] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>إعادة التسجيل</span>
                </button>

                {!isRippleRecording && (ripple.recordedNodes?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isPlaying) {
                        onTogglePlay();
                      } else {
                        onSeek(0);
                        onTogglePlay();
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-[#162b3d] hover:bg-[#1d3952] border border-[#38bdf8]/50 text-[#e0f2fe] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{isPlaying ? 'إيقاف المعاينة' : 'معاينة'}</span>
                  </button>
                )}
              </div>

              <div className="text-[11px] text-[#94a3b8] flex items-center gap-1.5">
                {isRippleRecording ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-[#ef4444] animate-pulse" />
                    <span className="text-[#fca5a5] font-medium">
                      المس وحرّك إصبعك على الصورة
                    </span>
                  </>
                ) : (ripple.recordedNodes?.length ?? 0) > 0 ? (
                  <span className="text-[#7dd3fc]">
                    تم تسجيل {ripple.recordedNodes.length} تموج
                  </span>
                ) : (
                  <span>اضغط «بدء» ثم حرّك إصبعك على الصورة</span>
                )}
              </div>
            </div>
          )}

          {/* Synchronized Transport Controls Bar */}
          <div className="shrink-0 h-11 px-2.5 sm:px-3 border-t border-[#1c202b] bg-[#0b0d12] flex items-center justify-between gap-2" dir="ltr">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onStop}
                title="إيقاف والعودة للبداية"
                className="p-2 rounded text-[#9ca3af] hover:text-white hover:bg-[#191d26] cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSeek(Math.max(0, timelineTime - 0.5))}
                title="للخلف"
                className="p-2 rounded text-[#9ca3af] hover:text-white hover:bg-[#191d26] cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                className="w-9 h-8 rounded-md bg-[#3b82f6] hover:bg-[#2563eb] text-white flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ms-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => onSeek(Math.min(duration, timelineTime + 0.5))}
                title="للأمام"
                className="p-2 rounded text-[#9ca3af] hover:text-white hover:bg-[#191d26] cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleLoop}
                title="تكرار التشغيل"
                className={`p-2 rounded cursor-pointer ${
                  loop ? 'text-[#60a5fa] bg-[#162238]' : 'text-[#9ca3af] hover:text-white hover:bg-[#191d26]'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#cbd5e1]">
              <span>
                {formatTimecode(timelineTime)} / {formatTimecode(duration)}
              </span>
              <select
                value={playbackSpeed}
                onChange={(e) => onChangeSpeed(parseFloat(e.target.value))}
                aria-label="سرعة التشغيل"
                className="bg-[#141720] border border-[#252b3b] rounded px-1.5 py-1 text-[10px] text-[#e2e8f0] cursor-pointer"
              >
                {[0.25, 0.5, 1, 1.5, 2].map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}×
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* LEFT PANEL (Desktop RTL order-3): Selected Back Effect Controls */}
        <aside
          className={`${
            mobileTab === 'controls'
              ? 'flex flex-col order-3 flex-1 min-h-0 overflow-hidden'
              : 'hidden'
          } lg:flex lg:flex-col lg:order-3 lg:w-[340px] xl:w-[375px] lg:flex-none bg-[#0d0f14] lg:border-r border-[#232732]`}
        >
          {selectedEffect === 'water-ripple' ? (
            <>
              <div className="shrink-0 px-3.5 py-3 border-b border-[#1c202b] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#f2f4f8] truncate">
                    إعدادات تموّج
                  </h3>
                  <p className="text-[11px] text-[#8b93a7]">
                    سطح ماء متحرك يستجيب للمس والسحب فوراً
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeRipple({ ...createDefaultBackRipple(), enabled: true });
                    clearTouchRipples();
                  }}
                  title="إعادة ضبط إعدادات تموّج"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#141720] hover:bg-[#1e2330] border border-[#232732] text-[11px] text-[#cbd5e1] cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-y-contain p-3.5 space-y-5 pb-6">
                {/* Manual Recording Controls Card (Start / Re-record / Preview) */}
                <div className="p-3.5 rounded-lg bg-[#0d1c2b] border border-[#38bdf8]/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`p-1.5 rounded-md border shrink-0 ${
                          isRippleRecording
                            ? 'bg-[#3b0d15] border-[#ef4444]/60 text-[#fca5a5]'
                            : 'bg-[#112d46] border-[#38bdf8]/40 text-[#7dd3fc]'
                        }`}
                      >
                        <Hand className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#e0f2fe]">
                          {isRippleRecording
                            ? 'جاري تسجيل حركة إصبعك...'
                            : (ripple.recordedNodes?.length ?? 0) > 0
                            ? 'تم تسجيل حركة التموج'
                            : 'تسجيل حركة التموج يدوياً'}
                        </div>
                        <div className="text-[11px] text-[#94a3b8]">
                          {isRippleRecording
                            ? `المس الصورة وحرّك إصبعك حتى نهاية الفيديو (${formatTimecode(duration)})`
                            : (ripple.recordedNodes?.length ?? 0) > 0
                            ? `تم حفظ ${ripple.recordedNodes.length} نقطة تموج متزامنة مع الخط الزمني`
                            : 'اضغط «بدء» ثم المس الصورة وحرّك إصبعك لتسجيل التموجات'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ripple.enabled}
                      aria-label="تفعيل أو تعطيل تموّج"
                      onClick={() =>
                        onChangeRipple((prev) => ({ ...prev, enabled: !prev.enabled }))
                      }
                      dir="ltr"
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                        ripple.enabled
                          ? 'bg-[#0284c7] border-[#38bdf8]'
                          : 'bg-[#1a1f2c] border-[#2d3548]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                          ripple.enabled ? 'translate-x-5.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Primary Action Buttons: بدء / إعادة التسجيل / معاينة */}
                  <div className="grid grid-cols-2 gap-2">
                    {isRippleRecording ? (
                      <button
                        type="button"
                        onClick={onStopRippleRecording}
                        className="col-span-1 py-2.5 px-3 rounded-md bg-[#b91c1c] hover:bg-[#991b1b] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>إيقاف التسجيل</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onStartRippleRecording}
                        className="col-span-1 py-2.5 px-3 rounded-md bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>بدء</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onStartRippleRecording}
                      className="col-span-1 py-2.5 px-3 rounded-md bg-[#132538] hover:bg-[#19324b] border border-[#38bdf8]/40 text-[#bae6fd] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إعادة التسجيل</span>
                    </button>
                  </div>

                  {/* Preview Recorded Ripples + Clear Recording */}
                  {!isRippleRecording && (ripple.recordedNodes?.length ?? 0) > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (isPlaying) {
                            onTogglePlay();
                          } else {
                            onSeek(0);
                            onTogglePlay();
                          }
                        }}
                        className="py-2 px-3 rounded-md bg-[#162b3d] hover:bg-[#1d3952] border border-[#38bdf8]/50 text-[#e0f2fe] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {isPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>إيقاف المعاينة</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>معاينة التموج</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={clearTouchRipples}
                        className="py-2 px-3 rounded-md bg-[#181d29] hover:bg-[#222838] border border-[#2c3448] text-[#cbd5e1] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>مسح التسجيل</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Water Ripple Controls: Strength, Speed, Size */}
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#e2e8f0]">قوة التموج</span>
                      <span className="text-xs font-mono-tabular text-[#7dd3fc]" dir="ltr">
                        {Math.round(ripple.strength * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.01}
                      value={ripple.strength}
                      onChange={(e) =>
                        onChangeRipple((prev) => ({
                          ...prev,
                          enabled: true,
                          strength: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full h-2 accent-[#38bdf8] bg-[#1e2432] rounded-lg cursor-pointer touch-pan-x"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#e2e8f0]">سرعة التموج</span>
                      <span className="text-xs font-mono-tabular text-[#7dd3fc]" dir="ltr">
                        {ripple.speed.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={3.5}
                      step={0.05}
                      value={ripple.speed}
                      onChange={(e) =>
                        onChangeRipple((prev) => ({
                          ...prev,
                          enabled: true,
                          speed: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full h-2 accent-[#38bdf8] bg-[#1e2432] rounded-lg cursor-pointer touch-pan-x"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#e2e8f0]">حجم التموج</span>
                      <span className="text-xs font-mono-tabular text-[#7dd3fc]" dir="ltr">
                        {Math.round(ripple.size * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2.0}
                      step={0.02}
                      value={ripple.size}
                      onChange={(e) =>
                        onChangeRipple((prev) => ({
                          ...prev,
                          enabled: true,
                          size: parseFloat(e.target.value),
                        }))
                      }
                      className="w-full h-2 accent-[#38bdf8] bg-[#1e2432] rounded-lg cursor-pointer touch-pan-x"
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="shrink-0 px-3.5 py-3 border-b border-[#1c202b] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#f2f4f8] truncate">
                    إعدادات تأرجح الصورة
                  </h3>
                  <p className="text-[11px] text-[#8b93a7]">
                    تعاين كل حركة فوراً وتُزامَن مع الخط الزمني
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeSwing(createDefaultImageSwing())}
                  title="إعادة ضبط إعدادات تأرجح الصورة"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#141720] hover:bg-[#1e2330] border border-[#232732] text-[11px] text-[#cbd5e1] cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-y-contain p-3.5 space-y-5 pb-6">
            {/* Core Sliders: Swing Angle, Speed, Intensity, Smoothness */}
            <div className="space-y-4">
              {renderSliderControl(
                'angle',
                'زاوية التأرجح',
                0,
                60,
                0.5,
                `${computed.angle.toFixed(1)}°`
              )}
              {renderSliderControl(
                'speed',
                'السرعة',
                0.1,
                5,
                0.05,
                `${computed.speed.toFixed(2)}×`
              )}
              {renderSliderControl(
                'intensity',
                'الشدة',
                0,
                2,
                0.01,
                `${Math.round(computed.intensity * 100)}%`
              )}
              {renderSliderControl(
                'smoothness',
                'النعومة',
                0,
                1,
                0.01,
                `${Math.round(computed.smoothness * 100)}%`
              )}
            </div>

            <div className="h-px bg-[#1c202b]" />

            {/* Mirror Edges Toggle */}
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#12151e] border border-[#232732]">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`mt-0.5 p-1.5 rounded-md border shrink-0 ${
                    swing.mirrorEdges
                      ? 'bg-[#16233b] border-[#3b82f6]/60 text-[#93c5fd]'
                      : 'bg-[#171b26] border-[#262c3b] text-[#7d869c]'
                  }`}
                >
                  <FlipHorizontal2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-semibold text-[#e2e8f0]">
                      تكرار الحواف بالمرآة
                    </span>
                    <span className="text-[10px] text-[#7d869c]" dir="ltr">
                      Mirror Edges
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8b93a7] mt-0.5 leading-snug">
                    يمدّد حواف الصورة بالانعكاس لمنع الزوايا السوداء والفراغات أثناء التأرجح
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={swing.mirrorEdges}
                aria-label="تفعيل أو تعطيل تكرار الحواف بالمرآة"
                onClick={() =>
                  onChangeSwing((prev) => ({ ...prev, mirrorEdges: !prev.mirrorEdges }))
                }
                dir="ltr"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  swing.mirrorEdges
                    ? 'bg-[#2563eb] border-[#3b82f6]'
                    : 'bg-[#1a1f2c] border-[#2d3548]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    swing.mirrorEdges ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="h-px bg-[#1c202b]" />

            {/* Direction */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#e2e8f0]">الاتجاه</div>
              <div className="grid grid-cols-3 gap-2">
                {SWING_DIRECTIONS.map((dir) => {
                  const Icon = DIRECTION_ICONS[dir.id];
                  const active = swing.direction === dir.id;
                  return (
                    <button
                      key={dir.id}
                      type="button"
                      onClick={() => onChangeSwing((prev) => ({ ...prev, direction: dir.id }))}
                      title={dir.description}
                      className={`py-2.5 px-2 rounded-lg border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#16233b] border-[#3b82f6] text-[#93c5fd]'
                          : 'bg-[#13161f] border-[#232732] text-[#b6bdce] hover:border-[#374151]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[11px] font-medium">{dir.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-[#1c202b]" />

            {/* Pivot Point */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#e2e8f0]">نقطة الارتكاز</span>
                <span className="text-[11px] font-mono-tabular text-[#8b93a7]" dir="ltr">
                  {Math.round(computed.pivotX * 100)}%, {Math.round(computed.pivotY * 100)}%
                </span>
              </div>

              <div className="flex items-start gap-3">
                {/* 3x3 Anchor Preset Grid */}
                <div className="grid grid-cols-3 gap-1.5 p-2 rounded-lg bg-[#12151e] border border-[#232732] shrink-0" dir="ltr">
                  {SWING_PIVOT_PRESETS.map((p) => {
                    const isSelected =
                      Math.abs(computed.pivotX - p.x) < 0.06 &&
                      Math.abs(computed.pivotY - p.y) < 0.06;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          updateSwingParam('pivotX', p.x);
                          updateSwingParam('pivotY', p.y);
                        }}
                        title={p.label}
                        className={`w-8 h-8 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#1d345a] border-[#38bdf8]'
                            : 'bg-[#191d28] border-[#293040] hover:border-[#4b5563]'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isSelected ? 'bg-[#38bdf8]' : 'bg-[#64748b]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Fine Pivot X/Y sliders */}
                <div className="flex-1 min-w-0 space-y-3">
                  {renderSliderControl(
                    'pivotX',
                    'أفقي X',
                    0,
                    1,
                    0.01,
                    `${Math.round(computed.pivotX * 100)}%`
                  )}
                  {renderSliderControl(
                    'pivotY',
                    'عمودي Y',
                    0,
                    1,
                    0.01,
                    `${Math.round(computed.pivotY * 100)}%`
                  )}
                </div>
              </div>
            </div>

            <div className="h-px bg-[#1c202b]" />

            {/* Swing Styles */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#e2e8f0]">أنماط التأرجح</div>
              <div className="grid grid-cols-2 gap-2">
                {SWING_STYLES.map((st) => {
                  const active = swing.style === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onChangeSwing((prev) => ({ ...prev, style: st.id }))}
                      className={`p-2.5 rounded-lg border text-right transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#16233b] border-[#3b82f6] text-[#f2f4f8]'
                          : 'bg-[#13161f] border-[#232732] text-[#cbd5e1] hover:border-[#374151]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{st.label}</div>
                      <div className="text-[10px] text-[#8b93a7] mt-0.5 leading-snug">
                        {st.shortDesc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-[#1c202b]" />

            {/* Keyframes Panel */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Diamond className="w-3.5 h-3.5 text-[#fbbf24]" />
                  <span className="text-xs font-semibold text-[#e2e8f0]">
                    الإطارات المفتاحية ({totalKeyframeCount})
                  </span>
                </div>
                <select
                  value={defaultEasing}
                  onChange={(e) => setDefaultEasing(e.target.value as EasingType)}
                  aria-label="منحنى الانتقال"
                  className="bg-[#141720] border border-[#262b38] rounded px-2 py-1 text-[11px] text-[#cbd5e1] cursor-pointer"
                >
                  {EASING_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={addAllKeyframesAtPlayhead}
                className="w-full py-2.5 px-3 rounded-lg bg-[#231d0e] hover:bg-[#312812] border border-[#f59e0b]/50 text-[#fcd34d] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Diamond className="w-3.5 h-3.5 fill-current" />
                <span>إضافة إطار مفتاحي عند {formatTimecode(timelineTime)}</span>
              </button>

              {allKeyframesList.length === 0 ? (
                <div className="p-3 rounded-lg bg-[#12151e] border border-[#1f2432] text-[11px] text-[#7d869c] text-center leading-relaxed">
                  اضغط على رمز المعين بجانب أي خاصية أو الزر أعلاه لتثبيت حركة متغيرة عبر الخط الزمني.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto overscroll-y-contain">
                  {allKeyframesList.map(({ key, kf }) => {
                    const isSel = selectedKf?.id === kf.id;
                    const displayVal =
                      key === 'angle'
                        ? `${kf.value.toFixed(1)}°`
                        : key === 'speed'
                        ? `${kf.value.toFixed(2)}×`
                        : `${Math.round(kf.value * 100)}%`;
                    return (
                      <div
                        key={kf.id}
                        onClick={() => {
                          setSelectedKf({ key, id: kf.id });
                          onSeek(kf.time);
                        }}
                        className={`px-2.5 py-2 rounded-md border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-[#251f10] border-[#f59e0b]/70'
                            : 'bg-[#12151e] border-[#222735] hover:border-[#374151]'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <Diamond className="w-3 h-3 text-[#fbbf24] fill-current shrink-0" />
                          <span className="text-[11px] font-medium text-[#e2e8f0] truncate">
                            {SWING_PARAM_LABELS[key]}
                          </span>
                          <span className="text-[10px] font-mono-tabular text-[#93c5fd]" dir="ltr">
                            {displayVal}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono-tabular text-[#8b93a7]" dir="ltr">
                            {kf.time.toFixed(2)}s
                          </span>
                          <select
                            value={kf.easing}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              changeKeyframeEasing(key, kf.id, e.target.value as EasingType)
                            }
                            aria-label="نوع الانتقال"
                            className="bg-[#0d0f14] border border-[#2a3142] rounded px-1 py-0.5 text-[10px] text-[#cbd5e1] cursor-pointer"
                          >
                            {EASING_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteKeyframe(key, kf.id);
                            }}
                            title="حذف الإطار المفتاحي"
                            className="p-1 rounded text-[#94a3b8] hover:text-[#f87171] hover:bg-[#2a1719] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
            </>
          )}
        </aside>

        {/* MOBILE TIMELINE TAB PANEL */}
        <div
          className={`${
            mobileTab === 'timeline' ? 'flex order-3 flex-1 min-h-0 flex-col' : 'hidden'
          } lg:hidden bg-[#0b0d12] border-t border-[#1d222f] p-3 space-y-3 overflow-y-auto`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#e2e8f0]">
              الخط الزمني — {selectedEffect === 'water-ripple' ? 'تموّج' : 'تأرجح الصورة'}
            </span>
            <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#93c5fd]" dir="ltr">
              <span>المدة:</span>
              <input
                type="number"
                min={2}
                max={60}
                value={duration}
                onChange={(e) => onChangeDuration(Math.max(2, Math.min(60, Number(e.target.value) || 8)))}
                className="w-12 px-1.5 py-0.5 rounded bg-[#141720] border border-[#262b38] text-[#f2f4f8] text-center"
              />
              <span>s</span>
            </div>
          </div>

          {/* Mobile Keyframe Track Scrubber */}
          <div
            dir="ltr"
            ref={mobileTab === 'timeline' ? timelineBarRef : undefined}
            onPointerDown={(e) => {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              setDraggingScrub(true);
              seekFromTimelinePointer(e.clientX);
            }}
            onPointerMove={(e) => {
              if (!draggingScrub) return;
              seekFromTimelinePointer(e.clientX);
            }}
            onPointerUp={(e) => {
              setDraggingScrub(false);
              try {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
            className="relative h-14 rounded-lg bg-[#121620] border border-[#232938] touch-none cursor-ew-resize overflow-hidden"
          >
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-5 bg-[#1a2944] border-y border-[#3b82f6]/40" />
            {allKeyframesList.map(({ key, kf }) => {
              const leftPct = duration > 0 ? Math.max(0, Math.min(100, (kf.time / duration) * 100)) : 0;
              return (
                <button
                  key={kf.id}
                  type="button"
                  title={`${SWING_PARAM_LABELS[key]} @ ${kf.time.toFixed(2)}s`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedKf({ key, id: kf.id });
                    onSeek(kf.time);
                  }}
                  style={{ left: `${leftPct}%` }}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 bg-[#fbbf24] border border-[#0b0d12] z-10 cursor-pointer"
                />
              );
            })}
            {selectedEffect === 'water-ripple' &&
              (ripple.recordedNodes ?? []).map((rn, idx) => {
                const leftPct = duration > 0 ? Math.max(0, Math.min(100, (rn.time / duration) * 100)) : 0;
                return (
                  <span
                    key={`mrn-${idx}`}
                    style={{ left: `${leftPct}%` }}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#38bdf8] pointer-events-none z-10"
                  />
                );
              })}
            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#ef4444] pointer-events-none z-20"
            />
          </div>

          <button
            type="button"
            onClick={addAllKeyframesAtPlayhead}
            className="w-full py-2.5 rounded-lg bg-[#231d0e] border border-[#f59e0b]/50 text-[#fcd34d] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Diamond className="w-3.5 h-3.5 fill-current" />
            <span>إضافة إطار مفتاحي عند المؤشر</span>
          </button>
        </div>
      </main>

      {/* Mobile bottom workspace tabs */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 border-t border-[#1d222f] bg-[#0e1118]">
        {(
          [
            ['timeline', 'الخط الزمني'],
            ['controls', 'التحكم'],
            ['effects', 'باك'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`py-2.5 text-xs font-medium cursor-pointer transition-colors ${
              mobileTab === id ? 'text-[#60a5fa] bg-[#151f33]' : 'text-[#8b93a7]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Desktop Synchronized Timeline Dock for باك */}
      <div className="hidden lg:flex shrink-0 flex-col bg-[#0b0d12] border-t border-[#232732] px-4 py-2.5 gap-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-bold text-[#93c5fd]">باك</span>
            <span className="text-xs font-medium text-[#e2e8f0]">
              {selectedEffect === 'water-ripple' ? 'تموّج' : 'تأرجح الصورة'}
            </span>
            <span className="text-[11px] font-mono-tabular text-[#8b93a7]" dir="ltr">
              {totalKeyframeCount} KF
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={addAllKeyframesAtPlayhead}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#231d0e] hover:bg-[#312812] border border-[#f59e0b]/45 text-[11px] font-medium text-[#fcd34d] cursor-pointer"
            >
              <Diamond className="w-3 h-3 fill-current" />
              <span>إضافة إطار مفتاحي</span>
            </button>
            <div className="flex items-center gap-1 text-[11px] font-mono-tabular text-[#94a3b8]" dir="ltr">
              <span>المدة:</span>
              <input
                type="number"
                min={2}
                max={60}
                value={duration}
                onChange={(e) => onChangeDuration(Math.max(2, Math.min(60, Number(e.target.value) || 8)))}
                className="w-12 px-1.5 py-0.5 rounded bg-[#141720] border border-[#262b38] text-[#f2f4f8] text-center"
              />
              <span>s</span>
            </div>
          </div>
        </div>

        {/* Interactive LTR Scrub Track with Keyframe Diamonds */}
        <div
          dir="ltr"
          ref={mobileTab !== 'timeline' ? timelineBarRef : undefined}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDraggingScrub(true);
            seekFromTimelinePointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!draggingScrub) return;
            seekFromTimelinePointer(e.clientX);
          }}
          onPointerUp={(e) => {
            setDraggingScrub(false);
            try {
              (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          className="relative h-12 rounded-md bg-[#11151f] border border-[#222838] touch-none cursor-ew-resize overflow-hidden select-none"
        >
          {/* Second ruler ticks */}
          {Array.from({ length: Math.min(61, Math.floor(duration) + 1) }).map((_, sec) => {
            const pct = duration > 0 ? (sec / duration) * 100 : 0;
            return (
              <div
                key={sec}
                style={{ left: `${pct}%` }}
                className="absolute top-0 bottom-0 border-l border-white/5 pointer-events-none"
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono-tabular text-[#64748b]">
                  {sec}s
                </span>
              </div>
            );
          })}

          {/* Track Clip Bar */}
          <div
            className={`absolute inset-x-0 bottom-1.5 h-5 rounded-sm border flex items-center px-2 pointer-events-none ${
              selectedEffect === 'water-ripple'
                ? 'bg-[#0e263a]/90 border-[#38bdf8]/50'
                : 'bg-[#162847]/90 border-[#3b82f6]/50'
            }`}
          >
            <span className="text-[10px] font-medium text-[#bfdbfe] truncate">
              {selectedEffect === 'water-ripple'
                ? `تموّج مسجّل (${ripple.recordedNodes?.length ?? 0} حركة)`
                : `تأرجح الصورة (${SWING_STYLES.find((s) => s.id === swing.style)?.label})`}
            </span>
          </div>

          {/* Recorded Ripple Markers on Timeline when تموّج is active */}
          {selectedEffect === 'water-ripple' &&
            (ripple.recordedNodes ?? []).map((rn, idx) => {
              const leftPct = duration > 0 ? Math.max(0, Math.min(100, (rn.time / duration) * 100)) : 0;
              return (
                <span
                  key={`rn-${idx}`}
                  style={{ left: `${leftPct}%` }}
                  className="absolute bottom-4 -translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#38bdf8] pointer-events-none z-10"
                />
              );
            })}

          {/* Keyframe Diamonds */}
          {allKeyframesList.map(({ key, kf }) => {
            const leftPct = duration > 0 ? Math.max(0, Math.min(100, (kf.time / duration) * 100)) : 0;
            const isSel = selectedKf?.id === kf.id;
            return (
              <button
                key={kf.id}
                type="button"
                title={`${SWING_PARAM_LABELS[key]} @ ${kf.time.toFixed(2)}s`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedKf({ key, id: kf.id });
                  onSeek(kf.time);
                }}
                style={{ left: `${leftPct}%` }}
                className={`absolute bottom-3.5 -translate-x-1/2 translate-y-1/2 w-3 h-3 rotate-45 border z-10 cursor-pointer transition-transform ${
                  isSel
                    ? 'bg-[#fef08a] border-white scale-125'
                    : 'bg-[#fbbf24] border-[#0b0d12] hover:scale-110'
                }`}
              />
            );
          })}

          {/* Playhead */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-[#ef4444] pointer-events-none z-20"
          >
            <span className="absolute -top-0.5 -translate-x-1/2 w-2.5 h-2.5 rounded-b-sm bg-[#ef4444]" />
          </div>
        </div>
      </div>
    </div>
  );
};
