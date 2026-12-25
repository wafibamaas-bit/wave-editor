import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  computeImageSwingAtTime,
  evaluateRecordedRipplesAtTime,
} from './imageSwing';
import { SwingMirrorRenderer } from './swingRenderer';
import {
  AspectRatioOption,
  BackRippleSettings,
  CustomDimensions,
  ImageSwingSettings,
  MediaAsset,
} from '../types/editor';

export interface BackVideoExportOptions {
  media: MediaAsset;
  swing: ImageSwingSettings;
  ripple?: BackRippleSettings;
  aspectRatio: AspectRatioOption;
  customDims: CustomDimensions;
  fitMode: 'contain' | 'cover';
  duration: number;
  fps: number;
  bitrateMbps?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface BackVideoExportResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  duration: number;
  fps: number;
}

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

const CANDIDATE_AVC_CODECS = [
  'avc1.64002a', // High Profile Level 4.2 (supports up to 1080p60)
  'avc1.640028', // High Profile Level 4.0 (supports 1080p30)
  'avc1.4d002a', // Main Profile Level 4.2
  'avc1.4d0028', // Main Profile Level 4.0
  'avc1.420028', // Baseline Profile Level 4.0
  'avc1.42E01F', // Baseline Profile Level 3.1
];

export function resolveBackExportDimensions(
  aspectRatio: AspectRatioOption,
  customDims: CustomDimensions
): { width: number; height: number } {
  const raw =
    aspectRatio === 'custom'
      ? {
          w: Math.max(256, Math.min(2160, Math.round(customDims.width) || 1080)),
          h: Math.max(256, Math.min(2160, Math.round(customDims.height) || 1080)),
        }
      : ASPECT_RATIO_DIMENSIONS[aspectRatio];

  let w = raw.w;
  let h = raw.h;
  const maxSide = Math.max(w, h);
  if (maxSide > 1920) {
    const scale = 1920 / maxSide;
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }
  // H.264 requires even pixel dimensions
  w = Math.max(2, w & ~1);
  h = Math.max(2, h & ~1);
  return { width: w, height: h };
}

function loadExportImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (
      typeof window !== 'undefined' &&
      src.startsWith('http') &&
      !src.startsWith(window.location.origin)
    ) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // decode may reject on SVG/edge cases even when onload succeeded
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error('تعذّر تحميل الصورة لتصدير الفيديو.'));
    img.src = src;
  });
}

function loadExportVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    if (
      typeof window !== 'undefined' &&
      src.startsWith('http') &&
      !src.startsWith(window.location.origin)
    ) {
      vid.crossOrigin = 'anonymous';
    }
    const onReady = () => {
      cleanup();
      resolve(vid);
    };
    const onErr = () => {
      cleanup();
      reject(new Error('تعذّر تحميل الفيديو لتصدير التأثير.'));
    };
    const cleanup = () => {
      vid.removeEventListener('loadeddata', onReady);
      vid.removeEventListener('error', onErr);
    };
    vid.addEventListener('loadeddata', onReady);
    vid.addEventListener('error', onErr);
    vid.src = src;
    vid.load();
  });
}

function seekVideoElement(vid: HTMLVideoElement, targetSec: number): Promise<void> {
  const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
  const clamped = dur > 0 ? Math.min(Math.max(0, targetSec % dur), Math.max(0, dur - 0.01)) : 0;
  if (Math.abs(vid.currentTime - clamped) < 0.008 && vid.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      vid.removeEventListener('seeked', finish);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, 350);
    vid.addEventListener('seeked', finish, { once: true });
    try {
      vid.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

async function findSupportedAvcConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return null;
  }
  for (const codec of CANDIDATE_AVC_CODECS) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      avc: { format: 'avc' },
    };
    try {
      const res = await VideoEncoder.isConfigSupported(config);
      if (res.supported) {
        return res.config ?? config;
      }
    } catch {
      // try next profile
    }
  }
  return null;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('تم إلغاء التصدير.', 'AbortError');
  }
}

