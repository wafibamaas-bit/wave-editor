import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Diamond,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Hand,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minus,
  MoreVertical,
  Move,
  Pause,
  Play,
  Plus,
  RotateCw,
  Shapes,
  Trash2,
  Type,
  Unlink2,
  Unlock,
  X,
} from 'lucide-react';
import { evaluateKeyframes, formatTimecode, normalizeAngle360 } from '../engine/keyframes';
import {
  AspectRatioOption,
  DesignAnimatableKey,
  DesignLayer,
  DesignProject,
  DesignShapeKind,
  EasingType,
  Keyframe,
  MediaAsset,
} from '../types/editor';

const RATIO_DIMS: Record<AspectRatioOption, { w: number; h: number }> = {
  '1:1': { w: 1080, h: 1080 },
  '9:16': { w: 720, h: 1280 },
  '16:9': { w: 1280, h: 720 },
  '4:5': { w: 800, h: 1000 },
  '3:4': { w: 900, h: 1200 },
  custom: { w: 1080, h: 1080 },
};

const FONT_OPTIONS = [
  { value: '"IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif', label: 'عربي حديث' },
  { value: '"Bricolage Grotesque", "IBM Plex Sans Arabic", sans-serif', label: 'عرض عريض' },
  { value: '"JetBrains Mono", monospace', label: 'أحادي العرض' },
  { value: 'Georgia, serif', label: 'تحريري كلاسيكي' },
];

const EASING_OPTIONS: { value: EasingType; label: string }[] = [
  { value: 'ease-in-out', label: 'دخول وخروج ناعم' },
  { value: 'ease-out', label: 'خروج ناعم' },
  { value: 'ease-in', label: 'دخول ناعم' },
  { value: 'linear', label: 'خطي' },
  { value: 'bounce', label: 'ارتداد' },
  { value: 'elastic', label: 'مرن' },
];

