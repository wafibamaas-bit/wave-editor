import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  Grid3x3,
  Hand,
  Maximize2,
  Minus,
  MoreVertical,
  Move,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import { formatTimecode, normalizeAngle360, resolveMediaTransformAtTime } from '../engine/keyframes';
import { WaveWebGLEngine } from '../engine/webglEngine';
import {
  AppliedEffect,
  AspectRatioOption,
  CustomDimensions,
  EffectDefinition,
  MediaAsset,
  MediaTransform,
  ProjectMode,
  TouchRipplePoint,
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

const PRESET_RATIOS: AspectRatioOption[] = ['1:1', '9:16', '16:9', '4:5', '3:4'];

interface PreviewViewportProps {
  media: MediaAsset;
  projectMode: ProjectMode;
  aspectRatio: AspectRatioOption;
  onChangeAspectRatio: (ratio: AspectRatioOption) => void;
  customDims: CustomDimensions;
  onChangeCustomDims: (dims: CustomDimensions) => void;
  effects: AppliedEffect[];
  previewEffect: EffectDefinition | null;
  previewAppliedDraft: AppliedEffect | null;
  definitions: Map<string, EffectDefinition>;
  selectedEffectId: string | null;
  timelineTime: number;
  duration: number;
  isPlaying: boolean;
  loop: boolean;
  playbackSpeed: number;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (time: number) => void;
  onToggleLoop: () => void;
  onChangeSpeed: (speed: number) => void;
  onApplyPreview: () => void;
  onCancelPreview: () => void;
  onUpdatePosition: (instanceId: string, x: number, y: number) => void;
  onFileDrop: (file: File) => void;
  onEngineReady: (engine: WaveWebGLEngine | null) => void;
  onSourceReady: (el: HTMLImageElement | HTMLCanvasElement | null, key: string) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  mediaTransform: MediaTransform;
  isMediaSelected: boolean;
  onSelectMediaLayer: () => void;
  onUpdateMediaTransform: (patch: Partial<MediaTransform>) => void;
  onVideoEnded?: () => void;
  rippleTouchEnabled?: boolean;
  onChangeRippleTouchEnabled?: (enabled: boolean) => void;
  onUpdateTouchRipples?: (
    instanceId: string,
    ripples: TouchRipplePoint[],
    posX: number,
    posY: number,
    isPreviewDraft?: boolean
  ) => void;
}

export const PreviewViewport: React.FC<PreviewViewportProps> = ({
  media,
  projectMode,
  aspectRatio,
  onChangeAspectRatio,
  customDims,
  onChangeCustomDims,
  effects,
  previewEffect,
  previewAppliedDraft,
  definitions,
  selectedEffectId,
  timelineTime,
  duration,
  isPlaying,
  loop,
  playbackSpeed,
  onTogglePlay,
  onStop,
  onSeek,
  onToggleLoop,
  onChangeSpeed,
  onApplyPreview,
  onCancelPreview,
  onUpdatePosition,
  onFileDrop,
  onEngineReady,
  onSourceReady,
  videoRef,
  mediaTransform,
  isMediaSelected,
  onSelectMediaLayer,
  onUpdateMediaTransform,
  onVideoEnded,
  rippleTouchEnabled = true,
  onChangeRippleTouchEnabled,
  onUpdateTouchRipples,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<WaveWebGLEngine | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    target: 'canvas' | 'layer' | 'ripple';
    type: 'single' | 'pinch';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    startDist: number;
    startAngle: number;
    origScaleX: number;
    origScaleY: number;
    origRot: number;
    origViewZoom: number;
    origViewPanX: number;
    origViewPanY: number;
    stageW: number;
    stageH: number;
    vLeft: number;
    vTop: number;
    vWidth: number;
    vHeight: number;
  } | null>(null);
  const liveTransformRef = useRef<MediaTransform | null>(null);
  const livePatchRef = useRef<Partial<MediaTransform> | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const canvasRafRef = useRef<number | null>(null);
  const rippleAnimRafRef = useRef<number | null>(null);
  const renderNowRef = useRef<() => void>(() => {});
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const spaceDownRef = useRef(false);

  const liveRipplesRef = useRef<{
    instanceId: string;
    isPreview: boolean;
    ripples: TouchRipplePoint[];
    touchPos: { x: number; y: number } | null;
    touchActive: boolean;
    lastSpawnUv: { x: number; y: number } | null;
    lastSpawnWallMs: number;
    strokeStartWallMs: number;
    strokeBaseTimeline: number;
    posX: number;
    posY: number;
  } | null>(null);
  const rippleClockUntilRef = useRef<number>(0);
  const rippleBaseTimelineRef = useRef<number>(0);
  const [rippleAnimVersion, setRippleAnimVersion] = useState(0);

  const [interactionMode, setInteractionMode] = useState<'canvas' | 'layer'>('layer');
  const [mediaFit, setMediaFit] = useState<'cover' | 'contain'>('cover');
  const [viewZoom, setViewZoom] = useState(1);
  const [viewPan, setViewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanningCanvas, setIsPanningCanvas] = useState(false);
  const viewZoomRef = useRef(1);
  const viewPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  viewZoomRef.current = viewZoom;
  viewPanRef.current = viewPan;

  const [showSplit, setShowSplit] = useState(false);
  const [splitX, setSplitX] = useState(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showPreviewControls, setShowPreviewControls] = useState(true);
  const [showCompMenu, setShowCompMenu] = useState(false);
  const compMenuRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [mediaLoaded, setMediaLoaded] = useState(false);
  const [draggingGizmoId, setDraggingGizmoId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [showCustomPopover, setShowCustomPopover] = useState(false);
  const [draftW, setDraftW] = useState(String(customDims.width));
  const [draftH, setDraftH] = useState(String(customDims.height));
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const customPopoverRef = useRef<HTMLFormElement>(null);

  const dims =
    aspectRatio === 'custom'
      ? {
          w: Math.max(256, Math.min(2160, Math.round(customDims.width) || 1080)),
          h: Math.max(256, Math.min(2160, Math.round(customDims.height) || 1080)),
        }
      : ASPECT_RATIO_DIMENSIONS[aspectRatio];

  useEffect(() => {
    setDraftW(String(customDims.width));
    setDraftH(String(customDims.height));
  }, [customDims.height, customDims.width, showCustomPopover]);

  useEffect(() => {
    if (!showCustomPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        customPopoverRef.current &&
        !customPopoverRef.current.contains(e.target as Node)
      ) {
        setShowCustomPopover(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCustomPopover(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showCustomPopover]);

  useEffect(() => {
    if (!showCompMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (compMenuRef.current && !compMenuRef.current.contains(e.target as Node)) {
        setShowCompMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCompMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showCompMenu]);

  useEffect(() => {
    const el = containerRef.current;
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
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const targetRatio = dims.w / Math.max(1, dims.h);
  let stageWidth = 0;
  let stageHeight = 0;
  if (containerSize.width > 0 && containerSize.height > 0) {
    if (containerSize.width / containerSize.height > targetRatio) {
      stageHeight = Math.floor(containerSize.height);
      stageWidth = Math.floor(stageHeight * targetRatio);
    } else {
      stageWidth = Math.floor(containerSize.width);
      stageHeight = Math.floor(stageWidth / targetRatio);
    }
  }

  const clampZoom = useCallback((z: number) => Math.max(0.5, Math.min(6, Number(z.toFixed(3)))), []);

  const clampPan = useCallback(
    (px: number, py: number, zoom: number) => {
      const maxPanX = Math.max(120, containerSize.width * 0.55 + stageWidth * zoom * 0.45);
      const maxPanY = Math.max(120, containerSize.height * 0.55 + stageHeight * zoom * 0.45);
      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, px)),
        y: Math.max(-maxPanY, Math.min(maxPanY, py)),
      };
    },
    [containerSize.height, containerSize.width, stageHeight, stageWidth]
  );

  const handleFitScreen = useCallback(() => {
    viewZoomRef.current = 1;
    viewPanRef.current = { x: 0, y: 0 };
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
  }, []);

  const handleZoomByStep = useCallback(
    (delta: number) => {
      const prev = viewZoomRef.current;
      const next = clampZoom(prev + delta);
      let nextPan = { x: 0, y: 0 };
      if (next > 1.01) {
        const ratio = next / Math.max(0.01, prev);
        nextPan = clampPan(viewPanRef.current.x * ratio, viewPanRef.current.y * ratio, next);
      }
      viewZoomRef.current = next;
      viewPanRef.current = nextPan;
      setViewZoom(next);
      setViewPan(nextPan);
    },
    [clampPan, clampZoom]
  );

  // Reset camera fit whenever canvas ratio or custom dimensions change
  useEffect(() => {
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
  }, [aspectRatio, dims.h, dims.w]);

  // Track Spacebar for temporary pan mode & zoom shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && !e.repeat) {
        spaceDownRef.current = true;
      } else if (e.key === '0' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
        }
        handleFitScreen();
      } else if ((e.key === '=' || e.key === '+') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleZoomByStep(0.25);
      } else if (e.key === '-' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleZoomByStep(-0.25);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDownRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleFitScreen, handleZoomByStep]);

  // Smooth wheel / trackpad pinch zoom centered on pointer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width * 0.5);
      const cy = e.clientY - (rect.top + rect.height * 0.5);
      const zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const prev = viewZoomRef.current;
      const next = clampZoom(prev * zoomFactor);
      const ratio = next / Math.max(0.01, prev);
      const nextPan = clampPan(
        cx - (cx - viewPanRef.current.x) * ratio,
        cy - (cy - viewPanRef.current.y) * ratio,
        next
      );
      viewZoomRef.current = next;
      viewPanRef.current = nextPan;
      setViewZoom(next);
      setViewPan(nextPan);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampPan, clampZoom]);

  const handleApplyCustomDims = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedW = parseInt(draftW, 10);
    const parsedH = parseInt(draftH, 10);
    const nextW = Math.max(256, Math.min(2160, Number.isFinite(parsedW) ? parsedW : customDims.width));
    const nextH = Math.max(256, Math.min(2160, Number.isFinite(parsedH) ? parsedH : customDims.height));
    onChangeCustomDims({ width: nextW, height: nextH });
    onChangeAspectRatio('custom');
    setShowCustomPopover(false);
  };

  // Initialize GPU WebGL engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const engine = new WaveWebGLEngine(canvas);
      engineRef.current = engine;
      onEngineReady(engine);
      setWebglError(null);
      return () => {
        engine.dispose();
        engineRef.current = null;
        onEngineReady(null);
      };
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'تعذّر تشغيل محرّك الرسوميات WebGL.'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load image/video source
  useEffect(() => {
    setMediaLoaded(false);
    if (media.type === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        imageRef.current = img;
        setMediaLoaded(true);
        // Generate small canvas snapshot for fast effect browser thumbnails
        const snap = document.createElement('canvas');
        snap.width = 240;
        snap.height = 135;
        const ctx = snap.getContext('2d');
        if (ctx) {
          const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
          const targetRatio = 240 / 135;
          let sx = 0,
            sy = 0,
            sw = img.naturalWidth,
            sh = img.naturalHeight;
          if (imgRatio > targetRatio) {
            sw = img.naturalHeight * targetRatio;
            sx = (img.naturalWidth - sw) / 2;
          } else {
            sh = img.naturalWidth / targetRatio;
            sy = (img.naturalHeight - sh) / 2;
          }
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 240, 135);
          onSourceReady(snap, media.id);
        } else {
          onSourceReady(img, media.id);
        }
      };
      img.src = media.src;
    } else {
      const vid = videoRef.current;
      if (!vid) return;
      vid.src = media.src;
      vid.load();
      const captureSnap = () => {
        const snap = document.createElement('canvas');
        snap.width = 240;
        snap.height = 135;
        const ctx = snap.getContext('2d');
        if (ctx && vid.videoWidth > 0) {
          ctx.drawImage(vid, 0, 0, 240, 135);
          onSourceReady(snap, media.id);
        }
      };
      const handleLoaded = () => {
        setMediaLoaded(true);
        captureSnap();
      };
      const handleSeeked = () => {
        captureSnap();
      };
      vid.addEventListener('loadeddata', handleLoaded, { once: true });
      vid.addEventListener('seeked', handleSeeked, { once: true });
      return () => {
        vid.removeEventListener('loadeddata', handleLoaded);
        vid.removeEventListener('seeked', handleSeeked);
      };
    }
  }, [media.id, media.src, media.type, onSourceReady, videoRef]);

  // Sync video element playback with timeline
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media.type !== 'video') return;
    vid.playbackRate = playbackSpeed;
    vid.loop = loop;
    const isMuted = Boolean(mediaTransform.audioMuted || mediaTransform.audioRemoved);
    const vol = Math.max(0, Math.min(1, mediaTransform.audioVolume ?? 1));
    vid.muted = isMuted;
    vid.volume = isMuted ? 0 : vol;
    if (isPlaying) {
      if (vid.ended) {
        try {
          vid.currentTime = 0;
        } catch {
          // ignore
        }
      }
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
    const handleEnded = () => {
      if (!loop) {
        vid.pause();
        onVideoEnded?.();
      }
    };
    vid.addEventListener('ended', handleEnded);
    return () => {
      vid.removeEventListener('ended', handleEnded);
    };
  }, [
    isPlaying,
    loop,
    media.type,
    mediaTransform.audioMuted,
    mediaTransform.audioRemoved,
    mediaTransform.audioVolume,
    onVideoEnded,
    playbackSpeed,
    videoRef,
  ]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media.type !== 'video' || isPlaying) return;
    if (Math.abs(vid.currentTime - timelineTime) > 0.015) {
      try {
        vid.currentTime = Math.min(
          Math.max(0, timelineTime),
          Math.max(0, (vid.duration || 0) - 0.02)
        );
      } catch {
        // ignore
      }
    }
  }, [isPlaying, media.type, timelineTime, videoRef]);

  // Main GPU render pass
  const renderNow = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !mediaLoaded) return;
    const source = media.type === 'video' ? videoRef.current : imageRef.current;
    if (!source) return;
    if (media.type === 'video') {
      const vid = source as HTMLVideoElement;
      if (vid.readyState < 2) return;
    }

    const activeList = previewAppliedDraft
      ? [...effects, previewAppliedDraft]
      : effects;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const wallClockActive =
      !isPlaying &&
      Math.abs(timelineTime - rippleBaseTimelineRef.current) <= 0.04 &&
      (Boolean(liveRipplesRef.current?.touchActive) || nowMs < rippleClockUntilRef.current);

    engine.renderFrame({
      source,
      effects: activeList,
      definitions,
      timelineTime,
      width: dims.w,
      height: dims.h,
      showSplit,
      splitX,
      mediaTransform: liveTransformRef.current ?? mediaTransform,
      mediaFit,
      liveRippleOverride: liveRipplesRef.current
        ? {
            instanceId: liveRipplesRef.current.instanceId,
            ripples: liveRipplesRef.current.ripples,
            touchPos: liveRipplesRef.current.touchPos,
            touchActive: liveRipplesRef.current.touchActive,
            posX: liveRipplesRef.current.posX,
            posY: liveRipplesRef.current.posY,
          }
        : null,
      useWallClockRipples: wallClockActive,
    });
  }, [
    definitions,
    dims.h,
    dims.w,
    effects,
    isPlaying,
    media.type,
    mediaFit,
    mediaLoaded,
    mediaTransform,
    previewAppliedDraft,
    showSplit,
    splitX,
    timelineTime,
    videoRef,
  ]);
  renderNowRef.current = renderNow;

  const scheduleLiveRender = useCallback(() => {
    if (dragRafRef.current !== null) return;
    dragRafRef.current = window.requestAnimationFrame(() => {
      dragRafRef.current = null;
      renderNowRef.current();
    });
  }, []);

  const scheduleCanvasTransform = useCallback(() => {
    if (canvasRafRef.current !== null) return;
    canvasRafRef.current = window.requestAnimationFrame(() => {
      canvasRafRef.current = null;
      if (stageRef.current) {
        stageRef.current.style.transform = `translate3d(${viewPanRef.current.x}px, ${viewPanRef.current.y}px, 0) scale(${viewZoomRef.current})`;
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) window.cancelAnimationFrame(dragRafRef.current);
      if (canvasRafRef.current !== null) window.cancelAnimationFrame(canvasRafRef.current);
    };
  }, []);

  useEffect(() => {
    renderNow();
  }, [renderNow]);

  // Re-render immediately when video finishes seeking to a paused frame
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || media.type !== 'video') return;
    const onSeeked = () => renderNow();
    vid.addEventListener('seeked', onSeeked);
    return () => vid.removeEventListener('seeked', onSeeked);
  }, [media.type, renderNow, videoRef]);

  const hasMaskingActive =
    previewAppliedDraft?.category === 'masking-bg' ||
    effects.some((e) => e.enabled && e.category === 'masking-bg');

  const selectedEffectObj =
    !isMediaSelected && selectedEffectId
      ? effects.find((e) => e.instanceId === selectedEffectId) ?? null
      : null;

  const activeRippleTarget: { effect: AppliedEffect; isPreview: boolean } | null = (() => {
    if (previewAppliedDraft) {
      const def = definitions.get(previewAppliedDraft.effectId);
      if (def?.shader === 'wave_warp') {
        return { effect: previewAppliedDraft, isPreview: true };
      }
      return null;
    }
    if (selectedEffectObj && selectedEffectObj.enabled && !selectedEffectObj.locked) {
      const def = definitions.get(selectedEffectObj.effectId);
      if (def?.shader === 'wave_warp') {
        return { effect: selectedEffectObj, isPreview: false };
      }
    }
    return null;
  })();

  const isRippleTouchActive = Boolean(activeRippleTarget && rippleTouchEnabled);

  // Sync / clear live ripple buffer when switching effects or clearing ripples
  const activeRippleTargetId = activeRippleTarget?.effect.instanceId ?? null;
  const activeRipplePropsCount = activeRippleTarget?.effect.params.touchRipples?.length ?? 0;
  useEffect(() => {
    const live = liveRipplesRef.current;
    if (!live) return;
    if (!activeRippleTargetId || live.instanceId !== activeRippleTargetId) {
      if (!live.touchActive) {
        liveRipplesRef.current = null;
      }
    } else if (activeRipplePropsCount === 0 && !live.touchActive && live.ripples.length > 0) {
      liveRipplesRef.current = null;
      rippleClockUntilRef.current = 0;
      renderNowRef.current();
    }
  }, [activeRippleTargetId, activeRipplePropsCount]);

  // If user seeks manually while paused, switch from wall-clock live ripples to exact timeline evaluation
  useEffect(() => {
    if (!isPlaying && Math.abs(timelineTime - rippleBaseTimelineRef.current) > 0.04) {
      rippleClockUntilRef.current = 0;
    }
  }, [isPlaying, timelineTime]);

  // Zero-latency 60fps animation loop for expanding water ripples while paused
  useEffect(() => {
    if (isPlaying) {
      if (rippleAnimRafRef.current !== null) {
        window.cancelAnimationFrame(rippleAnimRafRef.current);
        rippleAnimRafRef.current = null;
      }
      return;
    }
    const now = performance.now();
    const shouldAnimate =
      Boolean(liveRipplesRef.current?.touchActive) || now < rippleClockUntilRef.current;
    if (!shouldAnimate) return;

    let cancelled = false;
    const step = () => {
      if (cancelled) return;
      const tNow = performance.now();
      const stillAlive =
        Boolean(liveRipplesRef.current?.touchActive) || tNow < rippleClockUntilRef.current;
      renderNowRef.current();
      if (stillAlive && !isPlaying) {
        rippleAnimRafRef.current = window.requestAnimationFrame(step);
      } else {
        rippleAnimRafRef.current = null;
      }
    };
    rippleAnimRafRef.current = window.requestAnimationFrame(step);
    return () => {
      cancelled = true;
      if (rippleAnimRafRef.current !== null) {
        window.cancelAnimationFrame(rippleAnimRafRef.current);
        rippleAnimRafRef.current = null;
      }
    };
  }, [isPlaying, rippleAnimVersion]);

  // Determine if the selected or previewed effect supports direct on-canvas dragging
  const activeGizmo =
    isRippleTouchActive
      ? null
      : previewAppliedDraft &&
        definitions.get(previewAppliedDraft.effectId)?.supportsPosition
      ? previewAppliedDraft
      : !isMediaSelected
      ? (() => {
          if (!selectedEffectObj || !selectedEffectObj.enabled) return null;
          const def = definitions.get(selectedEffectObj.effectId);
          return def?.supportsPosition ? selectedEffectObj : null;
        })()
      : null;

  const selectedEffectPositional = Boolean(
    selectedEffectObj &&
      !selectedEffectObj.locked &&
      definitions.get(selectedEffectObj.effectId)?.supportsPosition
  );
  const canFitMedia = isMediaSelected && !mediaTransform.locked;
  const canCenterSelected = canFitMedia || selectedEffectPositional;

  const handleCompFill = () => {
    if (!canFitMedia) return;
    setMediaFit('cover');
    onUpdateMediaTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 });
    setShowCompMenu(false);
  };

  const handleCompContain = () => {
    if (!canFitMedia) return;
    setMediaFit('contain');
    onUpdateMediaTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 });
    setShowCompMenu(false);
  };

  const handleCompCenter = () => {
    if (canFitMedia) {
      onUpdateMediaTransform({ x: 0, y: 0 });
    } else if (selectedEffectPositional && selectedEffectObj) {
      onUpdatePosition(selectedEffectObj.instanceId, 0, 0);
    }
    setShowCompMenu(false);
  };

  const handleCompReset = () => {
    if (canFitMedia) {
      onUpdateMediaTransform({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 });
    } else if (selectedEffectPositional && selectedEffectObj) {
      onUpdatePosition(selectedEffectObj.instanceId, 0, 0);
    }
    setShowCompMenu(false);
  };

  // Multi-touch & pointer handling on the full viewport container (Canvas Zoom/Pan + Layer Transform)
  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDraggingSplit || draggingGizmoId) return;
      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('[data-viewport-hud]')) return;

      const clickedStage = Boolean(stageRef.current?.contains(targetEl));

      const forceCanvasPan =
        e.button === 1 ||
        spaceDownRef.current ||
        !clickedStage ||
        (!isRippleTouchActive && (interactionMode === 'canvas' || mediaTransform.locked));

      const gestureTarget: 'canvas' | 'layer' | 'ripple' = forceCanvasPan
        ? 'canvas'
        : isRippleTouchActive && pointersRef.current.size === 0
        ? 'ripple'
        : 'layer';

      // Double-tap / double-click in canvas mode toggles Fit Screen <-> 200% zoom at tapped spot
      if (gestureTarget === 'canvas' && e.button === 0 && pointersRef.current.size === 0) {
        const now = Date.now();
        const dt = now - lastTapRef.current.time;
        const dist = Math.hypot(e.clientX - lastTapRef.current.x, e.clientY - lastTapRef.current.y);
        if (dt > 40 && dt < 280 && dist < 24) {
          lastTapRef.current = { time: 0, x: 0, y: 0 };
          if (viewZoomRef.current > 1.15) {
            handleFitScreen();
          } else {
            const rect = e.currentTarget.getBoundingClientRect();
            const cx = e.clientX - (rect.left + rect.width * 0.5);
            const cy = e.clientY - (rect.top + rect.height * 0.5);
            const nextZoom = 2;
            const prevZoom = viewZoomRef.current;
            const prevPan = viewPanRef.current;
            const ratio = nextZoom / Math.max(0.01, prevZoom);
            const nextPan = clampPan(
              cx - (cx - prevPan.x) * ratio,
              cy - (cy - prevPan.y) * ratio,
              nextZoom
            );
            viewZoomRef.current = nextZoom;
            viewPanRef.current = nextPan;
            setViewZoom(nextZoom);
            setViewPan(nextPan);
          }
          return;
        }
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer already captured/released
      }
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const vRect = e.currentTarget.getBoundingClientRect();
      const sRect = stageRef.current?.getBoundingClientRect();
      const cachedStageW = Math.max(1, sRect?.width ?? stageWidth * viewZoomRef.current);
      const cachedStageH = Math.max(1, sRect?.height ?? stageHeight * viewZoomRef.current);

      if (gestureTarget === 'ripple' && activeRippleTarget && sRect) {
        const u = Math.max(0, Math.min(1, (e.clientX - sRect.left) / Math.max(1, sRect.width)));
        const vTopDown = Math.max(0, Math.min(1, (e.clientY - sRect.top) / Math.max(1, sRect.height)));
        const v = 1 - vTopDown;
        const posX = Number(((u - 0.5) * 2).toFixed(4));
        const posY = Number(((0.5 - vTopDown) * 2).toFixed(4));
        const now = performance.now();

        const existingState =
          liveRipplesRef.current?.instanceId === activeRippleTarget.effect.instanceId
            ? liveRipplesRef.current
            : null;
        const baseList = existingState
          ? existingState.ripples
          : activeRippleTarget.effect.params.touchRipples ?? [];

        const activeWindowed = baseList
          .filter((r) => {
            if (!isPlaying && typeof r.birthWallMs === 'number') {
              return now - r.birthWallMs < 4800;
            }
            const age = timelineTime - r.birthTime;
            return age >= -0.05 && age < 4.8;
          })
          .slice(-11);

        const newPoint: TouchRipplePoint = {
          id: `tr-${now.toFixed(0)}-${Math.random().toString(36).slice(2, 6)}`,
          x: u,
          y: v,
          birthTime: timelineTime,
          birthWallMs: now,
          strength: 1.05,
        };

        liveRipplesRef.current = {
          instanceId: activeRippleTarget.effect.instanceId,
          isPreview: activeRippleTarget.isPreview,
          ripples: [...activeWindowed, newPoint],
          touchPos: { x: u, y: v },
          touchActive: true,
          lastSpawnUv: { x: u, y: v },
          lastSpawnWallMs: now,
          strokeStartWallMs: now,
          strokeBaseTimeline: timelineTime,
          posX,
          posY,
        };
        rippleBaseTimelineRef.current = timelineTime;
        rippleClockUntilRef.current = now + 5000;
        gestureRef.current = {
          target: 'ripple',
          type: 'single',
          startX: e.clientX,
          startY: e.clientY,
          origX: 0,
          origY: 0,
          startDist: 1,
          startAngle: 0,
          origScaleX: 1,
          origScaleY: 1,
          origRot: 0,
          origViewZoom: viewZoomRef.current,
          origViewPanX: viewPanRef.current.x,
          origViewPanY: viewPanRef.current.y,
          stageW: cachedStageW,
          stageH: cachedStageH,
          vLeft: vRect.left,
          vTop: vRect.top,
          vWidth: Math.max(1, vRect.width),
          vHeight: Math.max(1, vRect.height),
        };
        renderNowRef.current();
        setRippleAnimVersion((n) => (n + 1) % 10000);
        return;
      }

      const activeLive = liveTransformRef.current;
      const resolved = activeLive
        ? {
            x: activeLive.x,
            y: activeLive.y,
            scaleX: activeLive.scaleX,
            scaleY: activeLive.scaleY,
            rotation: activeLive.rotation,
            opacity: activeLive.opacity,
            blur: activeLive.blur,
            glow: activeLive.glow,
            glowColor: activeLive.glowColor,
          }
        : resolveMediaTransformAtTime(mediaTransform, timelineTime);
      const pts = Array.from(pointersRef.current.values());

      if (pts.length === 1) {
        gestureRef.current = {
          target: gestureTarget,
          type: 'single',
          startX: pts[0].x,
          startY: pts[0].y,
          origX: resolved.x,
          origY: resolved.y,
          startDist: 1,
          startAngle: 0,
          origScaleX: resolved.scaleX,
          origScaleY: resolved.scaleY,
          origRot: resolved.rotation,
          origViewZoom: viewZoomRef.current,
          origViewPanX: viewPanRef.current.x,
          origViewPanY: viewPanRef.current.y,
          stageW: cachedStageW,
          stageH: cachedStageH,
          vLeft: vRect.left,
          vTop: vRect.top,
          vWidth: Math.max(1, vRect.width),
          vHeight: Math.max(1, vRect.height),
        };
        if (gestureTarget === 'canvas') {
          setIsPanningCanvas(true);
        } else {
          if (!isMediaSelected) onSelectMediaLayer();
          liveTransformRef.current = {
            ...mediaTransform,
            x: resolved.x,
            y: resolved.y,
            scaleX: resolved.scaleX,
            scaleY: resolved.scaleY,
            rotation: resolved.rotation,
            opacity: resolved.opacity,
            blur: resolved.blur,
            glow: resolved.glow,
            glowColor: resolved.glowColor,
            keyframes: {},
          };
          livePatchRef.current = null;
        }
      } else if (pts.length >= 2) {
        if (liveRipplesRef.current?.touchActive) {
          liveRipplesRef.current.touchActive = false;
        }
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const prevTarget = gestureRef.current?.target;
        const activeTarget: 'canvas' | 'layer' =
          prevTarget === 'ripple' || !prevTarget
            ? 'canvas'
            : prevTarget;
        gestureRef.current = {
          target: activeTarget,
          type: 'pinch',
          startX: (pts[0].x + pts[1].x) * 0.5,
          startY: (pts[0].y + pts[1].y) * 0.5,
          origX: resolved.x,
          origY: resolved.y,
          startDist: Math.max(10, Math.hypot(dx, dy)),
          startAngle: (Math.atan2(dy, dx) * 180) / Math.PI,
          origScaleX: resolved.scaleX,
          origScaleY: resolved.scaleY,
          origRot: resolved.rotation,
          origViewZoom: viewZoomRef.current,
          origViewPanX: viewPanRef.current.x,
          origViewPanY: viewPanRef.current.y,
          stageW: cachedStageW,
          stageH: cachedStageH,
          vLeft: vRect.left,
          vTop: vRect.top,
          vWidth: Math.max(1, vRect.width),
          vHeight: Math.max(1, vRect.height),
        };
        if (activeTarget === 'layer' && !liveTransformRef.current) {
          liveTransformRef.current = {
            ...mediaTransform,
            x: resolved.x,
            y: resolved.y,
            scaleX: resolved.scaleX,
            scaleY: resolved.scaleY,
            rotation: resolved.rotation,
            opacity: resolved.opacity,
            blur: resolved.blur,
            glow: resolved.glow,
            glowColor: resolved.glowColor,
            keyframes: {},
          };
        }
      }
    },
    [
      activeRippleTarget,
      clampPan,
      draggingGizmoId,
      handleFitScreen,
      interactionMode,
      isDraggingSplit,
      isMediaSelected,
      isPlaying,
      isRippleTouchActive,
      mediaTransform,
      onSelectMediaLayer,
      stageHeight,
      stageWidth,
      timelineTime,
    ]
  );

  const handleViewportPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDraggingSplit && stageRef.current) {
        const sRect = stageRef.current.getBoundingClientRect();
        const nx = Math.max(0, Math.min(1, (e.clientX - sRect.left) / Math.max(1, sRect.width)));
        setSplitX(nx);
        return;
      }
      if (draggingGizmoId && !previewAppliedDraft && stageRef.current) {
        const sRect = stageRef.current.getBoundingClientRect();
        const nx = Math.max(0, Math.min(1, (e.clientX - sRect.left) / Math.max(1, sRect.width)));
        const ny = Math.max(0, Math.min(1, (e.clientY - sRect.top) / Math.max(1, sRect.height)));
        const px = (nx - 0.5) * 2;
        const py = (0.5 - ny) * 2;
        onUpdatePosition(draggingGizmoId, Number(px.toFixed(3)), Number(py.toFixed(3)));
        return;
      }

      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = gestureRef.current;
      if (!g) return;

      const pts = Array.from(pointersRef.current.values());

      if (g.target === 'ripple') {
        const live = liveRipplesRef.current;
        if (!live || !stageRef.current || pts.length !== 1) return;
        const sRect = stageRef.current.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (pts[0].x - sRect.left) / Math.max(1, sRect.width)));
        const vTopDown = Math.max(0, Math.min(1, (pts[0].y - sRect.top) / Math.max(1, sRect.height)));
        const v = 1 - vTopDown;
        const posX = Number(((u - 0.5) * 2).toFixed(4));
        const posY = Number(((0.5 - vTopDown) * 2).toFixed(4));
        const now = performance.now();

        live.touchPos = { x: u, y: v };
        live.touchActive = true;
        live.posX = posX;
        live.posY = posY;

        const aspect = sRect.width / Math.max(1, sRect.height);
        const last = live.lastSpawnUv;
        const dist = last ? Math.hypot((u - last.x) * aspect, v - last.y) : 1;

        if (dist >= 0.032 || (now - live.lastSpawnWallMs >= 40 && dist >= 0.01)) {
          const birthTime = isPlaying
            ? timelineTime
            : Math.min(
                Math.max(0, duration - 0.05),
                Math.max(0, live.strokeBaseTimeline + (now - live.strokeStartWallMs) / 1000)
              );
          const nextPt: TouchRipplePoint = {
            id: `tr-${now.toFixed(0)}-${Math.random().toString(36).slice(2, 6)}`,
            x: u,
            y: v,
            birthTime,
            birthWallMs: now,
            strength: Math.min(1.25, 0.78 + dist * 3.2),
          };
          live.ripples = [...live.ripples.slice(-11), nextPt];
          live.lastSpawnUv = { x: u, y: v };
          live.lastSpawnWallMs = now;
        }

        rippleClockUntilRef.current = now + 5000;
        scheduleLiveRender();
        return;
      }

      if (g.target === 'canvas') {
        if (g.type === 'single' && pts.length === 1) {
          const dx = pts[0].x - g.startX;
          const dy = pts[0].y - g.startY;
          viewPanRef.current = clampPan(
            g.origViewPanX + dx,
            g.origViewPanY + dy,
            viewZoomRef.current
          );
          scheduleCanvasTransform();
        } else if (pts.length >= 2) {
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          const dist = Math.max(10, Math.hypot(dx, dy));
          const midX = (pts[0].x + pts[1].x) * 0.5;
          const midY = (pts[0].y + pts[1].y) * 0.5;

          const scaleFactor = dist / Math.max(10, g.startDist);
          const nextZoom = clampZoom(g.origViewZoom * scaleFactor);
          const ratio = nextZoom / Math.max(0.01, g.origViewZoom);

          const startLocalX = g.startX - (g.vLeft + g.vWidth * 0.5);
          const startLocalY = g.startY - (g.vTop + g.vHeight * 0.5);
          const midLocalX = midX - (g.vLeft + g.vWidth * 0.5);
          const midLocalY = midY - (g.vTop + g.vHeight * 0.5);

          viewZoomRef.current = nextZoom;
          viewPanRef.current = clampPan(
            midLocalX - (startLocalX - g.origViewPanX) * ratio,
            midLocalY - (startLocalY - g.origViewPanY) * ratio,
            nextZoom
          );
          scheduleCanvasTransform();
        }
        return;
      }

      // Layer transform mode — zero React re-renders during drag/pinch/rotate!
      if (mediaTransform.locked || !liveTransformRef.current) return;

      if (g.type === 'single' && pts.length === 1) {
        const dxNorm = ((pts[0].x - g.startX) / g.stageW) * 2;
        const dyNorm = -((pts[0].y - g.startY) / g.stageH) * 2;
        const nextX = Math.max(-1.5, Math.min(1.5, Number((g.origX + dxNorm).toFixed(4))));
        const nextY = Math.max(-1.5, Math.min(1.5, Number((g.origY + dyNorm).toFixed(4))));
        liveTransformRef.current.x = nextX;
        liveTransformRef.current.y = nextY;
        livePatchRef.current = { x: nextX, y: nextY };
        scheduleLiveRender();
      } else if (pts.length >= 2) {
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const dist = Math.max(10, Math.hypot(dx, dy));
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;

        const scaleFactor = dist / Math.max(10, g.startDist);
        const angleDelta = angle - g.startAngle;
        const dxNorm = ((midX - g.startX) / g.stageW) * 2;
        const dyNorm = -((midY - g.startY) / g.stageH) * 2;

        const nextX = Math.max(-1.5, Math.min(1.5, Number((g.origX + dxNorm).toFixed(4))));
        const nextY = Math.max(-1.5, Math.min(1.5, Number((g.origY + dyNorm).toFixed(4))));
        const nextSX = Math.max(0.1, Math.min(4, Number((g.origScaleX * scaleFactor).toFixed(4))));
        const nextSY = Math.max(0.1, Math.min(4, Number((g.origScaleY * scaleFactor).toFixed(4))));
        const nextRot = Number(normalizeAngle360(g.origRot + angleDelta).toFixed(2));

        liveTransformRef.current.x = nextX;
        liveTransformRef.current.y = nextY;
        liveTransformRef.current.scaleX = nextSX;
        liveTransformRef.current.scaleY = nextSY;
        liveTransformRef.current.rotation = nextRot;
        livePatchRef.current = {
          x: nextX,
          y: nextY,
          scaleX: nextSX,
          scaleY: nextSY,
          rotation: nextRot,
        };
        scheduleLiveRender();
      }
    },
    [
      clampPan,
      clampZoom,
      draggingGizmoId,
      duration,
      isDraggingSplit,
      isPlaying,
      mediaTransform.locked,
      onUpdatePosition,
      previewAppliedDraft,
      scheduleCanvasTransform,
      scheduleLiveRender,
      timelineTime,
    ]
  );

  const handleViewportPointerUp = useCallback(
    (e?: React.PointerEvent<HTMLDivElement>) => {
      if (e) {
        pointersRef.current.delete(e.pointerId);
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore
        }
      } else {
        pointersRef.current.clear();
      }

      if (pointersRef.current.size === 0) {
        setIsDraggingSplit(false);
        setDraggingGizmoId(null);
        setIsPanningCanvas(false);
        const endedTarget = gestureRef.current?.target;
        gestureRef.current = null;

        if (endedTarget === 'ripple') {
          const live = liveRipplesRef.current;
          if (live) {
            live.touchActive = false;
            rippleClockUntilRef.current = performance.now() + 5000;
            onUpdateTouchRipples?.(
              live.instanceId,
              [...live.ripples],
              live.posX,
              live.posY,
              live.isPreview
            );
          }
          setRippleAnimVersion((n) => (n + 1) % 10000);
          return;
        }

        if (endedTarget === 'canvas') {
          if (canvasRafRef.current !== null) {
            window.cancelAnimationFrame(canvasRafRef.current);
            canvasRafRef.current = null;
          }
          setViewZoom(viewZoomRef.current);
          setViewPan({ x: viewPanRef.current.x, y: viewPanRef.current.y });
        }

        if (dragRafRef.current !== null) {
          window.cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        const pendingPatch = livePatchRef.current;
        if (pendingPatch) {
          renderNowRef.current();
          liveTransformRef.current = null;
          livePatchRef.current = null;
          onUpdateMediaTransform(pendingPatch);
        } else {
          liveTransformRef.current = null;
        }
      } else if (pointersRef.current.size === 1) {
        const remaining = Array.from(pointersRef.current.values())[0];
        const prev = gestureRef.current;
        const prevTarget: 'canvas' | 'layer' =
          prev?.target === 'layer' ? 'layer' : 'canvas';
        const activeLive = liveTransformRef.current;
        const resolved = activeLive
          ? {
              x: activeLive.x,
              y: activeLive.y,
              scaleX: activeLive.scaleX,
              scaleY: activeLive.scaleY,
              rotation: activeLive.rotation,
            }
          : resolveMediaTransformAtTime(mediaTransform, timelineTime);
        gestureRef.current = {
          target: prevTarget,
          type: 'single',
          startX: remaining.x,
          startY: remaining.y,
          origX: resolved.x,
          origY: resolved.y,
          startDist: 1,
          startAngle: 0,
          origScaleX: resolved.scaleX,
          origScaleY: resolved.scaleY,
          origRot: resolved.rotation,
          origViewZoom: viewZoomRef.current,
          origViewPanX: viewPanRef.current.x,
          origViewPanY: viewPanRef.current.y,
          stageW: prev?.stageW ?? Math.max(1, stageWidth * viewZoomRef.current),
          stageH: prev?.stageH ?? Math.max(1, stageHeight * viewZoomRef.current),
          vLeft: prev?.vLeft ?? 0,
          vTop: prev?.vTop ?? 0,
          vWidth: prev?.vWidth ?? Math.max(1, containerSize.width),
          vHeight: prev?.vHeight ?? Math.max(1, containerSize.height),
        };
      }
    },
    [containerSize.height, containerSize.width, mediaTransform, onUpdateMediaTransform, onUpdateTouchRipples, stageHeight, stageWidth, timelineTime]
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileDrop(file);
  };

  return (
    <section
      className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#090a0d] relative"
      onDragOver={handleDragOver}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Hidden video decoder element */}
      <video
        ref={videoRef}
        className="hidden"
        playsInline
        muted={Boolean(mediaTransform.audioMuted || mediaTransform.audioRemoved)}
        crossOrigin="anonymous"
      />

      {/* Top viewport toolbar */}
      <div className="relative h-9 shrink-0 px-2 sm:px-3 flex items-center justify-between gap-2 border-b border-[#1c202b] bg-[#0b0d12]">
        <div className="flex items-center gap-2 text-[11px] text-[#8b93a7] min-w-0 shrink">
          <span className="hidden sm:inline font-medium text-[#d8dee9] truncate max-w-[140px]">
            {media.name}
          </span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="font-mono-tabular whitespace-nowrap text-[10px] sm:text-[11px]" dir="ltr">
            {dims.w}×{dims.h}
          </span>
        </div>

        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-0.5 p-0.5 bg-[#13161e] border border-[#232732] rounded shrink-0" dir="ltr">
            {PRESET_RATIOS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  onChangeAspectRatio(r);
                  setShowCustomPopover(false);
                }}
                className={`px-1.5 sm:px-2 py-0.5 text-[10px] font-mono-tabular rounded transition-colors cursor-pointer whitespace-nowrap ${
                  aspectRatio === r
                    ? 'bg-[#252a37] text-[#f2f4f8]'
                    : 'text-[#7d869c] hover:text-[#cbd5e1]'
                }`}
              >
                {r}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCustomPopover((v) => !v)}
              title="تحديد عرض وارتفاع مخصص للوحة"
              className={`px-1.5 sm:px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                aspectRatio === 'custom' || showCustomPopover
                  ? 'bg-[#252a37] text-[#f2f4f8]'
                  : 'text-[#7d869c] hover:text-[#cbd5e1]'
              }`}
            >
              مخصص
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMediaFit((m) => (m === 'cover' ? 'contain' : 'cover'))}
            title={
              mediaFit === 'cover'
                ? 'ملء اللوحة بالكامل (اضغط لعرض الإطار كاملاً)'
                : 'عرض الإطار كاملاً (اضغط لملء اللوحة)'
            }
            className={`px-2 py-1 text-[10px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mediaFit === 'cover'
                ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                : 'bg-[#13161e] border-[#232732] text-[#8b93a7] hover:text-[#f2f4f8]'
            }`}
          >
            {mediaFit === 'cover' ? 'ملء' : 'ملاءمة الإطار'}
          </button>

          <button
            type="button"
            onClick={() => setShowSplit((v) => !v)}
            title="مقارنة قبل وبعد"
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showSplit
                ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                : 'bg-[#13161e] border-[#232732] text-[#8b93a7] hover:text-[#f2f4f8]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">مقارنة</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="إظهار / إخفاء شبكة التوزيع"
            aria-label="إظهار شبكة التوزيع"
            className={`p-1 rounded border transition-colors shrink-0 cursor-pointer ${
              showGrid
                ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                : 'bg-[#13161e] border-[#232732] text-[#8b93a7] hover:text-[#f2f4f8]'
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Custom dimensions popover */}
        {showCustomPopover && (
          <form
            ref={customPopoverRef}
            onSubmit={handleApplyCustomDims}
            className="absolute top-10 start-2 sm:start-3 z-30 w-60 p-3 bg-[#11141c] border border-[#2c3344] rounded-md shadow-[0_16px_40px_rgba(0,0,0,0.65)] space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#f2f4f8]">
                حجم لوحة مخصص
              </span>
              <button
                type="button"
                onClick={() => setShowCustomPopover(false)}
                className="p-0.5 text-[#7d869c] hover:text-[#f2f4f8] cursor-pointer"
                aria-label="إغلاق الحجم المخصص"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[10px] text-[#8b93a7]">العرض (px)</span>
                <input
                  type="number"
                  min={256}
                  max={2160}
                  step={1}
                  value={draftW}
                  dir="ltr"
                  onChange={(e) => setDraftW(e.target.value)}
                  className="w-full h-8 px-2 text-xs font-mono-tabular bg-[#151821] border border-[#232732] rounded text-[#f2f4f8] focus:outline-none focus:border-[#3b82f6]"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] text-[#8b93a7]">الارتفاع (px)</span>
                <input
                  type="number"
                  min={256}
                  max={2160}
                  step={1}
                  value={draftH}
                  dir="ltr"
                  onChange={(e) => setDraftH(e.target.value)}
                  className="w-full h-8 px-2 text-xs font-mono-tabular bg-[#151821] border border-[#232732] rounded text-[#f2f4f8] focus:outline-none focus:border-[#3b82f6]"
                />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-[#64748b] font-mono-tabular" dir="ltr">
                256–2160 px
              </span>
              <button
                type="submit"
                className="px-3 py-1.5 text-[11px] font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] rounded transition-colors cursor-pointer"
              >
                تطبيق
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Live Preview Banner when previewing an unapplied effect */}
      {previewEffect && (
        <div className="shrink-0 px-3 py-1.5 bg-[#122038] border-b border-[#25447a] flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2 text-xs">
            <span className="text-[#93c5fd] font-medium whitespace-nowrap">
              معاينة
            </span>
            <span className="text-[#f2f4f8] font-semibold truncate">
              {previewEffect.name}
            </span>
            <span className="hidden md:inline text-[#8eaad6] text-[11px] truncate">
              {previewEffect.description}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCancelPreview}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#cbd5e1] bg-[#1a2438] hover:bg-[#24324d] rounded transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>إلغاء</span>
            </button>
            <button
              type="button"
              onClick={onApplyPreview}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] rounded transition-colors cursor-pointer"
            >
              <Check className="w-3 h-3" />
              <span>تطبيق التأثير</span>
            </button>
          </div>
        </div>
      )}

      {/* GPU Canvas Stage — full edge-to-edge preview; kept LTR so WebGL split wipe, gizmo & gesture coordinates stay exact */}
      <div
        ref={containerRef}
        dir="ltr"
        className={`flex-1 min-h-0 flex items-center justify-center p-0 overflow-hidden relative touch-none select-none ${
          interactionMode === 'canvas'
            ? isPanningCanvas
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
      >
        {webglError ? (
          <div className="p-6 text-center bg-[#13161e] border border-[#2c3140] rounded-lg max-w-sm" dir="rtl">
            <p className="text-sm font-medium text-[#f2f4f8]">
              تسريع GPU غير متاح
            </p>
            <p className="text-xs text-[#8b93a7] mt-1">{webglError}</p>
          </div>
        ) : (
          <div
            ref={stageRef}
            className={`relative shrink-0 ${
              hasMaskingActive ? 'checkerboard-bg' : 'bg-black'
            } ring-1 ring-[#1e2330] overflow-hidden select-none touch-none will-change-transform ${
              isRippleTouchActive
                ? 'cursor-crosshair'
                : interactionMode === 'layer' && isMediaSelected && !mediaTransform.locked
                ? 'cursor-move'
                : ''
            }`}
            style={{
              ...(stageWidth > 0 && stageHeight > 0
                ? {
                    width: `${stageWidth}px`,
                    height: `${stageHeight}px`,
                    aspectRatio: `${dims.w} / ${dims.h}`,
                  }
                : {
                    aspectRatio: `${dims.w} / ${dims.h}`,
                    maxWidth: '100%',
                    maxHeight: '100%',
                  }),
              transform: `translate3d(${viewPan.x}px, ${viewPan.y}px, 0) scale(${viewZoom})`,
              transformOrigin: 'center center',
            }}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-full block"
              width={dims.w}
              height={dims.h}
            />

            {/* Safe-area rule-of-thirds overlay */}
            {showPreviewControls && showGrid && (
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
                <div className="absolute inset-[10%] border border-dashed border-white/25" />
              </div>
            )}

            {/* Draggable position gizmo for active positional effect */}
            {showPreviewControls && activeGizmo && (
              <button
                type="button"
                data-viewport-hud
                aria-label={`تحريك موضع ${activeGizmo.name}`}
                title="اسحب لتحريك الموضع"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (!previewAppliedDraft && !activeGizmo.locked) {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDraggingGizmoId(activeGizmo.instanceId);
                  }
                }}
                style={{
                  left: `${(activeGizmo.params.posX * 0.5 + 0.5) * 100}%`,
                  top: `${(0.5 - activeGizmo.params.posY * 0.5) * 100}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-[#f59e0b] bg-[#f59e0b]/20 ring-4 ring-[#f59e0b]/25 cursor-move"
              >
                <span className="w-2 h-2 rounded-full bg-[#f59e0b] block m-auto" />
              </button>
            )}

            {/* Before / After split divider */}
            {showPreviewControls && showSplit && (
              <>
                <div
                  className="pointer-events-none absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-medium bg-[#090a0d]/75 text-[#e2e8f0] rounded"
                  dir="rtl"
                >
                  الأصلي
                </div>
                <div
                  className={`pointer-events-none absolute top-2 px-1.5 py-0.5 text-[10px] font-medium bg-[#090a0d]/75 text-[#93c5fd] rounded ${
                    showPreviewControls ? 'right-9' : 'right-2'
                  }`}
                  dir="rtl"
                >
                  المعدّل
                </div>
                <div
                  style={{ left: `${splitX * 100}%` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setIsDraggingSplit(true);
                  }}
                  className="absolute inset-y-0 -translate-x-1/2 w-5 flex items-center justify-center cursor-ew-resize group"
                >
                  <div className="h-full w-[1.5px] bg-white/90 shadow" />
                  <div className="absolute w-6 h-6 rounded-full bg-[#f2f4f8] text-[#090a0d] flex items-center justify-center shadow-lg">
                    <Columns2 className="w-3.5 h-3.5" />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Top-Right Three-Dot Composition Options Menu (⋮) */}
        {!webglError && showPreviewControls && (
          <div
            ref={compMenuRef}
            data-viewport-hud
            dir="rtl"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-1.5 right-1.5 z-30"
          >
            <button
              type="button"
              onClick={() => setShowCompMenu((v) => !v)}
              title="خيارات حجم وموضع الطبقة"
              aria-label="خيارات حجم وموضع الطبقة"
              aria-expanded={showCompMenu}
              className={`relative w-6 h-6 flex items-center justify-center rounded border backdrop-blur-sm transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1.5 ${
                showCompMenu
                  ? 'bg-[#1d283d]/90 border-[#3b82f6] text-[#93c5fd]'
                  : 'bg-[#0b0d12]/72 border-[#2b3345]/80 text-[#cbd5e1] hover:text-white hover:border-[#3b82f6]/70'
              }`}
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
            {showCompMenu && (
              <div className="absolute top-8 right-0 w-48 py-1 rounded-md bg-[#0f1219]/96 backdrop-blur-md border border-[#2c3344] shadow-[0_12px_32px_rgba(0,0,0,0.65)] text-right">
                <button
                  type="button"
                  onClick={handleCompFill}
                  disabled={!canFitMedia}
                  className="w-full px-3 py-2 text-[11px] font-medium text-[#e2e8f0] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                >
                  املأ منطقة التكوين
                </button>
                <button
                  type="button"
                  onClick={handleCompContain}
                  disabled={!canFitMedia}
                  className="w-full px-3 py-2 text-[11px] font-medium text-[#e2e8f0] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                >
                  احتواء داخل منطقة التكوين
                </button>
                <div className="my-1 h-px bg-[#232938]" />
                <button
                  type="button"
                  onClick={handleCompCenter}
                  disabled={!canCenterSelected}
                  className="w-full px-3 py-2 text-[11px] font-medium text-[#e2e8f0] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                >
                  توسيط الصورة
                </button>
                <button
                  type="button"
                  onClick={handleCompReset}
                  disabled={!canCenterSelected}
                  className="w-full px-3 py-2 text-[11px] font-medium text-[#93c5fd] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                >
                  إعادة ضبط الحجم والموضع
                </button>
              </div>
            )}
          </div>
        )}

        {/* Bottom-Left: Compact Show/Hide Toggle + Direct Layer/Canvas Mode Icon */}
        {!webglError && (
          <div
            data-viewport-hud
            dir="rtl"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-1.5 left-1.5 z-20 flex items-center gap-1"
          >
            <button
              type="button"
              onClick={() => {
                setShowPreviewControls((v) => {
                  if (v) setShowCompMenu(false);
                  return !v;
                });
              }}
              title={showPreviewControls ? 'إخفاء أدوات المعاينة' : 'إظهار أدوات المعاينة'}
              aria-label={showPreviewControls ? 'إخفاء أدوات المعاينة' : 'إظهار أدوات المعاينة'}
              className={`relative flex items-center gap-1 h-[24px] px-1.5 rounded border backdrop-blur-sm text-[10px] font-medium transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1 ${
                showPreviewControls
                  ? 'bg-[#0b0d12]/72 border-[#2b3345]/80 text-[#cbd5e1] hover:text-white'
                  : 'bg-[#0b0d12]/72 border-[#3b82f6]/75 text-[#93c5fd]'
              }`}
            >
              {showPreviewControls ? (
                <EyeOff className="w-3 h-3 shrink-0" />
              ) : (
                <>
                  <Eye className="w-3 h-3 shrink-0" />
                  <span className="text-[10px]">إظهار</span>
                </>
              )}
            </button>

            {showPreviewControls && activeRippleTarget && (
              <button
                type="button"
                onClick={() => {
                  onChangeRippleTouchEnabled?.(!rippleTouchEnabled);
                }}
                title={
                  rippleTouchEnabled
                    ? 'وضع لمس التموج مفعّل — المس واسحب لإنشاء التموجات (اضغط للتبديل لتحريك الصورة)'
                    : 'اضغط لتفعيل لمس التموج بإصبعك على الصورة'
                }
                aria-label="وضع لمس التموج"
                className={`relative flex items-center gap-1 h-[24px] px-1.5 rounded border backdrop-blur-sm text-[10px] font-medium transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1 ${
                  rippleTouchEnabled
                    ? 'bg-[#0e2a47]/90 border-[#38bdf8] text-[#7dd3fc]'
                    : 'bg-[#0b0d12]/72 border-[#2b3345]/80 text-[#cbd5e1] hover:text-white'
                }`}
              >
                <Waves className="w-3 h-3 shrink-0" />
                <span>لمس التموج</span>
              </button>
            )}

            {showPreviewControls && (
              <button
                type="button"
                onClick={() => {
                  if (rippleTouchEnabled && activeRippleTarget) {
                    onChangeRippleTouchEnabled?.(false);
                    setInteractionMode('layer');
                    onSelectMediaLayer();
                    return;
                  }
                  setInteractionMode((m) => {
                    const next = m === 'layer' ? 'canvas' : 'layer';
                    if (next === 'layer') onSelectMediaLayer();
                    return next;
                  });
                }}
                title={
                  interactionMode === 'layer'
                    ? 'وضع تحريك الصورة مباشرة (اضغط للتبديل لتحريك اللوحة)'
                    : 'وضع تحريك اللوحة (اضغط للتبديل لتحريك الصورة)'
                }
                aria-label={interactionMode === 'layer' ? 'تحريك الصورة' : 'تحريك اللوحة'}
                className={`relative w-[24px] h-[24px] flex items-center justify-center rounded border backdrop-blur-sm transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1 ${
                  !isRippleTouchActive && interactionMode === 'layer'
                    ? 'bg-[#1d283d]/85 border-[#3b82f6]/80 text-[#93c5fd]'
                    : 'bg-[#0b0d12]/72 border-[#2b3345]/80 text-[#cbd5e1] hover:text-white'
                }`}
              >
                {interactionMode === 'layer' ? (
                  <Move className="w-3 h-3" />
                ) : (
                  <Hand className="w-3 h-3" />
                )}
              </button>
            )}
          </div>
        )}

        {/* Bottom-Right: Ultra-Compact Zoom Controls (- / % / + / Fit) */}
        {!webglError && showPreviewControls && (
          <div
            data-viewport-hud
            dir="ltr"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-1.5 right-1.5 z-20 flex items-center gap-0.5 p-0.5 rounded bg-[#0b0d12]/72 backdrop-blur-sm border border-[#2b3345]/80 shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
          >
            <button
              type="button"
              onClick={() => handleZoomByStep(-0.25)}
              disabled={viewZoom <= 0.5}
              title="تصغير (-)"
              aria-label="تصغير"
              className="relative w-[20px] h-[20px] flex items-center justify-center text-[#d8dee9] hover:text-white hover:bg-[#1f2636] rounded-[3px] disabled:opacity-30 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={handleFitScreen}
              title="إعادة التكبير لملاءمة الشاشة (0)"
              className="relative min-w-[28px] h-[20px] px-0.5 text-[9px] font-mono-tabular text-[#e2e8f0] hover:text-white rounded-[3px] hover:bg-[#1f2636] transition-colors cursor-pointer text-center after:content-[''] after:absolute after:-inset-y-2 after:inset-x-0"
            >
              {Math.round(viewZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => handleZoomByStep(0.25)}
              disabled={viewZoom >= 6}
              title="تكبير (+)"
              aria-label="تكبير"
              className="relative w-[20px] h-[20px] flex items-center justify-center text-[#d8dee9] hover:text-white hover:bg-[#1f2636] rounded-[3px] disabled:opacity-30 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={handleFitScreen}
              title="ملاءمة الشاشة (0)"
              aria-label="ملاءمة الشاشة"
              className={`relative w-[20px] h-[20px] flex items-center justify-center rounded-[3px] transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5 ${
                viewZoom !== 1 || Math.abs(viewPan.x) > 1 || Math.abs(viewPan.y) > 1
                  ? 'bg-[#1d283d] text-[#93c5fd] hover:bg-[#24324d]'
                  : 'text-[#cbd5e1] hover:text-white hover:bg-[#1f2636]'
              }`}
            >
              <Maximize2 className="w-2.5 h-2.5" />
            </button>
          </div>
        )}

        {/* Drag & drop overlay */}
        {isDragOver && (
          <div dir="rtl" className="absolute inset-3 border-2 border-dashed border-[#3b82f6] bg-[#0f172a]/85 rounded-lg flex flex-col items-center justify-center pointer-events-none z-20">
            <Upload className="w-8 h-8 text-[#60a5fa] mb-2" />
            <p className="text-sm font-semibold text-[#f2f4f8]">
              أفلت الصورة أو الفيديو للاستيراد
            </p>
            <p className="text-xs text-[#94a3b8] mt-1" dir="ltr">
              JPG, PNG, WebP, MP4, WebM, MOV
            </p>
          </div>
        )}
      </div>

      {/* Transport bar */}
      <div className="h-10 sm:h-11 shrink-0 px-2.5 sm:px-3 flex items-center justify-between gap-2 sm:gap-4 border-t border-[#1c202b] bg-[#0d0f14] select-none">
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0" dir="ltr">
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, Number((timelineTime - 1 / 30).toFixed(3))))}
            aria-label="الإطار السابق"
            title="الإطار السابق (←)"
            className="w-8 h-8 flex items-center justify-center rounded text-[#9aa3b8] hover:text-[#f2f4f8] hover:bg-[#191d26] transition-colors cursor-pointer shrink-0"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            title="تشغيل / إيقاف مؤقت (Space)"
            className="w-8 h-8 rounded-md bg-[#f2f4f8] text-[#090a0d] hover:bg-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onStop}
            aria-label="إيقاف والعودة للبداية"
            title="إيقاف"
            className="hidden sm:flex w-8 h-8 items-center justify-center rounded text-[#9aa3b8] hover:text-[#f2f4f8] hover:bg-[#191d26] transition-colors cursor-pointer shrink-0"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => onSeek(Math.min(duration, Number((timelineTime + 1 / 30).toFixed(3))))}
            aria-label="الإطار التالي"
            title="الإطار التالي (→)"
            className="w-8 h-8 flex items-center justify-center rounded text-[#9aa3b8] hover:text-[#f2f4f8] hover:bg-[#191d26] transition-colors cursor-pointer shrink-0"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <div className="ml-1 sm:ml-2 flex items-center gap-1 font-mono-tabular text-[11px] sm:text-xs whitespace-nowrap">
            <span className="text-[#f2f4f8] font-medium">
              {formatTimecode(timelineTime)}
            </span>
            <span className="text-[#60a5fa] text-[10px]">
              F{Math.round(timelineTime * 30)}
            </span>
            <span className="hidden sm:inline text-[#565f73]">/</span>
            <span className="hidden sm:inline text-[#7d869c]">
              {formatTimecode(duration)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1 text-[11px] text-[#7d869c]">
            <span>{projectMode === 'photo' ? 'وضع الصور' : 'وضع الفيديو'}</span>
          </div>

          <select
            aria-label="سرعة التشغيل"
            dir="ltr"
            value={playbackSpeed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="h-7 px-2 text-[11px] font-mono-tabular bg-[#151821] border border-[#232732] rounded text-[#cbd5e1] focus:outline-none focus:border-[#3b82f6] cursor-pointer"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1.0x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2.0x</option>
          </select>

          <button
            type="button"
            onClick={onToggleLoop}
            title="تكرار التشغيل"
            aria-label="تكرار التشغيل"
            className={`p-1.5 rounded border transition-colors cursor-pointer ${
              loop
                ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                : 'bg-[#151821] border-[#232732] text-[#7d869c] hover:text-[#cbd5e1]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};