export async function exportBackSwingVideo(
  options: BackVideoExportOptions
): Promise<BackVideoExportResult> {
  const {
    media,
    swing,
    ripple,
    aspectRatio,
    customDims,
    fitMode,
    duration,
    fps,
    bitrateMbps = 12,
    onProgress,
    signal,
  } = options;

  throwIfAborted(signal);

  const safeDuration = Math.max(0.5, duration);
  const safeFps = Math.max(15, Math.min(60, Math.round(fps)));
  const { width, height } = resolveBackExportDimensions(aspectRatio, customDims);
  const bitrate = Math.round(Math.max(4, Math.min(24, bitrateMbps)) * 1_000_000);

  // Create isolated offscreen WebGL canvas so preview remains uninterrupted
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  let renderer: SwingMirrorRenderer | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let imgEl: HTMLImageElement | null = null;

  try {
    renderer = new SwingMirrorRenderer(canvas);

    let srcWidth = media.width || width;
    let srcHeight = media.height || height;

    if (media.type === 'video') {
      videoEl = await loadExportVideo(media.src);
      srcWidth = videoEl.videoWidth || srcWidth;
      srcHeight = videoEl.videoHeight || srcHeight;
      renderer.uploadSource(videoEl);
    } else {
      imgEl = await loadExportImage(media.src);
      srcWidth = imgEl.naturalWidth || srcWidth;
      srcHeight = imgEl.naturalHeight || srcHeight;
      renderer.uploadSource(imgEl);
    }

    throwIfAborted(signal);

    const drawFrameAtTime = async (t: number) => {
      if (videoEl) {
        await seekVideoElement(videoEl, t);
      }
      const source = videoEl ?? imgEl;
      if (!source || !renderer) return;

      const st = computeImageSwingAtTime(swing, t);
      const ripEnabled = Boolean(ripple?.enabled);
      const evaluatedRipple =
        ripEnabled && ripple ? evaluateRecordedRipplesAtTime(ripple, t) : null;

      renderer.render({
        source,
        srcWidth,
        srcHeight,
        stageWidth: width,
        stageHeight: height,
        fitMode,
        mirrorEdges: (swing.enabled && swing.mirrorEdges) || ripEnabled,
        pivotX: st.pivotX,
        pivotY: st.pivotY,
        translateXPct: st.translateXPct,
        translateYPct: st.translateYPct,
        rotateDeg: st.rotateDeg,
        scale: st.scale,
        uploadTexture: Boolean(videoEl),
        ripple:
          ripEnabled && ripple && evaluatedRipple
            ? {
                enabled: true,
                strength: ripple.strength,
                speed: ripple.speed,
                size: ripple.size,
                ambientFlow: 0,
                timeSec: t,
                nowMs: t * 1000,
                touchPos: evaluatedRipple.touchPos,
                touchActive: evaluatedRipple.touchActive,
                ripples: evaluatedRipple.nodes,
              }
            : undefined,
      });
    };

    // Preferred path: WebCodecs H.264 + mp4-muxer (deterministic, frame-exact MP4)
    const avcConfig = await findSupportedAvcConfig(width, height, safeFps, bitrate);
    if (avcConfig && typeof VideoFrame !== 'undefined') {
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: 'avc',
          width,
          height,
          frameRate: safeFps,
        },
        fastStart: 'in-memory',
      });

      let encoderError: unknown = null;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          muxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderError = err;
        },
      });
      encoder.configure(avcConfig);

      const totalFrames = Math.max(2, Math.round(safeDuration * safeFps));
      const frameDurationUs = Math.round(1_000_000 / safeFps);

      try {
        for (let i = 0; i < totalFrames; i++) {
          throwIfAborted(signal);
          if (encoderError) throw encoderError;

          const t = i / safeFps;
          await drawFrameAtTime(t);

          while (encoder.encodeQueueSize > 8) {
            throwIfAborted(signal);
            if (encoderError) throw encoderError;
            await new Promise((r) => window.setTimeout(r, 6));
          }

          const timestampUs = Math.round((i * 1_000_000) / safeFps);
          const frame = new VideoFrame(canvas, {
            timestamp: timestampUs,
            duration: frameDurationUs,
          });
          try {
            encoder.encode(frame, { keyFrame: i === 0 || i % safeFps === 0 });
          } finally {
            frame.close();
          }

          if (onProgress) {
            onProgress(Math.min(97, Math.round(((i + 1) / totalFrames) * 97)));
          }

          if (i % 4 === 0) {
            await new Promise((r) => window.setTimeout(r, 0));
          }
        }

        throwIfAborted(signal);
        if (encoderError) throw encoderError;
        await encoder.flush();
        if (encoderError) throw encoderError;
      } finally {
        try {
          if (encoder.state !== 'closed') encoder.close();
        } catch {
          // ignore
        }
      }

      muxer.finalize();
      if (onProgress) onProgress(100);

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      return {
        blob,
        mimeType: 'video/mp4',
        extension: 'mp4',
        width,
        height,
        duration: safeDuration,
        fps: safeFps,
      };
    }

    // Fallback path: MediaRecorder (preferring native video/mp4 if supported, else WebM)
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      throw new Error('تصدير الفيديو غير مدعوم في هذا المتصفح.');
    }

    const mimeCandidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=h264',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const chosenMime =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const isMp4Fallback = chosenMime.startsWith('video/mp4');

    // Render frame 0 before starting captureStream
    await drawFrameAtTime(0);

    const stream = canvas.captureStream(safeFps);
    const recorder = new MediaRecorder(stream, {
      mimeType: chosenMime,
      videoBitsPerSecond: bitrate,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stopPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: chosenMime }));
      recorder.onerror = () => reject(new Error('تعذّر تسجيل الفيديو أثناء التصدير.'));
    });

    recorder.start(100);

    const totalMs = safeDuration * 1000;
    const startMs = performance.now();

    try {
      while (true) {
        throwIfAborted(signal);
        const elapsedMs = performance.now() - startMs;
        if (elapsedMs >= totalMs) {
          await drawFrameAtTime(safeDuration);
          if (onProgress) onProgress(98);
          break;
        }
        const t = elapsedMs / 1000;
        await drawFrameAtTime(t);
        if (onProgress) {
          onProgress(Math.min(97, Math.round((elapsedMs / totalMs) * 97)));
        }
        await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));
      }
    } finally {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }

    const blob = await stopPromise;
    if (onProgress) onProgress(100);

    return {
      blob,
      mimeType: chosenMime,
      extension: isMp4Fallback ? 'mp4' : 'webm',
      width,
      height,
      duration: safeDuration,
      fps: safeFps,
    };
  } finally {
    if (renderer) renderer.dispose();
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch {
        // ignore
      }
    }
  }
}