function uid(prefix = 'ly'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  rOuter: number,
  rInner: number,
  points = 5
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function getLayerTransformAtTime(layer: DesignLayer, time: number) {
  const baseScaleX = layer.scaleX ?? layer.scale;
  const baseScaleY = layer.scaleY ?? layer.scale;
  return {
    x: evaluateKeyframes(layer.keyframes.x, time, layer.x),
    y: evaluateKeyframes(layer.keyframes.y, time, layer.y),
    scale: evaluateKeyframes(layer.keyframes.scale, time, layer.scale),
    scaleX: Math.max(0.05, evaluateKeyframes(layer.keyframes.scaleX, time, baseScaleX)),
    scaleY: Math.max(0.05, evaluateKeyframes(layer.keyframes.scaleY, time, baseScaleY)),
    rotation: normalizeAngle360(evaluateKeyframes(layer.keyframes.rotation, time, layer.rotation)),
    opacity: Math.max(0, Math.min(1, evaluateKeyframes(layer.keyframes.opacity, time, layer.opacity))),
    blur: Math.max(0, Math.min(1, evaluateKeyframes(layer.keyframes.blur, time, layer.blur ?? 0))),
    glow: Math.max(0, Math.min(1, evaluateKeyframes(layer.keyframes.glow, time, layer.glow ?? 0))),
  };
}

const CANVAS_BLEND_MAP: Record<string, GlobalCompositeOperation> = {
  normal: 'source-over',
  screen: 'screen',
  add: 'lighter',
  overlay: 'overlay',
  multiply: 'multiply',
  'soft-light': 'soft-light',
  difference: 'difference',
};

interface DesignStudioProps {
  project: DesignProject;
  onUpdateProject: React.Dispatch<React.SetStateAction<DesignProject>>;
  mediaList: MediaAsset[];
  onImportFiles: (files: FileList | File[]) => void;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
}

export const DesignStudio: React.FC<DesignStudioProps> = ({
  project,
  onUpdateProject,
  mediaList,
  onImportFiles,
  selectedLayerId,
  onSelectLayer,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const vidCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const timelineTrackRef = useRef<HTMLDivElement>(null);
  const handlesRef = useRef<{
    layerId: string;
    rotX: number;
    rotY: number;
    scaleX: number;
    scaleY: number;
    wX: number;
    wY: number;
    hX: number;
    hY: number;
  } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    layerId: string;
    startDist: number;
    startAngle: number;
    startMidX: number;
    startMidY: number;
    origX: number;
    origY: number;
    origScaleX: number;
    origScaleY: number;
    origRot: number;
    canvasW: number;
    canvasH: number;
  } | null>(null);
  const activeLayerDragRef = useRef<{
    mode: 'move' | 'scale' | 'scale-w' | 'scale-h' | 'rotate';
    layerId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScaleX: number;
    origScaleY: number;
    origRot: number;
    canvasW: number;
    canvasH: number;
  } | null>(null);
  const liveLayerOverrideRef = useRef<{
    layerId: string;
    patch: Partial<Pick<DesignLayer, 'x' | 'y' | 'scale' | 'scaleX' | 'scaleY' | 'rotation'>>;
  } | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const renderCompositionRef = useRef<(t: number, g: boolean) => void>(() => {});
  const timeRef = useRef(0);

  const [time, setTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [easing, setEasing] = useState<EasingType>('ease-in-out');
  const [mobileTab, setMobileTab] = useState<'canvas' | 'layers' | 'props' | 'timeline'>('canvas');
  const [showNewModal, setShowNewModal] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [newName, setNewName] = useState('مشروع جديد');
  const [newRatio, setNewRatio] = useState<AspectRatioOption>('1:1');
  const [newDuration, setNewDuration] = useState(6);
  const [newBg, setNewBg] = useState('#090a0d');
  const [newBgGrad, setNewBgGrad] = useState('#172554');

  const [dragInfo, setDragInfo] = useState<
    | {
        mode: 'move' | 'scale' | 'scale-w' | 'scale-h' | 'rotate';
        layerId: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origScaleX: number;
        origScaleY: number;
        origRot: number;
      }
    | {
        mode: 'playhead';
      }
    | {
        mode: 'bar-move' | 'bar-start' | 'bar-end';
        layerId: string;
        startX: number;
        origStart: number;
        origEnd: number;
      }
    | null
  >(null);

  const stageContainerRef = useRef<HTMLDivElement>(null);
  const viewPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const viewGestureRef = useRef<{
    type: 'pan' | 'pinch';
    startX: number;
    startY: number;
    startDist: number;
    origZoom: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const viewZoomRef = useRef(1);
  const viewPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stageContainerSize, setStageContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [viewMode, setViewMode] = useState<'canvas' | 'layer'>('layer');
  const [showPreviewControls, setShowPreviewControls] = useState(true);
  const [showCompMenu, setShowCompMenu] = useState(false);
  const compMenuRef = useRef<HTMLDivElement>(null);
  const layerBoundsRef = useRef<Map<string, { w: number; h: number }>>(new Map());
  const [viewZoom, setViewZoom] = useState(1);
  const [viewPan, setViewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  viewZoomRef.current = viewZoom;
  viewPanRef.current = viewPan;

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

  const dims = RATIO_DIMS[project.aspectRatio];
  const selectedLayer = useMemo(
    () => project.layers.find((l) => l.id === selectedLayerId) || null,
    [project.layers, selectedLayerId]
  );

  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const update = () => {
      const style = window.getComputedStyle(el);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      setStageContainerSize({
        width: Math.max(0, el.clientWidth - padX),
        height: Math.max(0, el.clientHeight - padY),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobileTab]);

  const targetCanvasRatio = dims.w / Math.max(1, dims.h);
  let fittedCanvasW = 0;
  let fittedCanvasH = 0;
  if (stageContainerSize.width > 0 && stageContainerSize.height > 0) {
    if (stageContainerSize.width / stageContainerSize.height > targetCanvasRatio) {
      fittedCanvasH = Math.floor(stageContainerSize.height);
      fittedCanvasW = Math.floor(fittedCanvasH * targetCanvasRatio);
    } else {
      fittedCanvasW = Math.floor(stageContainerSize.width);
      fittedCanvasH = Math.floor(fittedCanvasW / targetCanvasRatio);
    }
  }

  const clampViewZoom = useCallback((z: number) => Math.max(0.5, Math.min(6, Number(z.toFixed(3)))), []);
  const clampViewPan = useCallback(
    (px: number, py: number, z: number) => {
      const maxX = Math.max(120, stageContainerSize.width * 0.55 + fittedCanvasW * z * 0.45);
      const maxY = Math.max(120, stageContainerSize.height * 0.55 + fittedCanvasH * z * 0.45);
      return {
        x: Math.max(-maxX, Math.min(maxX, px)),
        y: Math.max(-maxY, Math.min(maxY, py)),
      };
    },
    [fittedCanvasH, fittedCanvasW, stageContainerSize.height, stageContainerSize.width]
  );

  const handleFitCanvas = useCallback(() => {
    viewZoomRef.current = 1;
    viewPanRef.current = { x: 0, y: 0 };
    setViewZoom(1);
    setViewPan({ x: 0, y: 0 });
  }, []);

  const handleCanvasZoomStep = useCallback(
    (delta: number) => {
      const prev = viewZoomRef.current;
      const next = clampViewZoom(prev + delta);
      let nextPan = { x: 0, y: 0 };
      if (next > 1.01) {
        const ratio = next / Math.max(0.01, prev);
        nextPan = clampViewPan(viewPanRef.current.x * ratio, viewPanRef.current.y * ratio, next);
      }
      viewZoomRef.current = next;
      viewPanRef.current = nextPan;
      setViewZoom(next);
      setViewPan(nextPan);
    },
    [clampViewPan, clampViewZoom]
  );

  useEffect(() => {
    handleFitCanvas();
  }, [handleFitCanvas, project.aspectRatio]);

  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width * 0.5);
      const cy = e.clientY - (rect.top + rect.height * 0.5);
      const prev = viewZoomRef.current;
      const next = clampViewZoom(prev * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
      const ratio = next / Math.max(0.01, prev);
      const nextPan = clampViewPan(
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
  }, [clampViewPan, clampViewZoom]);

  const seekDesignTime = useCallback(
    (nextTime: number) => {
      const clamped = Math.max(0, Math.min(project.duration, nextTime));
      timeRef.current = clamped;
      setTime(clamped);
    },
    [project.duration]
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (timeRef.current >= Math.max(0, project.duration - 0.001)) {
      timeRef.current = 0;
      setTime(0);
    }
    setIsPlaying(true);
  }, [isPlaying, project.duration]);

  // Playback loop at 60fps — stops automatically at end of project duration
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const next = timeRef.current + dt;
      if (next >= project.duration) {
        timeRef.current = project.duration;
        setTime(project.duration);
        setIsPlaying(false);
        for (const vid of vidCacheRef.current.values()) {
          if (!vid.paused) vid.pause();
        }
        return;
      }
      timeRef.current = next;
      setTime(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, project.duration]);

  // Sync media elements cache (images & videos)
  useEffect(() => {
    for (const layer of project.layers) {
      if (!layer.src) continue;
      if (layer.type === 'image' && !imgCacheRef.current.has(layer.src)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = layer.src;
        imgCacheRef.current.set(layer.src, img);
      } else if (layer.type === 'video' && !vidCacheRef.current.has(layer.src)) {
        const vid = document.createElement('video');
        vid.src = layer.src;
        vid.muted = true;
        vid.loop = false;
        vid.playsInline = true;
        vid.crossOrigin = 'anonymous';
        vid.preload = 'auto';
        vidCacheRef.current.set(layer.src, vid);
      }
    }
  }, [project.layers]);

  // Sync video playback/seeking with design timeline
  useEffect(() => {
    for (const layer of project.layers) {
      if (layer.type !== 'video' || !layer.src) continue;
      const vid = vidCacheRef.current.get(layer.src);
      if (!vid) continue;
      const inRange = time >= layer.startTime && time <= layer.endTime;
      const localT = Math.max(0, time - layer.startTime);
      if (isPlaying && inRange) {
        if (vid.paused) vid.play().catch(() => {});
      } else {
        if (!vid.paused) vid.pause();
        if (vid.duration) {
          const targetT = Math.min(localT, Math.max(0, vid.duration - 0.02));
          if (Math.abs(vid.currentTime - targetT) > 0.1) {
            try {
              vid.currentTime = targetT;
            } catch {
              // ignore
            }
          }
        }
      }
    }
  }, [isPlaying, project.layers, time]);

  // Render full multi-layer composition onto HTML5 Canvas
  const renderComposition = useCallback(
    (renderTime: number, includeSelectionGizmo = true) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== dims.w || canvas.height !== dims.h) {
        canvas.width = dims.w;
        canvas.height = dims.h;
      }
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, dims.w, dims.h);

      // Background
      if (project.backgroundGradientTo) {
        const grad = ctx.createLinearGradient(0, 0, dims.w, dims.h);
        grad.addColorStop(0, project.backgroundColor);
        grad.addColorStop(1, project.backgroundGradientTo);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = project.backgroundColor;
      }
      ctx.fillRect(0, 0, dims.w, dims.h);

      // Render layers bottom-to-top
      for (const layer of project.layers) {
        if (!layer.visible) continue;
        if (renderTime < layer.startTime - 0.001 || renderTime > layer.endTime + 0.001) {
          continue;
        }
        const baseTr = getLayerTransformAtTime(layer, renderTime);
        const liveOv = liveLayerOverrideRef.current;
        const tr =
          liveOv && liveOv.layerId === layer.id
            ? {
                ...baseTr,
                x: liveOv.patch.x ?? baseTr.x,
                y: liveOv.patch.y ?? baseTr.y,
                scale: liveOv.patch.scale ?? baseTr.scale,
                scaleX: liveOv.patch.scaleX ?? baseTr.scaleX,
                scaleY: liveOv.patch.scaleY ?? baseTr.scaleY,
                rotation: liveOv.patch.rotation ?? baseTr.rotation,
              }
            : baseTr;
        const cx = dims.w * 0.5 + tr.x * (dims.w * 0.5);
        const cy = dims.h * 0.5 - tr.y * (dims.h * 0.5);

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity));
        ctx.globalCompositeOperation = CANVAS_BLEND_MAP[layer.blendMode] || 'source-over';
        if (tr.blur > 0.01) {
          ctx.filter = `blur(${(tr.blur * 22).toFixed(1)}px)`;
        }
        if (tr.glow > 0.01) {
          ctx.shadowColor = layer.glowColor || '#38bdf8';
          ctx.shadowBlur = tr.glow * 48;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
        }
        ctx.translate(cx, cy);
        ctx.rotate((tr.rotation * Math.PI) / 180);
        ctx.scale(
          tr.scaleX * (layer.flipX ? -1 : 1),
          tr.scaleY * (layer.flipY ? -1 : 1)
        );

        let boxW = 300;
        let boxH = 300;

        if (layer.type === 'image' && layer.src) {
          const img = imgCacheRef.current.get(layer.src);
          if (img && img.complete && img.naturalWidth > 0) {
            const asp = img.naturalWidth / Math.max(1, img.naturalHeight);
            boxW = dims.w * 0.65;
            boxH = boxW / asp;
            ctx.drawImage(img, -boxW / 2, -boxH / 2, boxW, boxH);
          }
        } else if (layer.type === 'video' && layer.src) {
          const vid = vidCacheRef.current.get(layer.src);
          if (vid && vid.readyState >= 2) {
            const asp = vid.videoWidth / Math.max(1, vid.videoHeight);
            boxW = dims.w * 0.72;
            boxH = boxW / asp;
            ctx.drawImage(vid, -boxW / 2, -boxH / 2, boxW, boxH);
          }
        } else if (layer.type === 'text') {
          const text = layer.text || '';
          const fontSize = layer.fontSize || 72;
          const weight = layer.fontWeight || '700';
          const family =
            layer.fontFamily || '"IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
          ctx.font = `${weight} ${fontSize}px ${family}`;
          ctx.textAlign = layer.textAlign || 'center';
          ctx.textBaseline = 'middle';
          const lines = text.split('\n');
          const lineHeight = fontSize * 1.25;
          const maxLineW = Math.max(
            120,
            ...lines.map((ln) => ctx.measureText(ln).width)
          );
          boxW = maxLineW + 24;
          boxH = Math.max(fontSize, lines.length * lineHeight);

          if ((layer.shadowBlur ?? 0) > 0) {
            ctx.shadowColor = 'rgba(0,0,0,0.65)';
            ctx.shadowBlur = layer.shadowBlur!;
            ctx.shadowOffsetY = 4;
          }

          lines.forEach((line, idx) => {
            const ly = (idx - (lines.length - 1) / 2) * lineHeight;
            if ((layer.strokeWidth ?? 0) > 0) {
              ctx.lineWidth = layer.strokeWidth!;
              ctx.strokeStyle = layer.strokeColor || '#000000';
              ctx.lineJoin = 'round';
              ctx.strokeText(line, 0, ly);
            }
            ctx.fillStyle = layer.color || '#ffffff';
            ctx.fillText(line, 0, ly);
          });
        } else if (layer.type === 'shape') {
          boxW = 240;
          boxH = layer.shape === 'line' ? 14 : 240;
          ctx.fillStyle = layer.fillColor || '#3b82f6';
          ctx.strokeStyle = layer.strokeColor || '#ffffff';
          ctx.lineWidth = layer.strokeWidth ?? 0;

          if (layer.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, boxW / 2, 0, Math.PI * 2);
            ctx.fill();
            if ((layer.strokeWidth ?? 0) > 0) ctx.stroke();
          } else if (layer.shape === 'triangle') {
            ctx.beginPath();
            ctx.moveTo(0, -boxH / 2);
            ctx.lineTo(boxW / 2, boxH / 2);
            ctx.lineTo(-boxW / 2, boxH / 2);
            ctx.closePath();
            ctx.fill();
            if ((layer.strokeWidth ?? 0) > 0) ctx.stroke();
          } else if (layer.shape === 'star') {
            drawStar(ctx, boxW / 2, boxW * 0.22, 5);
            ctx.fill();
            if ((layer.strokeWidth ?? 0) > 0) ctx.stroke();
          } else if (layer.shape === 'rounded') {
            const r = layer.borderRadius ?? 32;
            ctx.beginPath();
            ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, r);
            ctx.fill();
            if ((layer.strokeWidth ?? 0) > 0) ctx.stroke();
          } else {
            ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
            if ((layer.strokeWidth ?? 0) > 0) {
              ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
            }
          }
        }

        // Store unscaled layer dimensions for exact Fill/Fit & touch hit-testing
        layerBoundsRef.current.set(layer.id, { w: boxW, h: boxH });

        // Draw selection bounding box + resize/width/height/rotate handles
        if (includeSelectionGizmo && showPreviewControls && layer.id === selectedLayerId && !isPlaying) {
          ctx.filter = 'none';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          const avgScale = Math.max(0.25, (tr.scaleX + tr.scaleY) * 0.5);
          ctx.strokeStyle = '#3b82f6';
          ctx.lineWidth = 2.5 / avgScale;
          ctx.setLineDash([8 / avgScale, 6 / avgScale]);
          ctx.strokeRect(-boxW / 2 - 8, -boxH / 2 - 8, boxW + 16, boxH + 16);
          ctx.setLineDash([]);

          const rotLocalY = -boxH / 2 - 42 / Math.max(0.4, tr.scaleY);
          ctx.beginPath();
          ctx.moveTo(0, -boxH / 2 - 8);
          ctx.lineTo(0, rotLocalY);
          ctx.stroke();

          const rHandle = 11 / Math.max(0.35, avgScale);
          // Rotate handle (top)
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(0, rotLocalY, rHandle, 0, Math.PI * 2);
          ctx.fill();

          // Uniform scale handle (bottom right)
          const scLocalX = boxW / 2 + 8;
          const scLocalY = boxH / 2 + 8;
          ctx.fillStyle = '#3b82f6';
          ctx.beginPath();
          ctx.arc(scLocalX, scLocalY, rHandle, 0, Math.PI * 2);
          ctx.fill();

          // Independent width handle (right edge)
          const wLocalX = boxW / 2 + 8;
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(wLocalX, 0, rHandle * 0.85, 0, Math.PI * 2);
          ctx.fill();

          // Independent height handle (bottom edge)
          const hLocalY = boxH / 2 + 8;
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(0, hLocalY, rHandle * 0.85, 0, Math.PI * 2);
          ctx.fill();

          // Store canvas-pixel world coords for touch/mouse hit testing (respecting flips)
          const rad = (tr.rotation * Math.PI) / 180;
          const cosR = Math.cos(rad);
          const sinR = Math.sin(rad);
          const sx = tr.scaleX * (layer.flipX ? -1 : 1);
          const sy = tr.scaleY * (layer.flipY ? -1 : 1);
          const toWorld = (lx: number, ly: number) => {
            const fx = lx * sx;
            const fy = ly * sy;
            return {
              wx: cx + (fx * cosR - fy * sinR),
              wy: cy + (fx * sinR + fy * cosR),
            };
          };
          const rw = toWorld(0, rotLocalY);
          const sw = toWorld(scLocalX, scLocalY);
          const ww = toWorld(wLocalX, 0);
          const hw = toWorld(0, hLocalY);
          handlesRef.current = {
            layerId: layer.id,
            rotX: rw.wx,
            rotY: rw.wy,
            scaleX: sw.wx,
            scaleY: sw.wy,
            wX: ww.wx,
            wY: ww.wy,
            hX: hw.wx,
            hY: hw.wy,
          };
        }

        ctx.restore();
      }
    },
    [dims.h, dims.w, isPlaying, project, selectedLayerId, showPreviewControls]
  );

  renderCompositionRef.current = renderComposition;
  timeRef.current = time;

  const scheduleLayerRender = useCallback(() => {
    if (dragRafRef.current !== null) return;
    dragRafRef.current = window.requestAnimationFrame(() => {
      dragRafRef.current = null;
      renderCompositionRef.current(timeRef.current, true);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) window.cancelAnimationFrame(dragRafRef.current);
    };
  }, []);

  useEffect(() => {
    renderComposition(time, true);
  }, [renderComposition, time]);

  // Add Layer Helpers
  const addTextLayer = () => {
    const newLayer: DesignLayer = {
      id: uid('txt'),
      name: 'نص جديد',
      type: 'text',
      visible: true,
      locked: false,
      startTime: 0,
      endTime: project.duration,
      blendMode: 'normal',
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: 'WAVE EDITOR',
      fontSize: 78,
      fontFamily: '"Bricolage Grotesque", "IBM Plex Sans Arabic", sans-serif',
      fontWeight: '700',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 0,
      shadowBlur: 18,
      textAlign: 'center',
      keyframes: {
        opacity: [
          { id: uid('kf'), time: 0, value: 0, easing: 'ease-out' },
          { id: uid('kf'), time: 0.7, value: 1, easing: 'linear' },
        ],
      },
    };
    onUpdateProject((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    onSelectLayer(newLayer.id);
    setMobileTab('props');
  };

  const addShapeLayer = (shape: DesignShapeKind) => {
    const names: Record<DesignShapeKind, string> = {
      rect: 'مستطيل',
      rounded: 'بطاقة ناعمة',
      circle: 'دائرة',
      triangle: 'مثلث',
      star: 'نجمة',
      line: 'خط',
    };
    const newLayer: DesignLayer = {
      id: uid('shp'),
      name: names[shape],
      type: 'shape',
      shape,
      visible: true,
      locked: false,
      startTime: 0,
      endTime: project.duration,
      blendMode: 'normal',
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      fillColor: '#3b82f6',
      strokeColor: '#ffffff',
      strokeWidth: 0,
      borderRadius: 32,
      keyframes: {},
    };
    onUpdateProject((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    onSelectLayer(newLayer.id);
    setShowShapeMenu(false);
    setMobileTab('canvas');
  };

  const addMediaLayer = (asset: MediaAsset) => {
    const newLayer: DesignLayer = {
      id: uid(asset.type),
      name: asset.name,
      type: asset.type,
      visible: true,
      locked: false,
      startTime: 0,
      endTime: Math.min(project.duration, asset.type === 'video' ? asset.duration : project.duration),
      blendMode: 'normal',
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      src: asset.src,
      mediaId: asset.id,
      keyframes: {},
    };
    onUpdateProject((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    onSelectLayer(newLayer.id);
    setShowMediaPicker(false);
    setMobileTab('canvas');
  };

  const updateLayer = (id: string, patch: Partial<DesignLayer>) => {
    onUpdateProject((p) => ({
      ...p,
      layers: p.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const setNumericTransform = (
    layer: DesignLayer,
    key: DesignAnimatableKey,
    value: number
  ) => {
    const existing = layer.keyframes[key];
    const nextKf = { ...layer.keyframes };
    if (existing && existing.length > 0) {
      const hit = existing.find((k) => Math.abs(k.time - time) <= 0.08);
      if (hit) {
        nextKf[key] = existing.map((k) => (k.id === hit.id ? { ...k, value } : k));
      } else {
        nextKf[key] = [
          ...existing,
          { id: uid('kf'), time: Number(time.toFixed(2)), value, easing },
        ].sort((a, b) => a.time - b.time);
      }
    }
    updateLayer(layer.id, { [key]: value, keyframes: nextKf });
  };

  const patchLayerTransforms = (
    layer: DesignLayer,
    patch: Partial<Pick<DesignLayer, 'x' | 'y' | 'scale' | 'scaleX' | 'scaleY' | 'rotation'>>
  ) => {
    const nextKf = { ...layer.keyframes };
    const keys: DesignAnimatableKey[] = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation'];
    for (const k of keys) {
      const val = patch[k as keyof typeof patch];
      if (typeof val !== 'number') continue;
      const existing = nextKf[k];
      if (existing && existing.length > 0) {
        const hit = existing.find((kf) => Math.abs(kf.time - time) <= 0.08);
        if (hit) {
          nextKf[k] = existing.map((kf) => (kf.id === hit.id ? { ...kf, value: val } : kf));
        } else {
          nextKf[k] = [
            ...existing,
            { id: uid('kf'), time: Number(time.toFixed(2)), value: val, easing },
          ].sort((a, b) => a.time - b.time);
        }
      }
    }
    updateLayer(layer.id, { ...patch, keyframes: nextKf });
  };

  const getSelectedLayerBox = (layer: DesignLayer): { w: number; h: number } => {
    const cached = layerBoundsRef.current.get(layer.id);
    if (cached && cached.w > 1 && cached.h > 1) return cached;
    if (layer.type === 'image' && layer.src) {
      const img = imgCacheRef.current.get(layer.src);
      if (img && img.naturalWidth > 0) {
        const w = dims.w * 0.65;
        return { w, h: w / (img.naturalWidth / Math.max(1, img.naturalHeight)) };
      }
    }
    if (layer.type === 'video' && layer.src) {
      const vid = vidCacheRef.current.get(layer.src);
      if (vid && vid.videoWidth > 0) {
        const w = dims.w * 0.72;
        return { w, h: w / (vid.videoWidth / Math.max(1, vid.videoHeight)) };
      }
    }
    return { w: 240, h: layer.shape === 'line' ? 14 : 240 };
  };

  const handleCompFill = () => {
    if (!selectedLayer || selectedLayer.locked) return;
    const box = getSelectedLayerBox(selectedLayer);
    const s = Math.max(0.1, Math.min(8, Number(Math.max(dims.w / box.w, dims.h / box.h).toFixed(3))));
    patchLayerTransforms(selectedLayer, {
      x: 0,
      y: 0,
      scale: s,
      scaleX: s,
      scaleY: s,
      rotation: 0,
    });
    setShowCompMenu(false);
  };

  const handleCompContain = () => {
    if (!selectedLayer || selectedLayer.locked) return;
    const box = getSelectedLayerBox(selectedLayer);
    const s = Math.max(0.1, Math.min(8, Number(Math.min(dims.w / box.w, dims.h / box.h).toFixed(3))));
    patchLayerTransforms(selectedLayer, {
      x: 0,
      y: 0,
      scale: s,
      scaleX: s,
      scaleY: s,
      rotation: 0,
    });
    setShowCompMenu(false);
  };

  const handleCompCenter = () => {
    if (!selectedLayer || selectedLayer.locked) return;
    patchLayerTransforms(selectedLayer, { x: 0, y: 0 });
    setShowCompMenu(false);
  };

  const handleCompReset = () => {
    if (!selectedLayer || selectedLayer.locked) return;
    patchLayerTransforms(selectedLayer, {
      x: 0,
      y: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
    });
    setShowCompMenu(false);
  };

  const toggleKeyframe = (
    layer: DesignLayer,
    key: DesignAnimatableKey,
    currentValue: number
  ) => {
    const list = layer.keyframes[key] ?? [];
    const hit = list.find((k) => Math.abs(k.time - time) <= 0.08);
    const nextList: Keyframe[] = hit
      ? list.filter((k) => k.id !== hit.id)
      : [
          ...list,
          { id: uid('kf'), time: Number(time.toFixed(2)), value: currentValue, easing },
        ].sort((a, b) => a.time - b.time);
    updateLayer(layer.id, { keyframes: { ...layer.keyframes, [key]: nextList } });
  };

  const moveLayerOrder = (id: string, dir: 'up' | 'down') => {
    onUpdateProject((p) => {
      const idx = p.layers.findIndex((l) => l.id === id);
      if (idx === -1) return p;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= p.layers.length) return p;
      const next = [...p.layers];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...p, layers: next };
    });
  };

  const duplicateLayer = (layer: DesignLayer) => {
    const copy: DesignLayer = {
      ...layer,
      id: uid(layer.type),
      name: `${layer.name} 2`,
      x: Math.min(0.85, layer.x + 0.06),
      y: Math.max(-0.85, layer.y - 0.06),
      keyframes: JSON.parse(JSON.stringify(layer.keyframes)),
    };
    onUpdateProject((p) => ({ ...p, layers: [...p.layers, copy] }));
    onSelectLayer(copy.id);
  };

  const deleteLayer = (id: string) => {
    onUpdateProject((p) => ({
      ...p,
      layers: p.layers.filter((l) => l.id !== id),
    }));
    if (selectedLayerId === id) onSelectLayer(null);
  };

  // Direct Canvas Multi-Touch Gestures (1-finger move, 2-finger pinch-zoom & rotate, edge handles)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = Array.from(pointersRef.current.values());
    const rect = canvas.getBoundingClientRect();
    const cachedW = Math.max(1, rect.width);
    const cachedH = Math.max(1, rect.height);

    const getEffectiveTr = (layer: DesignLayer) => {
      const base = getLayerTransformAtTime(layer, time);
      const ov = liveLayerOverrideRef.current;
      if (ov && ov.layerId === layer.id) {
        return {
          ...base,
          x: ov.patch.x ?? base.x,
          y: ov.patch.y ?? base.y,
          scale: ov.patch.scale ?? base.scale,
          scaleX: ov.patch.scaleX ?? base.scaleX,
          scaleY: ov.patch.scaleY ?? base.scaleY,
          rotation: ov.patch.rotation ?? base.rotation,
        };
      }
      return base;
    };

    // Two-finger pinch zoom & rotate on selected unlocked layer
    if (pts.length >= 2 && selectedLayer && !selectedLayer.locked) {
      const tr = getEffectiveTr(selectedLayer);
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      pinchRef.current = {
        layerId: selectedLayer.id,
        startDist: Math.max(10, Math.hypot(dx, dy)),
        startAngle: (Math.atan2(dy, dx) * 180) / Math.PI,
        startMidX: (pts[0].x + pts[1].x) * 0.5,
        startMidY: (pts[0].y + pts[1].y) * 0.5,
        origX: tr.x,
        origY: tr.y,
        origScaleX: tr.scaleX,
        origScaleY: tr.scaleY,
        origRot: tr.rotation,
        canvasW: cachedW,
        canvasH: cachedH,
      };
      activeLayerDragRef.current = null;
      return;
    }

    const nx = ((e.clientX - rect.left) / cachedW) * 2 - 1;
    const ny = 1 - ((e.clientY - rect.top) / cachedH) * 2;
    const px = ((e.clientX - rect.left) / cachedW) * dims.w;
    const py = ((e.clientY - rect.top) / cachedH) * dims.h;

    const beginLayerDrag = (
      mode: 'move' | 'scale' | 'scale-w' | 'scale-h' | 'rotate',
      layer: DesignLayer,
      tr: ReturnType<typeof getLayerTransformAtTime>
    ) => {
      activeLayerDragRef.current = {
        mode,
        layerId: layer.id,
        startX: e.clientX,
        startY: e.clientY,
        origX: tr.x,
        origY: tr.y,
        origScaleX: tr.scaleX,
        origScaleY: tr.scaleY,
        origRot: tr.rotation,
        canvasW: cachedW,
        canvasH: cachedH,
      };
      liveLayerOverrideRef.current = {
        layerId: layer.id,
        patch: {
          x: tr.x,
          y: tr.y,
          scale: tr.scale,
          scaleX: tr.scaleX,
          scaleY: tr.scaleY,
          rotation: tr.rotation,
        },
      };
    };

    if (selectedLayer && !selectedLayer.locked) {
      const tr = getEffectiveTr(selectedLayer);
      const h = handlesRef.current;
      const hitRadius = 46;
      if (h && h.layerId === selectedLayer.id) {
        if (Math.hypot(px - h.rotX, py - h.rotY) <= hitRadius) {
          beginLayerDrag('rotate', selectedLayer, tr);
          return;
        }
        if (Math.hypot(px - h.wX, py - h.wY) <= hitRadius) {
          beginLayerDrag('scale-w', selectedLayer, tr);
          return;
        }
        if (Math.hypot(px - h.hX, py - h.hY) <= hitRadius) {
          beginLayerDrag('scale-h', selectedLayer, tr);
          return;
        }
        if (Math.hypot(px - h.scaleX, py - h.scaleY) <= hitRadius) {
          beginLayerDrag('scale', selectedLayer, tr);
          return;
        }
      }

      if (e.shiftKey) {
        beginLayerDrag('rotate', selectedLayer, tr);
        return;
      }

      const dist = Math.hypot(nx - tr.x, ny - tr.y);
      const box = layerBoundsRef.current.get(selectedLayer.id);
      const hitSelected = (() => {
        if (!box) return dist < 0.72;
        const cx = dims.w * 0.5 + tr.x * (dims.w * 0.5);
        const cy = dims.h * 0.5 - tr.y * (dims.h * 0.5);
        const rad = (-tr.rotation * Math.PI) / 180;
        const dx = px - cx;
        const dy = py - cy;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        const halfW = box.w * tr.scaleX * 0.5 + 32;
        const halfH = box.h * tr.scaleY * 0.5 + 32;
        return Math.abs(lx) <= halfW && Math.abs(ly) <= halfH;
      })();
      if (hitSelected || dist < 0.72) {
        beginLayerDrag('move', selectedLayer, tr);
        return;
      }
    }

    // Pick topmost visible layer near tap point
    for (let i = project.layers.length - 1; i >= 0; i--) {
      const l = project.layers[i];
      if (!l.visible || l.locked) continue;
      if (time < l.startTime || time > l.endTime) continue;
      const tr = getEffectiveTr(l);
      const box = layerBoundsRef.current.get(l.id);
      const maxS = Math.max(0.5, tr.scaleX, tr.scaleY);
      const hitLayer = (() => {
        if (!box) return Math.hypot(nx - tr.x, ny - tr.y) < 0.55 * maxS;
        const cx = dims.w * 0.5 + tr.x * (dims.w * 0.5);
        const cy = dims.h * 0.5 - tr.y * (dims.h * 0.5);
        const rad = (-tr.rotation * Math.PI) / 180;
        const dx = px - cx;
        const dy = py - cy;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        const halfW = box.w * tr.scaleX * 0.5 + 24;
        const halfH = box.h * tr.scaleY * 0.5 + 24;
        return Math.abs(lx) <= halfW && Math.abs(ly) <= halfH;
      })();
      if (hitLayer) {
        onSelectLayer(l.id);
        beginLayerDrag('move', l, tr);
        return;
      }
    }
  };

  const handleGlobalPointerMove = (e: React.PointerEvent) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Active 2-finger pinch zoom & rotate gesture — 60/120fps via live override + rAF
    const p = pinchRef.current;
    if (p && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.max(10, Math.hypot(dx, dy));
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      const factor = dist / Math.max(10, p.startDist);
      const nextSX = Math.max(0.1, Math.min(8, Number((p.origScaleX * factor).toFixed(4))));
      const nextSY = Math.max(0.1, Math.min(8, Number((p.origScaleY * factor).toFixed(4))));
      const nextR = Number(normalizeAngle360(p.origRot + (angle - p.startAngle)).toFixed(2));
      const nextX = Math.max(-1.5, Math.min(1.5, Number((p.origX + ((midX - p.startMidX) / p.canvasW) * 2).toFixed(4))));
      const nextY = Math.max(-1.5, Math.min(1.5, Number((p.origY - ((midY - p.startMidY) / p.canvasH) * 2).toFixed(4))));

      liveLayerOverrideRef.current = {
        layerId: p.layerId,
        patch: { x: nextX, y: nextY, scale: nextSX, scaleX: nextSX, scaleY: nextSY, rotation: nextR },
      };
      scheduleLayerRender();
      return;
    }

    // Active 1-finger layer drag/scale/rotate — zero React re-renders during drag!
    const ld = activeLayerDragRef.current;
    if (ld) {
      const dxNorm = ((e.clientX - ld.startX) / ld.canvasW) * 2;
      const dyNorm = -((e.clientY - ld.startY) / ld.canvasH) * 2;

      if (ld.mode === 'move') {
        const nextX = Math.max(-1.5, Math.min(1.5, Number((ld.origX + dxNorm).toFixed(4))));
        const nextY = Math.max(-1.5, Math.min(1.5, Number((ld.origY + dyNorm).toFixed(4))));
        liveLayerOverrideRef.current = {
          layerId: ld.layerId,
          patch: { x: nextX, y: nextY },
        };
      } else if (ld.mode === 'scale') {
        const delta = (dxNorm - dyNorm) * 0.85;
        const nextSX = Math.max(0.1, Math.min(8, Number((ld.origScaleX + delta).toFixed(4))));
        const nextSY = Math.max(0.1, Math.min(8, Number((ld.origScaleY + delta).toFixed(4))));
        liveLayerOverrideRef.current = {
          layerId: ld.layerId,
          patch: { scale: nextSX, scaleX: nextSX, scaleY: nextSY },
        };
      } else if (ld.mode === 'scale-w') {
        const nextSX = Math.max(0.1, Math.min(8, Number((ld.origScaleX + dxNorm * 1.4).toFixed(4))));
        liveLayerOverrideRef.current = {
          layerId: ld.layerId,
          patch: { scaleX: nextSX },
        };
      } else if (ld.mode === 'scale-h') {
        const nextSY = Math.max(0.1, Math.min(8, Number((ld.origScaleY - dyNorm * 1.4).toFixed(4))));
        liveLayerOverrideRef.current = {
          layerId: ld.layerId,
          patch: { scaleY: nextSY },
        };
      } else if (ld.mode === 'rotate') {
        const nextR = Number(normalizeAngle360(ld.origRot + dxNorm * 120).toFixed(2));
        liveLayerOverrideRef.current = {
          layerId: ld.layerId,
          patch: { rotation: nextR },
        };
      }
      scheduleLayerRender();
      return;
    }

    if (!dragInfo) return;
    if (dragInfo.mode === 'playhead') {
      const el = timelineTrackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      seekDesignTime(Number((pct * project.duration).toFixed(2)));
      return;
    }

    if (
      dragInfo.mode === 'bar-move' ||
      dragInfo.mode === 'bar-start' ||
      dragInfo.mode === 'bar-end'
    ) {
      const el = timelineTrackRef.current;
      if (!el) return;
      const dt = ((e.clientX - dragInfo.startX) / el.getBoundingClientRect().width) * project.duration;
      if (dragInfo.mode === 'bar-start') {
        const next = Math.max(0, Math.min(dragInfo.origEnd - 0.2, dragInfo.origStart + dt));
        updateLayer(dragInfo.layerId, { startTime: Number(next.toFixed(2)) });
      } else if (dragInfo.mode === 'bar-end') {
        const next = Math.min(project.duration, Math.max(dragInfo.origStart + 0.2, dragInfo.origEnd + dt));
        updateLayer(dragInfo.layerId, { endTime: Number(next.toFixed(2)) });
      } else {
        const span = dragInfo.origEnd - dragInfo.origStart;
        const nextS = Math.max(0, Math.min(project.duration - span, dragInfo.origStart + dt));
        updateLayer(dragInfo.layerId, {
          startTime: Number(nextS.toFixed(2)),
          endTime: Number((nextS + span).toFixed(2)),
        });
      }
      return;
    }
  };

  const handleGlobalPointerUp = (e?: React.PointerEvent) => {
    if (e) {
      pointersRef.current.delete(e.pointerId);
      try {
        if ((e.target as HTMLElement)?.hasPointerCapture?.(e.pointerId)) {
          (e.target as HTMLElement).releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    } else {
      pointersRef.current.clear();
    }

    // Seamless 2-to-1 finger handoff after pinch zoom/rotate
    if (pointersRef.current.size === 1 && pinchRef.current) {
      const remaining = Array.from(pointersRef.current.values())[0];
      const prevPinch = pinchRef.current;
      const ov = liveLayerOverrideRef.current;
      const layer = project.layers.find((l) => l.id === prevPinch.layerId);
      const base = layer ? getLayerTransformAtTime(layer, timeRef.current) : null;
      const origX = ov?.layerId === prevPinch.layerId && ov.patch.x !== undefined ? ov.patch.x : base?.x ?? prevPinch.origX;
      const origY = ov?.layerId === prevPinch.layerId && ov.patch.y !== undefined ? ov.patch.y : base?.y ?? prevPinch.origY;
      const origSX = ov?.layerId === prevPinch.layerId && ov.patch.scaleX !== undefined ? ov.patch.scaleX : base?.scaleX ?? prevPinch.origScaleX;
      const origSY = ov?.layerId === prevPinch.layerId && ov.patch.scaleY !== undefined ? ov.patch.scaleY : base?.scaleY ?? prevPinch.origScaleY;
      const origRot = ov?.layerId === prevPinch.layerId && ov.patch.rotation !== undefined ? ov.patch.rotation : base?.rotation ?? prevPinch.origRot;
      pinchRef.current = null;
      activeLayerDragRef.current = {
        mode: 'move',
        layerId: prevPinch.layerId,
        startX: remaining.x,
        startY: remaining.y,
        origX,
        origY,
        origScaleX: origSX,
        origScaleY: origSY,
        origRot,
        canvasW: prevPinch.canvasW,
        canvasH: prevPinch.canvasH,
      };
      return;
    }

    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (pointersRef.current.size === 0) {
      if (dragRafRef.current !== null) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      const pending = liveLayerOverrideRef.current;
      activeLayerDragRef.current = null;
      liveLayerOverrideRef.current = null;
      if (pending) {
        const layer = project.layers.find((l) => l.id === pending.layerId);
        if (layer) {
          patchLayerTransforms(layer, pending.patch);
        }
      }
    }
    setDragInfo(null);
  };

  // Create new project
  const handleCreateNewProject = () => {
    onUpdateProject({
      id: uid('proj'),
      name: newName.trim() || 'مشروع تصميم',
      aspectRatio: newRatio,
      duration: newDuration,
      backgroundColor: newBg,
      backgroundGradientTo: newBgGrad,
      layers: [],
    });
    onSelectLayer(null);
    setTime(0);
    setIsPlaying(false);
    setShowNewModal(false);
  };

  // Export PNG frame
  const handleExportPng = () => {
    renderComposition(time, false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    renderComposition(time, true);
  };

  // Export animated WebM video
  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    try {
      const fps = 30;
      const stream = canvas.captureStream(fps);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const done = new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });
      rec.start();
      const total = Math.max(1, Math.floor(project.duration * fps));
      for (let i = 0; i <= total; i++) {
        const t = (i / total) * project.duration;
        setTime(t);
        renderComposition(t, false);
        setExportProgress((i / total) * 100);
        await new Promise((r) => window.setTimeout(r, 32));
      }
      rec.stop();
      const blob = await done;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.replace(/\s+/g, '-')}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } finally {
      setIsExporting(false);
      renderComposition(time, true);
    }
  };

  const selectedTransform = selectedLayer
    ? getLayerTransformAtTime(selectedLayer, time)
    : null;

  const renderKfButton = (
    layer: DesignLayer,
    key: DesignAnimatableKey,
    value: number
  ) => {
    const list = layer.keyframes[key];
    const hasAny = Boolean(list && list.length > 0);
    const exact = Boolean(list?.some((k) => Math.abs(k.time - time) <= 0.08));
    return (
      <button
        type="button"
        onClick={() => toggleKeyframe(layer, key, value)}
        title="إضافة / حذف إطار مفتاحي عند الوقت الحالي"
        className={`p-0.5 rounded cursor-pointer ${
          exact
            ? 'text-[#f59e0b]'
            : hasAny
            ? 'text-[#60a5fa]'
            : 'text-[#525b70] hover:text-[#cbd5e1]'
        }`}
      >
        <Diamond className="w-3 h-3" fill={exact ? 'currentColor' : 'none'} />
      </button>
    );
  };

  return (
    <div
      className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#090a0d] select-none"
      onPointerMove={handleGlobalPointerMove}
      onPointerUp={handleGlobalPointerUp}
      onPointerCancel={handleGlobalPointerUp}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Design Top Sub-Toolbar */}
      <div className="shrink-0 px-3 py-1.5 bg-[#0b0d12] border-b border-[#232732] flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#f2f4f8] bg-[#191e2a] hover:bg-[#232a3b] border border-[#2d3549] rounded cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>مشروع جديد</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMediaPicker(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#e5e9f0] bg-[#161a24] hover:bg-[#202636] border border-[#262c3b] rounded cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#60a5fa]" />
            <span>صورة / فيديو</span>
          </button>

          <button
            type="button"
            onClick={addTextLayer}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#e5e9f0] bg-[#161a24] hover:bg-[#202636] border border-[#262c3b] rounded cursor-pointer whitespace-nowrap"
          >
            <Type className="w-3.5 h-3.5 text-[#f59e0b]" />
            <span>نص</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowShapeMenu((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#e5e9f0] bg-[#161a24] hover:bg-[#202636] border border-[#262c3b] rounded cursor-pointer whitespace-nowrap"
            >
              <Shapes className="w-3.5 h-3.5 text-[#34d399]" />
              <span>شكل</span>
            </button>
            {showShapeMenu && (
              <div className="absolute top-full start-0 mt-1 z-30 w-36 p-1 bg-[#131722] border border-[#2c3448] rounded-md shadow-xl grid grid-cols-2 gap-1">
                {(
                  [
                    ['rect', 'مستطيل'],
                    ['rounded', 'بطاقة'],
                    ['circle', 'دائرة'],
                    ['triangle', 'مثلث'],
                    ['star', 'نجمة'],
                    ['line', 'خط'],
                  ] as [DesignShapeKind, string][]
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => addShapeLayer(kind)}
                    className="py-1.5 px-2 text-[11px] text-[#e2e8f0] hover:bg-[#1f283b] rounded cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline text-[11px] font-mono-tabular text-[#7d869c] mr-1">
            {project.aspectRatio} · {project.duration}s
          </span>
          <button
            type="button"
            onClick={handleExportPng}
            disabled={isExporting}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#cbd5e1] bg-[#161a24] hover:bg-[#202636] border border-[#2a3040] rounded cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={handleExportVideo}
            disabled={isExporting}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] disabled:opacity-50 rounded cursor-pointer whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Film className="w-3.5 h-3.5" />
            )}
            <span>
              {isExporting ? `${Math.round(exportProgress)}%` : 'تصدير فيديو'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Design Area */}
      <div className="flex-1 flex flex-col lg:flex-row lg:gap-4 min-h-0 overflow-hidden bg-[#06070a]">
        {/* Far-Right Layers List (in RTL) */}
        <aside
          className={`${
            mobileTab === 'layers' ? 'flex' : 'hidden'
          } lg:flex w-full lg:w-60 xl:w-64 shrink-0 flex-col lg:border-e border-[#232732] bg-[#0d0f14] min-h-0 lg:order-1`}
        >
          <div className="px-3 py-2 border-b border-[#1c202b] flex items-center justify-between" dir="rtl">
            <h3 className="text-xs font-semibold text-[#f2f4f8]">
              الطبقات ({project.layers.length})
            </h3>
            <span className="text-[10px] text-[#7d869c]">من الأعلى للأسفل</span>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] p-1.5 space-y-1">
            {project.layers.length === 0 ? (
              <p className="py-8 px-3 text-center text-[11px] text-[#7d869c]" dir="rtl">
                أضف صورة أو فيديو أو نصاً أو شكلاً لبناء التصميم.
              </p>
            ) : (
              [...project.layers].reverse().map((layer, revIdx) => {
                const realIdx = project.layers.length - 1 - revIdx;
                const active = layer.id === selectedLayerId;
                return (
                  <div
                    key={layer.id}
                    onClick={() => {
                      onSelectLayer(layer.id);
                      setMobileTab('props');
                    }}
                    className={`flex items-center justify-between gap-1 px-2 py-2 rounded border text-xs cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#17243b] border-[#3b82f6] text-[#f2f4f8]'
                        : 'bg-[#13161e] border-[#202532] text-[#b6bdce] hover:border-[#323a4f]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayer(layer.id, { visible: !layer.visible });
                        }}
                        className="p-0.5 text-[#9aa3b8] hover:text-white cursor-pointer"
                      >
                        {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-40" />}
                      </button>
                      <span className="text-[11px] font-medium truncate" dir="auto">
                        {layer.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayer(layer.id, { locked: !layer.locked });
                        }}
                        className="p-0.5 text-[#6d768a] hover:text-white cursor-pointer"
                      >
                        {layer.locked ? <Lock className="w-3 h-3 text-[#f59e0b]" /> : <Unlock className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        disabled={realIdx === project.layers.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(layer.id, 'up');
                        }}
                        className="p-0.5 text-[#6d768a] hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={realIdx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(layer.id, 'down');
                        }}
                        className="p-0.5 text-[#6d768a] hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateLayer(layer);
                        }}
                        className="p-0.5 text-[#6d768a] hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteLayer(layer.id);
                        }}
                        className="p-0.5 text-[#6d768a] hover:text-[#ef4444] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Canvas Stage — edge-to-edge full-size canvas, separated cleanly from right Layers panel */}
        <section
          className={`${
            mobileTab === 'canvas' || mobileTab === 'timeline' ? 'flex' : 'hidden'
          } lg:flex lg:order-2 flex-1 flex-col min-w-0 min-h-0 bg-[#090a0d] lg:border-x lg:border-[#1c212d]`}
        >
          <div
            ref={stageContainerRef}
            dir="ltr"
            className={`flex-1 min-h-0 flex items-center justify-center p-0 overflow-hidden relative touch-none select-none ${
              viewMode === 'canvas' ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('[data-design-hud]')) return;
              const clickedCanvas = e.target === canvasRef.current;
              if (viewMode === 'layer' && clickedCanvas) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              viewPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const pts = Array.from(viewPointersRef.current.values());
              if (pts.length === 1) {
                viewGestureRef.current = {
                  type: 'pan',
                  startX: pts[0].x,
                  startY: pts[0].y,
                  startDist: 1,
                  origZoom: viewZoomRef.current,
                  origPanX: viewPanRef.current.x,
                  origPanY: viewPanRef.current.y,
                };
              } else {
                const dx = pts[1].x - pts[0].x;
                const dy = pts[1].y - pts[0].y;
                viewGestureRef.current = {
                  type: 'pinch',
                  startX: (pts[0].x + pts[1].x) * 0.5,
                  startY: (pts[0].y + pts[1].y) * 0.5,
                  startDist: Math.max(10, Math.hypot(dx, dy)),
                  origZoom: viewZoomRef.current,
                  origPanX: viewPanRef.current.x,
                  origPanY: viewPanRef.current.y,
                };
              }
            }}
            onPointerMove={(e) => {
              if (!viewPointersRef.current.has(e.pointerId)) return;
              viewPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const g = viewGestureRef.current;
              if (!g) return;
              const pts = Array.from(viewPointersRef.current.values());
              if (g.type === 'pan' && pts.length === 1) {
                const nextPan = clampViewPan(
                  g.origPanX + (pts[0].x - g.startX),
                  g.origPanY + (pts[0].y - g.startY),
                  viewZoomRef.current
                );
                viewPanRef.current = nextPan;
                setViewPan(nextPan);
              } else if (pts.length >= 2) {
                const rect = e.currentTarget.getBoundingClientRect();
                const dx = pts[1].x - pts[0].x;
                const dy = pts[1].y - pts[0].y;
                const dist = Math.max(10, Math.hypot(dx, dy));
                const midX = (pts[0].x + pts[1].x) * 0.5;
                const midY = (pts[0].y + pts[1].y) * 0.5;
                const nextZoom = clampViewZoom(g.origZoom * (dist / Math.max(10, g.startDist)));
                const ratio = nextZoom / Math.max(0.01, g.origZoom);
                const startLX = g.startX - (rect.left + rect.width * 0.5);
                const startLY = g.startY - (rect.top + rect.height * 0.5);
                const midLX = midX - (rect.left + rect.width * 0.5);
                const midLY = midY - (rect.top + rect.height * 0.5);
                const nextPan = clampViewPan(
                  midLX - (startLX - g.origPanX) * ratio,
                  midLY - (startLY - g.origPanY) * ratio,
                  nextZoom
                );
                viewZoomRef.current = nextZoom;
                viewPanRef.current = nextPan;
                setViewZoom(nextZoom);
                setViewPan(nextPan);
              }
            }}
            onPointerUp={(e) => {
              viewPointersRef.current.delete(e.pointerId);
              if (viewPointersRef.current.size === 0) viewGestureRef.current = null;
            }}
            onPointerCancel={(e) => {
              viewPointersRef.current.delete(e.pointerId);
              if (viewPointersRef.current.size === 0) viewGestureRef.current = null;
            }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                if (viewMode === 'canvas') return;
                e.stopPropagation();
                handleCanvasPointerDown(e);
              }}
              style={{
                ...(fittedCanvasW > 0 && fittedCanvasH > 0
                  ? { width: `${fittedCanvasW}px`, height: `${fittedCanvasH}px` }
                  : { maxWidth: '100%', maxHeight: '100%' }),
                transform: `translate3d(${viewPan.x}px, ${viewPan.y}px, 0) scale(${viewZoom})`,
                transformOrigin: 'center center',
              }}
              className={`shrink-0 block touch-none will-change-transform ${
                viewMode === 'layer' ? 'cursor-move' : ''
              }`}
            />

            {/* Top-Right Three-Dot Composition Options Menu (⋮) */}
            {showPreviewControls && (
              <div
                ref={compMenuRef}
                data-design-hud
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
                      disabled={!selectedLayer || selectedLayer.locked}
                      className="w-full px-3 py-2 text-[11px] font-medium text-[#e2e8f0] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                    >
                      املأ منطقة التكوين
                    </button>
                    <button
                      type="button"
                      onClick={handleCompContain}
                      disabled={!selectedLayer || selectedLayer.locked}
                      className="w-full px-3 py-2 text-[11px] font-medium text-[#e2e8f0] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                    >
                      احتواء داخل منطقة التكوين
                    </button>
                    <div className="my-1 h-px bg-[#232938]" />
                    <button
                      type="button"
                      onClick={handleCompCenter}
                      disabled={!selectedLayer || selectedLayer.locked}
                      className="w-full px-3 py-2 text-[11px] font-medium text-[#e2e8f0] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                    >
                      توسيط الصورة
                    </button>
                    <button
                      type="button"
                      onClick={handleCompReset}
                      disabled={!selectedLayer || selectedLayer.locked}
                      className="w-full px-3 py-2 text-[11px] font-medium text-[#93c5fd] hover:bg-[#1e2636] disabled:opacity-35 disabled:cursor-not-allowed text-right transition-colors cursor-pointer"
                    >
                      إعادة ضبط الحجم والموضع
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Bottom-Left: Compact Show/Hide Toggle + Direct Layer/Canvas Mode Icon */}
            <div
              data-design-hud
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

              {showPreviewControls && (
                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === 'layer' ? 'canvas' : 'layer'))}
                  title={
                    viewMode === 'layer'
                      ? 'وضع تحريك الطبقة مباشرة (اضغط للتبديل لتحريك اللوحة)'
                      : 'وضع تحريك اللوحة (اضغط للتبديل لتحريك الطبقة)'
                  }
                  aria-label={viewMode === 'layer' ? 'تحريك الطبقة' : 'تحريك اللوحة'}
                  className={`relative w-[24px] h-[24px] flex items-center justify-center rounded border backdrop-blur-sm transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1 ${
                    viewMode === 'layer'
                      ? 'bg-[#1d283d]/85 border-[#3b82f6]/80 text-[#93c5fd]'
                      : 'bg-[#0b0d12]/72 border-[#2b3345]/80 text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  {viewMode === 'layer' ? (
                    <Move className="w-3 h-3" />
                  ) : (
                    <Hand className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>

            {/* Bottom-Right: Ultra-Compact Zoom Controls (- / % / + / Fit) */}
            {showPreviewControls && (
              <div
                data-design-hud
                dir="ltr"
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute bottom-1.5 right-1.5 z-20 flex items-center gap-0.5 p-0.5 rounded bg-[#0b0d12]/72 backdrop-blur-sm border border-[#2b3345]/80 shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
              >
                <button
                  type="button"
                  onClick={() => handleCanvasZoomStep(-0.25)}
                  disabled={viewZoom <= 0.5}
                  title="تصغير (-)"
                  aria-label="تصغير"
                  className="relative w-[20px] h-[20px] flex items-center justify-center text-[#d8dee9] hover:text-white hover:bg-[#1f2636] rounded-[3px] disabled:opacity-30 cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={handleFitCanvas}
                  title="إعادة التكبير لملاءمة الشاشة"
                  className="relative min-w-[28px] h-[20px] px-0.5 text-[9px] font-mono-tabular text-[#e2e8f0] hover:text-white rounded-[3px] hover:bg-[#1f2636] cursor-pointer text-center after:content-[''] after:absolute after:-inset-y-2 after:inset-x-0"
                >
                  {Math.round(viewZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => handleCanvasZoomStep(0.25)}
                  disabled={viewZoom >= 6}
                  title="تكبير (+)"
                  aria-label="تكبير"
                  className="relative w-[20px] h-[20px] flex items-center justify-center text-[#d8dee9] hover:text-white hover:bg-[#1f2636] rounded-[3px] disabled:opacity-30 cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={handleFitCanvas}
                  title="ملاءمة الشاشة"
                  aria-label="ملاءمة الشاشة"
                  className={`relative w-[20px] h-[20px] flex items-center justify-center rounded-[3px] cursor-pointer after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5 ${
                    viewZoom !== 1 || Math.abs(viewPan.x) > 1 || Math.abs(viewPan.y) > 1
                      ? 'bg-[#1d283d] text-[#93c5fd]'
                      : 'text-[#cbd5e1] hover:text-white hover:bg-[#1f2636]'
                  }`}
                >
                  <Maximize2 className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>

          {/* Transport Bar */}
          <div className="h-10 shrink-0 px-3 flex items-center justify-between border-t border-[#1c202b] bg-[#0d0f14]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="w-7 h-7 rounded bg-[#f2f4f8] text-[#090a0d] flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </button>
              <span className="text-xs font-mono-tabular text-[#e5e9f0]">
                {formatTimecode(time)}
              </span>
              <span className="text-xs font-mono-tabular text-[#5c657a]">
                / {formatTimecode(project.duration)}
              </span>
            </div>

            {selectedLayer && (
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#7d869c]">
                <RotateCw className="w-3 h-3" />
                <span>اسحب لتحريك العنصر · استخدم أزرار المحرر للقياس والتدوير</span>
              </div>
            )}
          </div>
        </section>

        {/* Left Layer Inspector (in RTL) */}
        <aside
          className={`${
            mobileTab === 'props' ? 'flex' : 'hidden'
          } lg:flex lg:order-3 w-full lg:w-[292px] shrink-0 flex-col lg:border-s border-[#232732] bg-[#0d0f14] min-h-0 overflow-y-auto`}
          dir="rtl"
        >
          {!selectedLayer || !selectedTransform ? (
            <div className="p-6 text-center text-xs text-[#7d869c]">
              اختر طبقة من اللوحة أو القائمة لتعديل الحركة، الحجم، الدوران، الشفافية والإطارات المفتاحية.
            </div>
          ) : (
            <div className="p-3 space-y-4">
              <div className="pb-2 border-b border-[#1d212c] flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={selectedLayer.name}
                  onChange={(e) => updateLayer(selectedLayer.id, { name: e.target.value })}
                  className="text-xs font-semibold text-[#f2f4f8] bg-transparent border-b border-transparent focus:border-[#3b82f6] focus:outline-none w-full"
                />
                <select
                  value={easing}
                  onChange={(e) => setEasing(e.target.value as EasingType)}
                  className="h-6 px-1.5 text-[10px] bg-[#151821] border border-[#232732] rounded text-[#cbd5e1] cursor-pointer"
                >
                  {EASING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Transform & Keyframes */}
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-[#cbd5e1]">
                  الحركة والتحويل
                </div>

                {/* X */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1">
                      {renderKfButton(selectedLayer, 'x', selectedTransform.x)}
                      <span className="text-[#b6bdce]">الموضع الأفقي X</span>
                    </div>
                    <span className="font-mono-tabular text-[#8b93a7]">
                      {Math.round(selectedTransform.x * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.01}
                    value={selectedTransform.x}
                    onChange={(e) =>
                      setNumericTransform(selectedLayer, 'x', Number(e.target.value))
                    }
                    className="studio-slider"
                  />
                </div>

                {/* Y */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1">
                      {renderKfButton(selectedLayer, 'y', selectedTransform.y)}
                      <span className="text-[#b6bdce]">الموضع العمودي Y</span>
                    </div>
                    <span className="font-mono-tabular text-[#8b93a7]">
                      {Math.round(selectedTransform.y * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.01}
                    value={selectedTransform.y}
                    onChange={(e) =>
                      setNumericTransform(selectedLayer, 'y', Number(e.target.value))
                    }
                    className="studio-slider"
                  />
                </div>

                {/* Independent Width & Height Scale */}
                <div className="space-y-2 pt-2 border-t border-[#1d212c]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#cbd5e1]">
                      العرض والارتفاع (W / H)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateLayer(selectedLayer.id, {
                          lockAspect: !(selectedLayer.lockAspect ?? true),
                        })
                      }
                      className={`flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border cursor-pointer ${
                        selectedLayer.lockAspect ?? true
                          ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                          : 'bg-[#141720] border-[#232732] text-[#8b93a7]'
                      }`}
                    >
                      {selectedLayer.lockAspect ?? true ? (
                        <>
                          <Link2 className="w-3 h-3" />
                          <span>مترابط</span>
                        </>
                      ) : (
                        <>
                          <Unlink2 className="w-3 h-3" />
                          <span>حر</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Width */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1">
                        {renderKfButton(selectedLayer, 'scaleX', selectedTransform.scaleX)}
                        <span className="text-[#b6bdce]">العرض W</span>
                      </div>
                      <span className="font-mono-tabular text-[#8b93a7]">
                        {Math.round(selectedTransform.scaleX * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={4}
                      step={0.01}
                      value={selectedTransform.scaleX}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (selectedLayer.lockAspect ?? true) {
                          updateLayer(selectedLayer.id, { scale: v, scaleX: v, scaleY: v });
                        } else {
                          setNumericTransform(selectedLayer, 'scaleX', v);
                        }
                      }}
                      className="studio-slider"
                    />
                  </div>

                  {/* Height */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1">
                        {renderKfButton(selectedLayer, 'scaleY', selectedTransform.scaleY)}
                        <span className="text-[#b6bdce]">الارتفاع H</span>
                      </div>
                      <span className="font-mono-tabular text-[#8b93a7]">
                        {Math.round(selectedTransform.scaleY * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={4}
                      step={0.01}
                      value={selectedTransform.scaleY}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (selectedLayer.lockAspect ?? true) {
                          updateLayer(selectedLayer.id, { scale: v, scaleX: v, scaleY: v });
                        } else {
                          setNumericTransform(selectedLayer, 'scaleY', v);
                        }
                      }}
                      className="studio-slider"
                    />
                  </div>
                </div>

                {/* Rotation 0°–360° & Flip H/V */}
                <div className="space-y-2 pt-2 border-t border-[#1d212c]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1">
                        {renderKfButton(selectedLayer, 'rotation', selectedTransform.rotation)}
                        <span className="text-[#b6bdce]">الدوران (0° - 360°)</span>
                      </div>
                      <span className="font-mono-tabular text-[#8b93a7]">
                        {Math.round(selectedTransform.rotation)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={selectedTransform.rotation}
                      onChange={(e) =>
                        setNumericTransform(selectedLayer, 'rotation', Number(e.target.value))
                      }
                      className="studio-slider"
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => setNumericTransform(selectedLayer, 'rotation', deg)}
                        className="py-1 text-[10px] font-mono-tabular bg-[#141720] border border-[#232732] rounded text-[#cbd5e1] cursor-pointer"
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX })
                      }
                      className={`min-h-[32px] flex items-center justify-center gap-1 text-[11px] rounded border cursor-pointer ${
                        selectedLayer.flipX
                          ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                          : 'bg-[#141720] border-[#232732] text-[#cbd5e1]'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                      <span>عكس أفقي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateLayer(selectedLayer.id, { flipY: !selectedLayer.flipY })
                      }
                      className={`min-h-[32px] flex items-center justify-center gap-1 text-[11px] rounded border cursor-pointer ${
                        selectedLayer.flipY
                          ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                          : 'bg-[#141720] border-[#232732] text-[#cbd5e1]'
                      }`}
                    >
                      <FlipVertical2 className="w-3.5 h-3.5" />
                      <span>عكس عمودي</span>
                    </button>
                  </div>
                </div>

                {/* Opacity, Blur & Glow */}
                <div className="space-y-2 pt-2 border-t border-[#1d212c]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1">
                        {renderKfButton(selectedLayer, 'opacity', selectedTransform.opacity)}
                        <span className="text-[#b6bdce]">الشفافية</span>
                      </div>
                      <span className="font-mono-tabular text-[#8b93a7]">
                        {Math.round(selectedTransform.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selectedTransform.opacity}
                      onChange={(e) =>
                        setNumericTransform(selectedLayer, 'opacity', Number(e.target.value))
                      }
                      className="studio-slider"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1">
                        {renderKfButton(selectedLayer, 'blur', selectedTransform.blur)}
                        <span className="text-[#b6bdce]">التمويه</span>
                      </div>
                      <span className="font-mono-tabular text-[#8b93a7]" dir="ltr">
                        {Math.round(selectedTransform.blur * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selectedTransform.blur}
                      onChange={(e) =>
                        setNumericTransform(selectedLayer, 'blur', Number(e.target.value))
                      }
                      className="studio-slider"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1">
                        {renderKfButton(selectedLayer, 'glow', selectedTransform.glow)}
                        <span className="text-[#b6bdce]">التوهج</span>
                      </div>
                      <span className="font-mono-tabular text-[#8b93a7]" dir="ltr">
                        {Math.round(selectedTransform.glow * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selectedTransform.glow}
                      onChange={(e) =>
                        setNumericTransform(selectedLayer, 'glow', Number(e.target.value))
                      }
                      className="studio-slider"
                    />
                  </div>

                  <label className="flex items-center justify-between px-2 py-1.5 bg-[#151821] border border-[#232732] rounded text-[11px]">
                    <span>لون التوهج</span>
                    <input
                      type="color"
                      value={selectedLayer.glowColor || '#38bdf8'}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { glowColor: e.target.value })
                      }
                      className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Text Controls */}
              {selectedLayer.type === 'text' && (
                <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
                  <div className="text-[11px] font-semibold text-[#cbd5e1]">
                    إعدادات النص
                  </div>
                  <textarea
                    rows={2}
                    value={selectedLayer.text || ''}
                    onChange={(e) => updateLayer(selectedLayer.id, { text: e.target.value })}
                    className="w-full p-2 text-xs bg-[#151821] border border-[#232732] rounded text-[#f2f4f8] focus:outline-none focus:border-[#3b82f6]"
                  />
                  <select
                    value={selectedLayer.fontFamily || FONT_OPTIONS[0].value}
                    onChange={(e) => updateLayer(selectedLayer.id, { fontFamily: e.target.value })}
                    className="w-full h-8 px-2 text-xs bg-[#151821] border border-[#232732] rounded text-[#f2f4f8]"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between px-2 py-1.5 bg-[#151821] border border-[#232732] rounded text-[11px]">
                      <span>لون النص</span>
                      <input
                        type="color"
                        value={selectedLayer.color || '#ffffff'}
                        onChange={(e) => updateLayer(selectedLayer.id, { color: e.target.value })}
                        className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2 py-1.5 bg-[#151821] border border-[#232732] rounded text-[11px]">
                      <span>لون الحد</span>
                      <input
                        type="color"
                        value={selectedLayer.strokeColor || '#000000'}
                        onChange={(e) => updateLayer(selectedLayer.id, { strokeColor: e.target.value })}
                        className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#b6bdce]">حجم الخط</span>
                      <span className="font-mono-tabular text-[#8b93a7]">
                        {selectedLayer.fontSize || 72}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={180}
                      value={selectedLayer.fontSize || 72}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { fontSize: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#b6bdce]">سمك الحد الخارجي</span>
                      <span className="font-mono-tabular text-[#8b93a7]">
                        {selectedLayer.strokeWidth || 0}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={18}
                      value={selectedLayer.strokeWidth || 0}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { strokeWidth: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>
                </div>
              )}

              {/* Shape Controls */}
              {selectedLayer.type === 'shape' && (
                <div className="pt-3 border-t border-[#1d212c] space-y-2">
                  <div className="text-[11px] font-semibold text-[#cbd5e1]">
                    لون الشكل
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between px-2 py-1.5 bg-[#151821] border border-[#232732] rounded text-[11px]">
                      <span>التعبئة</span>
                      <input
                        type="color"
                        value={selectedLayer.fillColor || '#3b82f6'}
                        onChange={(e) => updateLayer(selectedLayer.id, { fillColor: e.target.value })}
                        className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2 py-1.5 bg-[#151821] border border-[#232732] rounded text-[11px]">
                      <span>الإطار</span>
                      <input
                        type="color"
                        value={selectedLayer.strokeColor || '#ffffff'}
                        onChange={(e) => updateLayer(selectedLayer.id, { strokeColor: e.target.value })}
                        className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Tab Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-4 border-t border-[#1c202b] bg-[#0d0f14]">
        {(
          [
            ['canvas', 'المعاينة'],
            ['layers', 'الطبقات'],
            ['props', 'الخصائص'],
            ['timeline', 'الخط الزمني'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`py-2 text-[11px] font-medium cursor-pointer ${
              mobileTab === id
                ? 'text-[#60a5fa] bg-[#141c2c]'
                : 'text-[#8b93a7]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Multi-Track Design Timeline */}
      <div
        className={`${
          mobileTab === 'timeline' ? 'flex' : 'hidden'
        } lg:flex h-40 shrink-0 flex-col border-t border-[#232732] bg-[#0b0d12] overflow-hidden`}
      >
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="w-36 sm:w-48 shrink-0 ps-3 pe-1.5 border-e border-[#232732] bg-[#0d0f14] flex flex-col">
            <div className="h-6 border-b border-[#1c202b] px-2 flex items-center text-[10px] font-mono-tabular text-[#7d869c]" dir="ltr">
              {formatTimecode(time)}
            </div>
            <div className="flex-1 overflow-y-auto py-1">
              {[...project.layers].reverse().map((layer) => (
                <div key={layer.id} className="h-9 py-0.5">
                  <div
                    onClick={() => onSelectLayer(layer.id)}
                    className={`h-full px-2 rounded-md border flex items-center text-[11px] cursor-pointer truncate transition-colors ${
                      layer.id === selectedLayerId
                        ? 'bg-[#17243b] border-[#3b82f6] text-[#f2f4f8]'
                        : 'bg-[#11151e] border-[#202636] text-[#b6bdce] hover:border-[#323a4f]'
                    }`}
                  >
                    <span className="truncate" dir="auto">{layer.name}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div
            ref={timelineTrackRef}
            dir="ltr"
            className="flex-1 overflow-y-auto relative bg-[#090b0f]"
          >
            {/* Ruler */}
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekDesignTime(Number((pct * project.duration).toFixed(2)));
                setDragInfo({ mode: 'playhead' });
              }}
              className="h-6 sticky top-0 z-10 bg-[#0d0f14] border-b border-[#1c202b] cursor-ew-resize relative"
            >
              {Array.from({ length: Math.floor(project.duration) + 1 }).map((_, sec) => (
                <div
                  key={sec}
                  style={{ left: `${(sec / project.duration) * 100}%` }}
                  className="absolute bottom-0 h-3 border-l border-[#303748] pl-1 text-[10px] font-mono-tabular text-[#7d869c]"
                >
                  {sec}s
                </div>
              ))}
            </div>

            {/* Bars + Keyframe diamonds */}
            <div className="py-1">
            {[...project.layers].reverse().map((layer) => {
              const leftPct = (layer.startTime / project.duration) * 100;
              const widthPct = (Math.max(0.2, layer.endTime - layer.startTime) / project.duration) * 100;
              const active = layer.id === selectedLayerId;
              const allKfs = Object.values(layer.keyframes).flat() as Keyframe[];
              return (
                <div key={layer.id} className="h-9 border-b border-[#181c26] relative">
                  <div
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectLayer(layer.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragInfo({
                        mode: 'bar-move',
                        layerId: layer.id,
                        startX: e.clientX,
                        origStart: layer.startTime,
                        origEnd: layer.endTime,
                      });
                    }}
                    className={`absolute top-1 bottom-1 rounded-sm border flex items-center px-1.5 cursor-grab overflow-hidden ${
                      active
                        ? 'bg-[#1f3354] border-[#3b82f6] text-white'
                        : 'bg-[#171c29] border-[#2e364a] text-[#a3acbf]'
                    }`}
                  >
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragInfo({
                          mode: 'bar-start',
                          layerId: layer.id,
                          startX: e.clientX,
                          origStart: layer.startTime,
                          origEnd: layer.endTime,
                        });
                      }}
                      className="absolute left-0 inset-y-0 w-2 cursor-ew-resize hover:bg-[#3b82f6]/60"
                    />
                    <span className="text-[10px] truncate pointer-events-none px-1">
                      {layer.name}
                    </span>
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragInfo({
                          mode: 'bar-end',
                          layerId: layer.id,
                          startX: e.clientX,
                          origStart: layer.startTime,
                          origEnd: layer.endTime,
                        });
                      }}
                      className="absolute right-0 inset-y-0 w-2 cursor-ew-resize hover:bg-[#3b82f6]/60"
                    />
                  </div>

                  {allKfs.map((kf) => (
                    <button
                      key={kf.id}
                      type="button"
                      onClick={() => seekDesignTime(kf.time)}
                      style={{ left: `${(kf.time / project.duration) * 100}%` }}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[5] w-2.5 h-2.5 rotate-45 bg-[#f59e0b] border border-[#090a0d] cursor-pointer"
                    />
                  ))}
                </div>
              );
            })}
            </div>

            {/* Playhead */}
            <div
              style={{ left: `${(time / project.duration) * 100}%` }}
              className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#ef4444] z-20"
            />
          </div>
        </div>
      </div>

      {/* New Project Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowNewModal(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-sm bg-[#11141c] border border-[#272c3a] rounded-lg p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#f2f4f8]">
                إنشاء مشروع تصميم جديد
              </h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 text-[#7d869c] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="اسم المشروع"
                className="w-full h-9 px-3 text-xs bg-[#151821] border border-[#232732] rounded text-[#f2f4f8]"
              />

              <div className="grid grid-cols-5 gap-1.5">
                {(['1:1', '9:16', '16:9', '4:5', '3:4'] as AspectRatioOption[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setNewRatio(r)}
                    className={`py-2 text-xs font-mono-tabular rounded border cursor-pointer ${
                      newRatio === r
                        ? 'bg-[#17243b] border-[#3b82f6] text-white'
                        : 'bg-[#151821] border-[#232732] text-[#8b93a7]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-[#b6bdce]">المدة</span>
                <select
                  value={newDuration}
                  onChange={(e) => setNewDuration(Number(e.target.value))}
                  className="h-8 px-2 bg-[#151821] border border-[#232732] rounded text-[#f2f4f8]"
                >
                  {[4, 6, 8, 12, 16, 20].map((d) => (
                    <option key={d} value={d}>
                      {d} ثوانٍ
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center justify-between px-2.5 py-2 bg-[#151821] border border-[#232732] rounded">
                  <span>خلفية ١</span>
                  <input
                    type="color"
                    value={newBg}
                    onChange={(e) => setNewBg(e.target.value)}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between px-2.5 py-2 bg-[#151821] border border-[#232732] rounded">
                  <span>تدرج ٢</span>
                  <input
                    type="color"
                    value={newBgGrad}
                    onChange={(e) => setNewBgGrad(e.target.value)}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCreateNewProject}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] rounded-md cursor-pointer"
            >
              إنشاء المشروع
            </button>
          </div>
        </div>
      )}

      {/* Media Picker Modal */}
      {showMediaPicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowMediaPicker(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-xl max-h-[80dvh] flex flex-col bg-[#11141c] border border-[#272c3a] rounded-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#232732] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#f2f4f8]">
                إضافة صورة أو فيديو للتصميم
              </h3>
              <button
                type="button"
                onClick={() => setShowMediaPicker(false)}
                className="p-1 text-[#7d869c] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="aspect-video flex flex-col items-center justify-center gap-1 border border-dashed border-[#343c50] rounded hover:border-[#3b82f6] text-xs text-[#93c5fd] cursor-pointer"
              >
                <ImagePlus className="w-5 h-5" />
                <span>من المعرض</span>
              </button>
              {mediaList.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addMediaLayer(m)}
                  className="group rounded overflow-hidden border border-[#232732] hover:border-[#3b82f6] bg-[#151821] text-right cursor-pointer"
                >
                  <div className="aspect-video bg-[#090a0d] checkerboard-bg overflow-hidden">
                    {m.type === 'video' ? (
                      <video src={m.src} muted playsInline className="w-full h-full object-cover" />
                    ) : (
                      <img src={m.src} alt={m.name} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="px-2 py-1 text-[10px] font-medium text-[#e2e8f0] truncate">
                    {m.name}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
