import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EFFECTS_LIBRARY, EFFECTS_MAP } from './data/effectsLibrary';
import { SAMPLE_MEDIA } from './data/sampleMedia';
import {
  AudioExtractError,
  createAudioWavUrl,
  extractAudioLocally,
  registerMediaFile,
  releaseAudioBuffer,
  resolveRegisteredMediaFile,
  resumeSharedAudioContext,
  TimelineAudioMixer,
  unregisterMediaFile,
} from './engine/audioEngine';
import {
  exportBackSwingVideo,
  resolveBackExportDimensions,
} from './engine/backVideoExporter';
import { createDefaultBackRipple, createDefaultImageSwing } from './engine/imageSwing';
import {
  createDefaultMediaTransform,
  findKeyframeAtTime,
} from './engine/keyframes';
import { clearThumbnailCache, WaveWebGLEngine } from './engine/webglEngine';
import {
  AnimatableParamKey,
  AppliedEffect,
  AspectRatioOption,
  AudioTrack,
  BackRippleSettings,
  BlendMode,
  CustomDimensions,
  DesignLayer,
  DesignProject,
  EasingType,
  EffectDefinition,
  EffectParams,
  ImageSwingSettings,
  Keyframe,
  MediaAsset,
  MediaTransform,
  ProjectMode,
  SelectedKeyframeRef,
  TouchRipplePoint,
  TransformAnimatableKey,
  WorkspaceSection,
} from './types/editor';
import { BackStudio } from './components/BackStudio';
import { CutoutStudio } from './components/CutoutStudio';
import { DesignStudio } from './components/DesignStudio';
import { EffectsBrowser } from './components/EffectsBrowser';
import { ExportModal } from './components/ExportModal';
import {
  ExtractAudioModal,
  StartExtractRequest,
} from './components/ExtractAudioModal';
import { InspectorPanel } from './components/InspectorPanel';
import { MediaBinStudio } from './components/MediaBinStudio';
import { PreviewViewport } from './components/PreviewViewport';
import { MobileScrubberStrip, TimelineDock } from './components/TimelineDock';
import { MobileSectionBar, TopBar } from './components/TopBar';

const FAVORITES_KEY = 'wave_editor_favorites_v1';

function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function createInitialEffects(): AppliedEffect[] {
  return [];
}

function createInitialDesignProject(): DesignProject {
  const sampleHero = SAMPLE_MEDIA[0];
  return {
    id: 'design-default',
    name: 'تصميم جديد',
    aspectRatio: '1:1',
    duration: 6,
    backgroundColor: '#090a0d',
    backgroundGradientTo: '#142038',
    layers: [
      {
        id: 'dl-photo',
        name: sampleHero.name,
        type: 'image',
        visible: true,
        locked: false,
        startTime: 0,
        endTime: 6,
        blendMode: 'normal',
        x: 0,
        y: 0.08,
        scale: 1.05,
        rotation: 0,
        opacity: 1,
        src: sampleHero.src,
        mediaId: sampleHero.id,
        keyframes: {
          scale: [
            { id: 'dkf-s1', time: 0, value: 0.92, easing: 'ease-out' },
            { id: 'dkf-s2', time: 6, value: 1.12, easing: 'linear' },
          ],
        },
      },
      {
        id: 'dl-title',
        name: 'عنوان رئيسي',
        type: 'text',
        visible: true,
        locked: false,
        startTime: 0.3,
        endTime: 6,
        blendMode: 'normal',
        x: 0,
        y: -0.52,
        scale: 1,
        rotation: 0,
        opacity: 1,
        text: 'WAVE EDITOR',
        fontSize: 72,
        fontFamily: '"Bricolage Grotesque", "IBM Plex Sans Arabic", sans-serif',
        fontWeight: '700',
        color: '#ffffff',
        strokeColor: '#090a0d',
        strokeWidth: 4,
        shadowBlur: 24,
        textAlign: 'center',
        keyframes: {
          opacity: [
            { id: 'dkf-o1', time: 0.3, value: 0, easing: 'ease-out' },
            { id: 'dkf-o2', time: 1.1, value: 1, easing: 'linear' },
          ],
          y: [
            { id: 'dkf-y1', time: 0.3, value: -0.68, easing: 'ease-out' },
            { id: 'dkf-y2', time: 1.1, value: -0.52, easing: 'linear' },
          ],
        },
      },
    ],
  };
}

export default function App() {
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('effects');
  const [mobileEffectsTab, setMobileEffectsTab] = useState<
    'timeline' | 'controls' | 'effects'
  >('timeline');

  const [mediaLibrary, setMediaLibrary] = useState<MediaAsset[]>(SAMPLE_MEDIA);
  const [projectMode, setProjectMode] = useState<ProjectMode>('video');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('1:1');
  const [customDims, setCustomDims] = useState<CustomDimensions>({
    width: 1080,
    height: 1080,
  });
  const [media, setMedia] = useState<MediaAsset>(SAMPLE_MEDIA[0]);
  const [cutoutInitialMediaId, setCutoutInitialMediaId] = useState<string>(
    SAMPLE_MEDIA[1].id
  );
  const [duration, setDuration] = useState<number>(8);
  const [timelineTime, setTimelineTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loop, setLoop] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [beatMarkersEnabled, setBeatMarkersEnabled] = useState<boolean>(false);
  const [defaultEasing, setDefaultEasing] = useState<EasingType>('ease-in-out');

  // Effects Stack & Base Media Transform State
  const [effects, setEffects] = useState<AppliedEffect[]>(() =>
    createInitialEffects()
  );
  const [imageSwing, setImageSwing] = useState<ImageSwingSettings>(() =>
    createDefaultImageSwing()
  );
  const [backRipple, setBackRipple] = useState<BackRippleSettings>(() =>
    createDefaultBackRipple()
  );
  const [backMediaFit, setBackMediaFit] = useState<'contain' | 'cover'>('contain');
  const [isRippleRecording, setIsRippleRecording] = useState<boolean>(false);
  const [rippleRecordSessionId, setRippleRecordSessionId] = useState<number>(0);
  const isRippleRecordingRef = useRef<boolean>(false);
  isRippleRecordingRef.current = isRippleRecording;
  const [mediaTransform, setMediaTransform] = useState<MediaTransform>(() =>
    createDefaultMediaTransform()
  );
  const [selectedLayerTarget, setSelectedLayerTarget] = useState<'media' | 'effect' | 'audio'>(
    'media'
  );
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [extractModalOpen, setExtractModalOpen] = useState<boolean>(false);
  const [extractInitialVideo, setExtractInitialVideo] = useState<MediaAsset | null>(null);
  const [extractJob, setExtractJob] = useState<{
    id: number;
    name: string;
    progress: number;
    status: string;
    state: 'running' | 'done' | 'error';
  } | null>(null);
  const extractAbortRef = useRef<AbortController | null>(null);
  const extractJobIdRef = useRef<number>(0);
  const extractDismissTimerRef = useRef<number | null>(null);
  const [historyPast, setHistoryPast] = useState<AppliedEffect[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<AppliedEffect[][]>([]);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [selectedKeyframe, setSelectedKeyframe] =
    useState<SelectedKeyframeRef | null>(null);

  // Design Studio State
  const [designProject, setDesignProject] = useState<DesignProject>(() =>
    createInitialDesignProject()
  );
  const [selectedDesignLayerId, setSelectedDesignLayerId] = useState<string | null>(
    'dl-title'
  );

  // Live preview state (preview before applying!)
  const [previewEffect, setPreviewEffect] = useState<EffectDefinition | null>(
    null
  );
  const [previewDraft, setPreviewDraft] = useState<AppliedEffect | null>(null);
  const [rippleTouchEnabled, setRippleTouchEnabled] = useState<boolean>(true);

  // Favorites persisted in localStorage
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(FAVORITES_KEY);
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // ignore
    }
    return [
      'football-editing-stadium-floodlights',
      'football-editing-goal-impact-shake',
      'neon-glow-electric-halo',
      'rgb-glitch-chromatic-split',
    ];
  });

  const [exportOpen, setExportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timelineTimeRef = useRef<number>(0);
  const audioMixerRef = useRef<TimelineAudioMixer | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const engineRef = useRef<WaveWebGLEngine | null>(null);
  const [sourceSnap, setSourceSnap] = useState<
    HTMLImageElement | HTMLCanvasElement | null
  >(null);
  const [sourceKey, setSourceKey] = useState<string>(SAMPLE_MEDIA[0].id);

  // Persist favorites
  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // ignore
    }
  }, [favorites]);

  const commitEffects = useCallback(
    (updater: (prev: AppliedEffect[]) => AppliedEffect[], recordHistory = true) => {
      setEffects((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setHistoryPast((p) => [...p.slice(-29), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((f) => [effects, ...f]);
      setEffects(previous);
      return past.slice(0, -1);
    });
  }, [effects]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((p) => [...p, effects]);
      setEffects(next);
      return future.slice(1);
    });
  }, [effects]);

  useEffect(() => {
    timelineTimeRef.current = timelineTime;
  }, [timelineTime]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const mixer = new TimelineAudioMixer();
    audioMixerRef.current = mixer;
    return () => {
      mixer.stopAll();
    };
  }, []);

  // Keep extracted Web Audio tracks synchronized with timeline play/pause/edits
  useEffect(() => {
    const mixer = audioMixerRef.current;
    if (!mixer) return;
    if (!isPlaying || (activeSection !== 'effects' && activeSection !== 'back') || audioTracks.length === 0) {
      mixer.stopAll();
      return;
    }
    mixer.startFrom(audioTracks, timelineTimeRef.current, playbackSpeed);
  }, [activeSection, audioTracks, isPlaying, playbackSpeed]);

  const seekTimeline = useCallback(
    (nextTime: number) => {
      const clamped = Math.max(0, Math.min(duration, nextTime));
      timelineTimeRef.current = clamped;
      setTimelineTime(clamped);
      if (isPlayingRef.current && audioTracks.length > 0) {
        audioMixerRef.current?.startFrom(audioTracks, clamped, playbackSpeed);
      }
    },
    [audioTracks, duration, playbackSpeed]
  );

  const handleOpenExtractAudio = useCallback((initialVideo?: MediaAsset | null) => {
    setExtractInitialVideo(initialVideo ?? null);
    setExtractModalOpen(true);
  }, []);

  const handleCancelExtractAudio = useCallback(() => {
    if (extractAbortRef.current) {
      extractAbortRef.current.abort();
      extractAbortRef.current = null;
    }
    if (extractDismissTimerRef.current) {
      window.clearTimeout(extractDismissTimerRef.current);
      extractDismissTimerRef.current = null;
    }
    setExtractJob(null);
  }, []);

  const handleStartExtractAudio = useCallback(
    (req: StartExtractRequest) => {
      // Cancel any prior in-flight job cleanly
      if (extractAbortRef.current) {
        extractAbortRef.current.abort();
      }
      if (extractDismissTimerRef.current) {
        window.clearTimeout(extractDismissTimerRef.current);
        extractDismissTimerRef.current = null;
      }

      const jobId = ++extractJobIdRef.current;
      const controller = new AbortController();
      extractAbortRef.current = controller;

      setExtractJob({
        id: jobId,
        name: req.labelName,
        progress: 4,
        status: 'جارٍ بدء الاستخراج...',
        state: 'running',
      });

      void (async () => {
        try {
          const extractionSource =
            typeof req.source === 'string'
              ? resolveRegisteredMediaFile(req.sourceMediaId) ??
                resolveRegisteredMediaFile(req.source) ??
                req.source
              : req.source;
          const result = await extractAudioLocally(
            extractionSource,
            (label, pct) => {
              if (extractJobIdRef.current !== jobId) return;
              setExtractJob({
                id: jobId,
                name: req.labelName,
                progress: pct,
                status: label,
                state: 'running',
              });
            },
            controller.signal
          );

          if (extractJobIdRef.current !== jobId || controller.signal.aborted) {
            releaseAudioBuffer(result.bufferId);
            return;
          }

          const track: AudioTrack = {
            id: uid('aud'),
            name: `صوت - ${req.labelName}`,
            sourceMediaId: req.sourceMediaId,
            sourceMediaName: req.labelName,
            audioUrl: result.audioUrl,
            bufferId: result.bufferId,
            originalDuration: result.duration,
            sourceOffset: 0,
            startTime: 0,
            endTime: result.duration,
            volume: 1,
            muted: false,
            fadeIn: 0,
            fadeOut: 0,
            waveform: result.waveform,
            sampleRate: result.sampleRate,
            channels: result.channels,
          };

          // Immediately add extracted audio track as a separate timeline layer
          setAudioTracks((prev) => [...prev, track]);
          setSelectedAudioId(track.id);
          setSelectedLayerTarget('audio');
          setPreviewEffect(null);
          setPreviewDraft(null);
          setDuration((prevDur) => Math.max(prevDur, Math.ceil(track.endTime)));

          if (req.muteOriginalVideo && req.matchedCurrentVideo) {
            setMediaTransform((prev) => ({ ...prev, audioMuted: true }));
          }

          setExtractJob({
            id: jobId,
            name: req.labelName,
            progress: 100,
            status: `تمت الإضافة (${result.duration.toFixed(1)}ث${
              result.codecLabel ? ` · ${result.codecLabel}` : ''
            })`,
            state: 'done',
          });
          extractAbortRef.current = null;
          extractDismissTimerRef.current = window.setTimeout(() => {
            if (extractJobIdRef.current === jobId) {
              setExtractJob(null);
            }
          }, 2200);
        } catch (err) {
          if (extractJobIdRef.current !== jobId) return;
          extractAbortRef.current = null;
          if (err instanceof AudioExtractError && err.code === 'cancelled') {
            setExtractJob(null);
            return;
          }
          const message =
            err instanceof AudioExtractError
              ? err.message
              : 'تعذّر استخراج الصوت من هذا الفيديو.';
          setExtractJob({
            id: jobId,
            name: req.labelName,
            progress: 0,
            status: message,
            state: 'error',
          });
        }
      })();
    },
    []
  );

  const handleSelectAudio = useCallback((id: string) => {
    setSelectedAudioId(id);
    setSelectedLayerTarget('audio');
    setPreviewEffect(null);
    setPreviewDraft(null);
  }, []);

  const handleUpdateAudio = useCallback((id: string, patch: Partial<AudioTrack>) => {
    setAudioTracks((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...patch };
        const clipLen = Math.max(0.15, next.endTime - next.startTime);
        next.fadeIn = Math.max(0, Math.min(clipLen, next.fadeIn));
        next.fadeOut = Math.max(0, Math.min(clipLen, next.fadeOut));
        return next;
      })
    );
  }, []);

  const handleToggleAudioMute = useCallback((id: string) => {
    setAudioTracks((prev) =>
      prev.map((a) => (a.id === id ? { ...a, muted: !a.muted } : a))
    );
  }, []);

  const handleMoveOrTrimAudio = useCallback(
    (
      id: string,
      patch: Partial<Pick<AudioTrack, 'startTime' | 'endTime' | 'sourceOffset'>>
    ) => {
      setAudioTracks((prev) =>
        prev.map((a) => {
          if (a.id !== id) return a;
          const next = { ...a, ...patch };
          const clipLen = Math.max(0.15, next.endTime - next.startTime);
          next.fadeIn = Math.min(next.fadeIn, clipLen);
          next.fadeOut = Math.min(next.fadeOut, clipLen);
          return next;
        })
      );
    },
    []
  );

  const handleSplitAudio = useCallback((id: string) => {
    const splitAt = Number(timelineTimeRef.current.toFixed(2));
    setAudioTracks((prev) => {
      const idx = prev.findIndex((a) => a.id === id);
      if (idx === -1) return prev;
      const target = prev[idx];
      if (splitAt <= target.startTime + 0.15 || splitAt >= target.endTime - 0.15) {
        return prev;
      }
      const leftLen = Number((splitAt - target.startTime).toFixed(2));
      const rightLen = Number((target.endTime - splitAt).toFixed(2));
      const leftPart: AudioTrack = {
        ...target,
        endTime: splitAt,
        fadeOut: 0,
        fadeIn: Math.min(target.fadeIn, leftLen),
      };
      const rightPart: AudioTrack = {
        ...target,
        id: uid('aud'),
        name: `${target.name} (2)`,
        startTime: splitAt,
        sourceOffset: Number((target.sourceOffset + leftLen).toFixed(2)),
        fadeIn: 0,
        fadeOut: Math.min(target.fadeOut, rightLen),
      };
      const copy = [...prev];
      copy.splice(idx, 1, leftPart, rightPart);
      setSelectedAudioId(rightPart.id);
      return copy;
    });
  }, []);

  const handleDuplicateAudio = useCallback(
    (id: string) => {
      setAudioTracks((prev) => {
        const target = prev.find((a) => a.id === id);
        if (!target) return prev;
        const len = Math.max(0.15, target.endTime - target.startTime);
        const start = Number(target.endTime.toFixed(2));
        const end = Number((start + len).toFixed(2));
        const dup: AudioTrack = {
          ...target,
          id: uid('aud'),
          name: `${target.name} (نسخة)`,
          startTime: start,
          endTime: end,
        };
        if (end > duration) {
          setDuration(Math.ceil(end));
        }
        setSelectedAudioId(dup.id);
        setSelectedLayerTarget('audio');
        return [...prev, dup];
      });
    },
    [duration]
  );

  const handleDeleteAudio = useCallback((id: string) => {
    setAudioTracks((prev) => {
      const target = prev.find((a) => a.id === id);
      const next = prev.filter((a) => a.id !== id);
      if (target) {
        if (target.audioUrl && !next.some((a) => a.audioUrl === target.audioUrl)) {
          try {
            URL.revokeObjectURL(target.audioUrl);
          } catch {
            // ignore
          }
        }
        if (!next.some((a) => a.bufferId === target.bufferId)) {
          releaseAudioBuffer(target.bufferId);
        }
      }
      if (selectedAudioId === id) {
        if (next.length > 0) {
          setSelectedAudioId(next[next.length - 1].id);
        } else {
          setSelectedAudioId(null);
          setSelectedLayerTarget('media');
        }
      }
      return next;
    });
  }, [selectedAudioId]);

  const handleDownloadAudioWav = useCallback(
    async (id: string) => {
      const target = audioTracks.find((a) => a.id === id);
      if (!target) return;
      try {
        let url = target.audioUrl;
        if (!url) {
          url = await createAudioWavUrl(target.bufferId);
          setAudioTracks((prev) =>
            prev.map((a) => (a.bufferId === target.bufferId ? { ...a, audioUrl: url } : a))
          );
        }
        const a = document.createElement('a');
        a.href = url;
        a.download = `${target.name}.wav`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch {
        setExtractJob({
          id: ++extractJobIdRef.current,
          name: target.name,
          progress: 0,
          status: 'تعذّر تجهيز ملف WAV للتنزيل.',
          state: 'error',
        });
      }
    },
    [audioTracks]
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      audioMixerRef.current?.stopAll();
      return;
    }
    void resumeSharedAudioContext();
    const vid = videoRef.current;
    const atProjectEnd = timelineTimeRef.current >= Math.max(0, duration - 0.001);
    const atVideoEnd =
      media.type === 'video' &&
      Boolean(
        vid &&
          (vid.ended ||
            (Number.isFinite(vid.duration) &&
              vid.duration > 0 &&
              timelineTimeRef.current >= vid.duration - 0.02))
      );
    if (atProjectEnd || atVideoEnd) {
      timelineTimeRef.current = 0;
      setTimelineTime(0);
      if (vid && media.type === 'video') {
        try {
          vid.currentTime = 0;
        } catch {
          // ignore
        }
      }
    }
    setIsPlaying(true);
  }, [duration, isPlaying, media.type]);

  const handleVideoEnded = useCallback(() => {
    if (loop && !isRippleRecordingRef.current) return;
    const vid = videoRef.current;
    const finalTime =
      vid && Number.isFinite(vid.duration) && vid.duration > 0
        ? Math.min(duration, vid.duration)
        : duration;
    timelineTimeRef.current = finalTime;
    setTimelineTime(finalTime);
    setIsPlaying(false);
    if (isRippleRecordingRef.current) {
      setIsRippleRecording(false);
    }
    if (vid && !vid.paused) {
      vid.pause();
    }
  }, [duration, loop]);

  // Real 60fps requestAnimationFrame playback loop for Effects & باك sections
  useEffect(() => {
    if (!isPlaying || (activeSection !== 'effects' && activeSection !== 'back')) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000) * playbackSpeed;
      lastTs = now;
      const next = timelineTimeRef.current + dt;
      if (next >= duration) {
        if (loop && !isRippleRecordingRef.current) {
          const wrapped = duration > 0 ? next % duration : 0;
          timelineTimeRef.current = wrapped;
          setTimelineTime(wrapped);
          rafId = requestAnimationFrame(tick);
        } else {
          timelineTimeRef.current = duration;
          setTimelineTime(duration);
          setIsPlaying(false);
          if (isRippleRecordingRef.current) {
            setIsRippleRecording(false);
          }
          const vid = videoRef.current;
          if (vid && !vid.paused) {
            vid.pause();
          }
        }
        return;
      }
      timelineTimeRef.current = next;
      setTimelineTime(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeSection, duration, isPlaying, loop, playbackSpeed]);

  // Multi-file import supporting phone gallery photos & videos
  const handleImportFiles = useCallback(
    (filesInput: FileList | File[]) => {
      const files = Array.from(filesInput);
      if (files.length === 0) return;

      files.forEach((file, idx) => {
        const lowerName = file.name.toLowerCase();
        const isVideo =
          file.type.startsWith('video/') ||
          /\.(mp4|mov|m4v|webm|mkv|3gp|avi|mts|ts)$/.test(lowerName);
        const isImage =
          file.type.startsWith('image/') ||
          /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|svg)$/.test(lowerName);
        if (!isVideo && !isImage) return;

        const url = URL.createObjectURL(file);
        if (isVideo) {
          registerMediaFile(url, file);
        }

        if (isImage) {
          const img = new Image();
          img.onload = () => {
            const newAsset: MediaAsset = {
              id: uid('img'),
              name: file.name.replace(/\.[^/.]+$/, ''),
              type: 'image',
              src: url,
              duration: 8,
              width: img.naturalWidth,
              height: img.naturalHeight,
            };
            setMediaLibrary((prev) => [newAsset, ...prev]);
            if (idx === 0 && activeSection === 'effects') {
              clearThumbnailCache();
              setMedia(newAsset);
              setProjectMode('photo');
              setTimelineTime(0);
              setIsPlaying(false);
            } else if (idx === 0 && activeSection === 'cutout') {
              setCutoutInitialMediaId(newAsset.id);
            }
          };
          img.src = url;
        } else {
          const probe = document.createElement('video');
          probe.preload = 'metadata';
          const finalizeVideo = (rawDur: number, w: number, h: number) => {
            const vidDur = Math.max(
              2,
              Math.min(30, Math.round(Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 8))
            );
            const newAsset: MediaAsset = {
              id: uid('vid'),
              name: file.name.replace(/\.[^/.]+$/, ''),
              type: 'video',
              src: url,
              duration: vidDur,
              width: w || 1280,
              height: h || 720,
            };
            registerMediaFile(newAsset.id, file);
            setMediaLibrary((prev) => [newAsset, ...prev]);
            if (idx === 0 && activeSection === 'effects') {
              clearThumbnailCache();
              setMedia(newAsset);
              setDuration(vidDur);
              setProjectMode('video');
              setTimelineTime(0);
              setIsPlaying(false);
            }
          };
          probe.onloadedmetadata = () => {
            finalizeVideo(probe.duration, probe.videoWidth, probe.videoHeight);
          };
          probe.onerror = () => {
            // Still add unusual codecs/containers so the user can extract audio from them!
            finalizeVideo(8, 1280, 720);
          };
          probe.src = url;
        }
      });
    },
    [activeSection]
  );

  const handleImportSingleFile = useCallback(
    (file: File) => handleImportFiles([file]),
    [handleImportFiles]
  );

  const handleSelectMediaForEffects = useCallback((asset: MediaAsset) => {
    clearThumbnailCache();
    setMedia(asset);
    setProjectMode(asset.type === 'video' ? 'video' : 'photo');
    if (asset.type === 'video') {
      setDuration(Math.max(2, Math.min(30, asset.duration || 8)));
    }
    setTimelineTime(0);
    setIsPlaying(false);
    setActiveSection('effects');
    setMobileEffectsTab('timeline');
  }, []);

  const handleAddMediaToDesign = useCallback(
    (asset: MediaAsset) => {
      const layer: DesignLayer = {
        id: uid(asset.type),
        name: asset.name,
        type: asset.type,
        visible: true,
        locked: false,
        startTime: 0,
        endTime: Math.min(
          designProject.duration,
          asset.type === 'video' ? asset.duration : designProject.duration
        ),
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
      setDesignProject((p) => ({ ...p, layers: [...p.layers, layer] }));
      setSelectedDesignLayerId(layer.id);
      setActiveSection('design');
    },
    [designProject.duration]
  );

  const handleSaveCutoutToMedia = useCallback((asset: MediaAsset) => {
    setMediaLibrary((prev) => [asset, ...prev]);
  }, []);

  const handleDeleteMedia = useCallback((id: string) => {
    setMediaLibrary((prev) => {
      const target = prev.find((m) => m.id === id);
      if (target) {
        unregisterMediaFile(target.id);
        unregisterMediaFile(target.src);
      }
      return prev.filter((m) => m.id !== id);
    });
  }, []);

  // Effect preview & apply handlers
  const handlePreviewEffect = useCallback(
    (def: EffectDefinition) => {
      setPreviewEffect(def);
      setPreviewDraft({
        instanceId: '__preview__',
        effectId: def.id,
        name: def.name,
        category: def.category,
        enabled: true,
        solo: false,
        blendMode: 'normal',
        startTime: 0,
        endTime: duration,
        params: { ...def.defaults },
        keyframes: {},
      });
      if (def.shader === 'wave_warp') {
        setRippleTouchEnabled(true);
      }
      setMobileEffectsTab('controls');
    },
    [duration]
  );

  const handleApplyEffect = useCallback(
    (def: EffectDefinition, customParams?: EffectParams) => {
      const copiedParams: EffectParams = customParams
        ? {
            ...customParams,
            touchRipples: customParams.touchRipples
              ? customParams.touchRipples.map((r) => ({ ...r }))
              : undefined,
          }
        : { ...def.defaults };
      const newInstance: AppliedEffect = {
        instanceId: uid('fx'),
        effectId: def.id,
        name: def.name,
        category: def.category,
        enabled: true,
        solo: false,
        blendMode: 'normal',
        startTime: 0,
        endTime: duration,
        params: copiedParams,
        keyframes: {},
        expanded: false,
      };
      commitEffects((prev) => [...prev, newInstance]);
      setSelectedEffectId(newInstance.instanceId);
      setSelectedLayerTarget('effect');
      setPreviewEffect(null);
      setPreviewDraft(null);
      if (def.shader === 'wave_warp') {
        setRippleTouchEnabled(true);
      }
      setMobileEffectsTab('controls');
    },
    [commitEffects, duration]
  );

  const handleApplyPreview = useCallback(() => {
    if (!previewEffect || !previewDraft) return;
    handleApplyEffect(previewEffect, previewDraft.params);
  }, [handleApplyEffect, previewDraft, previewEffect]);

  const handleCancelPreview = useCallback(() => {
    setPreviewEffect(null);
    setPreviewDraft(null);
  }, []);

  const handleToggleFavorite = useCallback((effectId: string) => {
    setFavorites((prev) =>
      prev.includes(effectId)
        ? prev.filter((id) => id !== effectId)
        : [...prev, effectId]
    );
  }, []);

  // Layer stack manipulations
  const handleToggleEnabled = useCallback(
    (instanceId: string) => {
      commitEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId ? { ...ef, enabled: !ef.enabled } : ef
        )
      );
    },
    [commitEffects]
  );

  const handleToggleSolo = useCallback(
    (instanceId: string) => {
      commitEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId ? { ...ef, solo: !ef.solo } : ef
        )
      );
    },
    [commitEffects]
  );

  const handleToggleLocked = useCallback(
    (instanceId: string) => {
      commitEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId ? { ...ef, locked: !ef.locked } : ef
        )
      );
    },
    [commitEffects]
  );

  const handleUpdateEffectPost = useCallback(
    (instanceId: string, patch: { postBlur?: number; postGlow?: number }) => {
      setEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId ? { ...ef, ...patch } : ef
        )
      );
    },
    []
  );

  const handleUpdateMediaTransform = useCallback(
    (patch: Partial<MediaTransform>) => {
      setMediaTransform((prev) => {
        const nextKf = { ...prev.keyframes };
        const animKeys: TransformAnimatableKey[] = [
          'x',
          'y',
          'scaleX',
          'scaleY',
          'rotation',
          'opacity',
          'blur',
          'glow',
        ];
        for (const k of animKeys) {
          const val = patch[k];
          if (typeof val !== 'number') continue;
          const existing = nextKf[k];
          if (existing && existing.length > 0) {
            const hit = findKeyframeAtTime(existing, timelineTime, 0.08);
            if (hit) {
              nextKf[k] = existing.map((kf) =>
                kf.id === hit.id ? { ...kf, value: val } : kf
              );
            } else {
              nextKf[k] = [
                ...existing,
                {
                  id: uid('mkf'),
                  time: Number(timelineTime.toFixed(2)),
                  value: val,
                  easing: defaultEasing,
                },
              ].sort((a, b) => a.time - b.time);
            }
          }
        }
        return { ...prev, ...patch, keyframes: nextKf };
      });
    },
    [defaultEasing, timelineTime]
  );

  const handleToggleMediaKeyframe = useCallback(
    (paramKey: TransformAnimatableKey, value: number) => {
      setMediaTransform((prev) => {
        const list = prev.keyframes[paramKey] ?? [];
        const existing = findKeyframeAtTime(list, timelineTime, 0.08);
        const nextList: Keyframe[] = existing
          ? list.filter((k) => k.id !== existing.id)
          : [
              ...list,
              {
                id: uid('mkf'),
                time: Number(timelineTime.toFixed(2)),
                value,
                easing: defaultEasing,
              },
            ].sort((a, b) => a.time - b.time);
        return {
          ...prev,
          expanded: nextList.length > 0 ? true : prev.expanded,
          keyframes: { ...prev.keyframes, [paramKey]: nextList },
        };
      });
    },
    [defaultEasing, timelineTime]
  );

  const handleResetMediaTransform = useCallback(() => {
    setMediaTransform(createDefaultMediaTransform());
  }, []);

  const handleToggleMediaExpanded = useCallback(() => {
    setMediaTransform((prev) => ({ ...prev, expanded: !prev.expanded }));
  }, []);

  const handleMoveEffect = useCallback(
    (instanceId: string, dir: 'up' | 'down') => {
      commitEffects((prev) => {
        const idx = prev.findIndex((ef) => ef.instanceId === instanceId);
        if (idx === -1) return prev;
        const target = dir === 'up' ? idx + 1 : idx - 1;
        if (target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        [next[idx], next[target]] = [next[target], next[idx]];
        return next;
      });
    },
    [commitEffects]
  );

  const handleDuplicateEffect = useCallback(
    (instanceId: string) => {
      commitEffects((prev) => {
        const src = prev.find((ef) => ef.instanceId === instanceId);
        if (!src) return prev;
        const copy: AppliedEffect = {
          ...src,
          instanceId: uid('fx'),
          name: `${src.name} (نسخة)`,
          params: {
            ...src.params,
            touchRipples: src.params.touchRipples
              ? src.params.touchRipples.map((r) => ({ ...r }))
              : undefined,
          },
          keyframes: JSON.parse(JSON.stringify(src.keyframes)),
        };
        setSelectedEffectId(copy.instanceId);
        return [...prev, copy];
      });
    },
    [commitEffects]
  );

  const handleDeleteEffect = useCallback(
    (instanceId: string) => {
      commitEffects((prev) => prev.filter((ef) => ef.instanceId !== instanceId));
      setSelectedEffectId((curr) => (curr === instanceId ? null : curr));
      setSelectedKeyframe((curr) => (curr?.instanceId === instanceId ? null : curr));
    },
    [commitEffects]
  );

  const handleChangeBlendMode = useCallback(
    (instanceId: string, mode: BlendMode) => {
      commitEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId ? { ...ef, blendMode: mode } : ef
        )
      );
    },
    [commitEffects]
  );

  const handleUpdateParam = useCallback(
    <K extends keyof EffectParams>(
      instanceId: string,
      key: K,
      value: EffectParams[K],
      isPreviewDraft = false
    ) => {
      if (isPreviewDraft) {
        setPreviewDraft((prev) =>
          prev ? { ...prev, params: { ...prev.params, [key]: value } } : prev
        );
        return;
      }

      setEffects((prev) =>
        prev.map((ef) => {
          if (ef.instanceId !== instanceId) return ef;
          const nextParams = { ...ef.params, [key]: value };
          const nextKf = { ...ef.keyframes };
          const animKey = key as AnimatableParamKey;
          const existingList = nextKf[animKey];
          if (
            typeof value === 'number' &&
            existingList &&
            existingList.length > 0
          ) {
            const match = findKeyframeAtTime(existingList, timelineTime, 0.08);
            if (match) {
              nextKf[animKey] = existingList.map((k) =>
                k.id === match.id ? { ...k, value } : k
              );
            } else {
              nextKf[animKey] = [
                ...existingList,
                {
                  id: uid('kf'),
                  time: Number(timelineTime.toFixed(2)),
                  value,
                  easing: defaultEasing,
                },
              ].sort((a, b) => a.time - b.time);
            }
          }
          return { ...ef, params: nextParams, keyframes: nextKf };
        })
      );
    },
    [defaultEasing, timelineTime]
  );

  const handleUpdatePosition = useCallback(
    (instanceId: string, x: number, y: number) => {
      handleUpdateParam(instanceId, 'posX', x, false);
      handleUpdateParam(instanceId, 'posY', y, false);
    },
    [handleUpdateParam]
  );

  const handleUpdateTouchRipples = useCallback(
    (
      instanceId: string,
      ripples: TouchRipplePoint[],
      posX: number,
      posY: number,
      isPreviewDraft = false
    ) => {
      if (isPreviewDraft) {
        setPreviewDraft((prev) =>
          prev
            ? {
                ...prev,
                params: {
                  ...prev.params,
                  posX,
                  posY,
                  touchRipples: ripples,
                },
              }
            : prev
        );
        return;
      }
      setEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId
            ? {
                ...ef,
                params: {
                  ...ef.params,
                  posX,
                  posY,
                  touchRipples: ripples,
                },
              }
            : ef
        )
      );
    },
    []
  );

  const handleClearTouchRipples = useCallback(
    (instanceId: string, isPreviewDraft = false) => {
      if (isPreviewDraft) {
        setPreviewDraft((prev) =>
          prev
            ? {
                ...prev,
                params: { ...prev.params, touchRipples: undefined },
              }
            : prev
        );
        return;
      }
      setEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId
            ? {
                ...ef,
                params: { ...ef.params, touchRipples: undefined },
              }
            : ef
        )
      );
    },
    []
  );

  const handleResetEffect = useCallback(
    (instanceId: string, isPreviewDraft = false) => {
      if (isPreviewDraft && previewEffect) {
        setPreviewDraft((prev) =>
          prev ? { ...prev, params: { ...previewEffect.defaults } } : prev
        );
        return;
      }
      commitEffects((prev) =>
        prev.map((ef) => {
          if (ef.instanceId !== instanceId) return ef;
          const def = EFFECTS_MAP.get(ef.effectId);
          if (!def) return ef;
          return { ...ef, params: { ...def.defaults }, keyframes: {} };
        })
      );
    },
    [commitEffects, previewEffect]
  );

  const handleToggleKeyframe = useCallback(
    (instanceId: string, paramKey: AnimatableParamKey, value: number) => {
      commitEffects((prev) =>
        prev.map((ef) => {
          if (ef.instanceId !== instanceId) return ef;
          const list = ef.keyframes[paramKey] ?? [];
          const existing = findKeyframeAtTime(list, timelineTime, 0.08);
          let nextList: Keyframe[];
          if (existing) {
            nextList = list.filter((k) => k.id !== existing.id);
          } else {
            nextList = [
              ...list,
              {
                id: uid('kf'),
                time: Number(timelineTime.toFixed(2)),
                value,
                easing: defaultEasing,
              },
            ].sort((a, b) => a.time - b.time);
          }
          return {
            ...ef,
            expanded: nextList.length > 0 ? true : ef.expanded,
            keyframes: { ...ef.keyframes, [paramKey]: nextList },
          };
        })
      );
    },
    [commitEffects, defaultEasing, timelineTime]
  );

  const handleAddKeyframeAtPlayhead = useCallback(() => {
    if (selectedLayerTarget === 'media' || !selectedEffectId) {
      handleToggleMediaKeyframe('x', mediaTransform.x);
      return;
    }
    const ef = effects.find((e) => e.instanceId === selectedEffectId);
    if (!ef) return;
    handleToggleKeyframe(selectedEffectId, 'intensity', ef.params.intensity);
  }, [
    effects,
    handleToggleKeyframe,
    handleToggleMediaKeyframe,
    mediaTransform.x,
    selectedEffectId,
    selectedLayerTarget,
  ]);

  const handleMoveKeyframe = useCallback(
    (
      instanceId: string,
      paramKey: AnimatableParamKey | TransformAnimatableKey,
      keyframeId: string,
      newTime: number,
      target: 'effect' | 'media' = 'effect'
    ) => {
      const clamped = Math.max(0, Math.min(duration, newTime));
      if (target === 'media' || instanceId === '__media__') {
        const mk = paramKey as TransformAnimatableKey;
        setMediaTransform((prev) => {
          const list = prev.keyframes[mk] ?? [];
          const nextList = list
            .map((k) => (k.id === keyframeId ? { ...k, time: clamped } : k))
            .sort((a, b) => a.time - b.time);
          return { ...prev, keyframes: { ...prev.keyframes, [mk]: nextList } };
        });
        return;
      }
      const ek = paramKey as AnimatableParamKey;
      setEffects((prev) =>
        prev.map((ef) => {
          if (ef.instanceId !== instanceId) return ef;
          const list = ef.keyframes[ek] ?? [];
          const nextList = list
            .map((k) => (k.id === keyframeId ? { ...k, time: clamped } : k))
            .sort((a, b) => a.time - b.time);
          return { ...ef, keyframes: { ...ef.keyframes, [ek]: nextList } };
        })
      );
    },
    [duration]
  );

  const handleChangeSelectedKeyframeEasing = useCallback(
    (easing: EasingType) => {
      if (!selectedKeyframe) return;
      if (
        selectedKeyframe.target === 'media' ||
        selectedKeyframe.instanceId === '__media__'
      ) {
        const mk = selectedKeyframe.paramKey as TransformAnimatableKey;
        setMediaTransform((prev) => {
          const list = prev.keyframes[mk] ?? [];
          return {
            ...prev,
            keyframes: {
              ...prev.keyframes,
              [mk]: list.map((k) =>
                k.id === selectedKeyframe.keyframeId ? { ...k, easing } : k
              ),
            },
          };
        });
        return;
      }
      const ek = selectedKeyframe.paramKey as AnimatableParamKey;
      commitEffects((prev) =>
        prev.map((ef) => {
          if (ef.instanceId !== selectedKeyframe.instanceId) return ef;
          const list = ef.keyframes[ek] ?? [];
          return {
            ...ef,
            keyframes: {
              ...ef.keyframes,
              [ek]: list.map((k) =>
                k.id === selectedKeyframe.keyframeId ? { ...k, easing } : k
              ),
            },
          };
        })
      );
    },
    [commitEffects, selectedKeyframe]
  );

  const handleDeleteSelectedKeyframe = useCallback(() => {
    if (!selectedKeyframe) return;
    if (
      selectedKeyframe.target === 'media' ||
      selectedKeyframe.instanceId === '__media__'
    ) {
      const mk = selectedKeyframe.paramKey as TransformAnimatableKey;
      setMediaTransform((prev) => {
        const list = prev.keyframes[mk] ?? [];
        return {
          ...prev,
          keyframes: {
            ...prev.keyframes,
            [mk]: list.filter((k) => k.id !== selectedKeyframe.keyframeId),
          },
        };
      });
      setSelectedKeyframe(null);
      return;
    }
    const ek = selectedKeyframe.paramKey as AnimatableParamKey;
    commitEffects((prev) =>
      prev.map((ef) => {
        if (ef.instanceId !== selectedKeyframe.instanceId) return ef;
        const list = ef.keyframes[ek] ?? [];
        return {
          ...ef,
          keyframes: {
            ...ef.keyframes,
            [ek]: list.filter((k) => k.id !== selectedKeyframe.keyframeId),
          },
        };
      })
    );
    setSelectedKeyframe(null);
  }, [commitEffects, selectedKeyframe]);

  const handleTrimEffect = useCallback(
    (instanceId: string, startTime: number, endTime: number) => {
      setEffects((prev) =>
        prev.map((ef) =>
          ef.instanceId === instanceId ? { ...ef, startTime, endTime } : ef
        )
      );
    },
    []
  );

  const handleToggleExpanded = useCallback((instanceId: string) => {
    setEffects((prev) =>
      prev.map((ef) =>
        ef.instanceId === instanceId ? { ...ef, expanded: !ef.expanded } : ef
      )
    );
  }, []);

  const handleChangeDuration = useCallback((nextDur: number) => {
    setDuration(nextDur);
    setEffects((prev) =>
      prev.map((ef) => ({
        ...ef,
        startTime: Math.min(ef.startTime, nextDur - 0.5),
        endTime: Math.min(
          nextDur,
          ef.endTime === 8 || ef.endTime > nextDur ? nextDur : ef.endTime
        ),
      }))
    );
    setTimelineTime((t) => Math.min(t, nextDur));
  }, []);

  // Real GPU WebM video export
  const handleExportVideoFrames = useCallback(
    async (onProgress: (pct: number) => void, fps: number): Promise<Blob> => {
      const engine = engineRef.current;
      if (!engine) throw new Error('لوحة GPU غير جاهزة.');
      if (typeof MediaRecorder === 'undefined') {
        throw new Error('تصدير الفيديو غير مدعوم في هذا المتصفح.');
      }

      setIsPlaying(false);
      const stream = engine.canvas.captureStream(fps);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 6_000_000,
      });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      const totalFrames = Math.max(1, Math.floor(duration * fps));
      recorder.start();

      for (let i = 0; i <= totalFrames; i++) {
        const t = (i / totalFrames) * duration;
        setTimelineTime(t);
        onProgress((i / totalFrames) * 100);
        await new Promise((r) => window.setTimeout(r, Math.max(16, 1000 / fps)));
      }

      recorder.stop();
      return donePromise;
    },
    [duration]
  );

  // Hardware-accelerated MP4 export for Back Studio (تأرجح الصورة) synchronized with timeline
  const handleExportBackVideo = useCallback(
    async ({
      onProgress,
      fps,
      bitrateMbps,
      signal,
    }: {
      onProgress: (pct: number) => void;
      fps: number;
      bitrateMbps: number;
      signal: AbortSignal;
    }) => {
      setIsPlaying(false);
      const effectiveSwing: ImageSwingSettings =
        !imageSwing.enabled && !backRipple.enabled
          ? { ...imageSwing, enabled: true }
          : imageSwing;

      return exportBackSwingVideo({
        media,
        swing: effectiveSwing,
        ripple: backRipple.enabled ? backRipple : undefined,
        aspectRatio,
        customDims,
        fitMode: backMediaFit,
        duration,
        fps,
        bitrateMbps,
        onProgress,
        signal,
      });
    },
    [aspectRatio, backMediaFit, backRipple, customDims, duration, imageSwing, media]
  );

  const backExportDimensions = useMemo(
    () => resolveBackExportDimensions(aspectRatio, customDims),
    [aspectRatio, customDims]
  );

  const handleStartRippleRecording = useCallback(() => {
    setBackRipple((prev) => ({
      ...prev,
      enabled: true,
      ambientFlow: 0,
      recordedNodes: [],
      recordedSamples: [],
    }));
    timelineTimeRef.current = 0;
    setTimelineTime(0);
    const vid = videoRef.current;
    if (vid && media.type === 'video') {
      try {
        vid.currentTime = 0;
      } catch {
        // ignore
      }
    }
    setRippleRecordSessionId((id) => id + 1);
    setIsRippleRecording(true);
    setIsPlaying(true);
  }, [media.type]);

  const handleStopRippleRecording = useCallback(() => {
    setIsRippleRecording(false);
    setIsPlaying(false);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (activeSection !== 'effects' && activeSection !== 'back') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTimeline(timelineTimeRef.current - 1 / 30);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTimeline(timelineTimeRef.current + 1 / 30);
      } else if (activeSection === 'effects' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedKeyframe
      ) {
        e.preventDefault();
        handleDeleteSelectedKeyframe();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSection,
    handleDeleteSelectedKeyframe,
    handleRedo,
    handleTogglePlay,
    handleUndo,
    seekTimeline,
    selectedKeyframe,
  ]);

  const handleEngineReady = useCallback((eng: WaveWebGLEngine | null) => {
    engineRef.current = eng;
  }, []);

  const handleSourceReady = useCallback(
    (el: HTMLImageElement | HTMLCanvasElement | null, key: string) => {
      setSourceSnap(el);
      setSourceKey(key);
    },
    []
  );

  const memoizedDefs = useMemo(() => EFFECTS_MAP, []);

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-[#090a0d] text-[#f2f4f8]">
      {/* Global multi-media gallery picker (iPhone & Android compatible) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <TopBar
        activeSection={activeSection}
        onChangeSection={(sec) => {
          setActiveSection(sec);
          if (sec !== 'effects' && sec !== 'back') setIsPlaying(false);
          if (sec !== 'back') setIsRippleRecording(false);
        }}
        projectMode={projectMode}
        onChangeMode={(mode) => {
          setProjectMode(mode);
          if (mode === 'photo') setIsPlaying(false);
        }}
        onTriggerImport={() => fileInputRef.current?.click()}
        onOpenExport={() => setExportOpen(true)}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        mediaCount={mediaLibrary.length}
      />

      {/* SECTION 1: GPU EFFECTS & TIMELINE STUDIO */}
      {activeSection === 'effects' && (
        <>
          <main className="flex-1 flex flex-col lg:flex-row lg:gap-4 min-h-0 overflow-hidden bg-[#06070a]">
            {/* Effects Browser (desktop left column; mobile bottom panel when Effects tab active) */}
            <div
              className={`${
                mobileEffectsTab === 'effects' ? 'flex flex-col order-3 flex-1 min-h-0 overflow-hidden' : 'hidden'
              } lg:flex lg:flex-col lg:order-3 lg:min-h-0 lg:h-full lg:overflow-hidden lg:flex-none`}
            >
              <EffectsBrowser
                projectMode={projectMode}
                favorites={favorites}
                previewEffectId={previewEffect?.id ?? null}
                sourceElement={sourceSnap}
                sourceKey={sourceKey}
                onPreview={handlePreviewEffect}
                onApply={(def) => handleApplyEffect(def)}
                onToggleFavorite={handleToggleFavorite}
              />
            </div>

            {/* Center Viewport — ALWAYS VISIBLE on desktop AND iPhone so every edit previews live */}
            <div
              className={`flex order-1 lg:order-2 flex-col shrink-0 lg:flex-1 ${
                mobileEffectsTab === 'timeline'
                  ? 'h-[52dvh] min-h-[280px] max-h-[580px]'
                  : 'h-[40dvh] min-h-[240px] max-h-[420px]'
              } lg:h-auto lg:min-h-0 lg:max-h-none min-w-0 lg:border-x lg:border-[#1c212d] bg-[#090a0d] transition-[height] duration-150`}
            >
              <PreviewViewport
                media={media}
                projectMode={projectMode}
                aspectRatio={aspectRatio}
                onChangeAspectRatio={setAspectRatio}
                customDims={customDims}
                onChangeCustomDims={setCustomDims}
                effects={effects}
                previewEffect={previewEffect}
                previewAppliedDraft={previewDraft}
                definitions={memoizedDefs}
                selectedEffectId={selectedEffectId}
                timelineTime={timelineTime}
                duration={duration}
                isPlaying={isPlaying}
                loop={loop}
                playbackSpeed={playbackSpeed}
                onTogglePlay={handleTogglePlay}
                onStop={() => {
                  setIsPlaying(false);
                  seekTimeline(0);
                }}
                onSeek={seekTimeline}
                onToggleLoop={() => setLoop((v) => !v)}
                onVideoEnded={handleVideoEnded}
                onChangeSpeed={setPlaybackSpeed}
                onApplyPreview={handleApplyPreview}
                onCancelPreview={handleCancelPreview}
                onUpdatePosition={handleUpdatePosition}
                onFileDrop={handleImportSingleFile}
                onEngineReady={handleEngineReady}
                onSourceReady={handleSourceReady}
                videoRef={videoRef}
                mediaTransform={mediaTransform}
                isMediaSelected={selectedLayerTarget === 'media' && !previewEffect}
                onSelectMediaLayer={() => {
                  setSelectedLayerTarget('media');
                  setPreviewEffect(null);
                  setPreviewDraft(null);
                }}
                onUpdateMediaTransform={handleUpdateMediaTransform}
                rippleTouchEnabled={rippleTouchEnabled}
                onChangeRippleTouchEnabled={setRippleTouchEnabled}
                onUpdateTouchRipples={handleUpdateTouchRipples}
              />

              {/* Compact Multi-Media Strip appears once user adds media */}
              {mediaLibrary.length > SAMPLE_MEDIA.length && (
                <div className="h-12 shrink-0 px-2.5 flex items-center gap-1.5 border-t border-[#1c202b] bg-[#0b0d12] overflow-x-auto">
                  {mediaLibrary.slice(0, 12).map((item) => {
                    const active = item.id === media.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectMediaForEffects(item)}
                        title={item.name}
                        className={`shrink-0 h-8 w-14 rounded overflow-hidden border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#3b82f6] ring-1 ring-[#3b82f6]/50'
                            : 'border-[#252b3b] opacity-75 hover:opacity-100'
                        }`}
                      >
                        {item.type === 'video' ? (
                          <video
                            src={item.src}
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={item.src}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Always-visible draggable timeline scrubber directly below preview on mobile when editing Controls or Effects */}
            {mobileEffectsTab !== 'timeline' && (
              <div className="order-2 shrink-0 lg:hidden">
                <MobileScrubberStrip
                  timelineTime={timelineTime}
                  duration={duration}
                  effects={effects}
                  mediaTransform={mediaTransform}
                  canAddKeyframe={Boolean(selectedEffectId || selectedLayerTarget === 'media')}
                  onSeek={seekTimeline}
                  onAddKeyframe={handleAddKeyframeAtPlayhead}
                />
              </div>
            )}

            {/* Inspector & Layers Panel (desktop far-right column; mobile bottom panel when Controls tab active) */}
            <div
              className={`${
                mobileEffectsTab === 'controls'
                  ? 'flex flex-col order-3 flex-1 min-h-0 overflow-hidden'
                  : 'hidden'
              } lg:flex lg:flex-col lg:order-1 lg:min-h-0 lg:h-full lg:overflow-hidden lg:flex-none`}
            >
              <InspectorPanel
                mediaName={media.name}
                mediaType={media.type}
                mediaTransform={mediaTransform}
                isMediaSelected={selectedLayerTarget === 'media'}
                effects={effects}
                selectedEffectId={selectedEffectId}
                audioTracks={audioTracks}
                selectedAudioId={selectedAudioId}
                isAudioSelected={selectedLayerTarget === 'audio'}
                previewEffect={previewEffect}
                previewDraft={previewDraft}
                definitions={memoizedDefs}
                timelineTime={timelineTime}
                selectedEasing={defaultEasing}
                onChangeDefaultEasing={setDefaultEasing}
                onSelectMediaLayer={() => {
                  setSelectedLayerTarget('media');
                  setPreviewEffect(null);
                  setPreviewDraft(null);
                }}
                onUpdateMediaTransform={handleUpdateMediaTransform}
                onToggleMediaKeyframe={handleToggleMediaKeyframe}
                onResetMediaTransform={handleResetMediaTransform}
                onOpenExtractAudio={() => handleOpenExtractAudio(media.type === 'video' ? media : null)}
                onSelectAudio={handleSelectAudio}
                onUpdateAudio={handleUpdateAudio}
                onToggleAudioMute={handleToggleAudioMute}
                onSplitAudio={handleSplitAudio}
                onDuplicateAudio={handleDuplicateAudio}
                onDeleteAudio={handleDeleteAudio}
                onDownloadAudioWav={(id) => {
                  void handleDownloadAudioWav(id);
                }}
                onSelectEffect={(id) => {
                  setSelectedEffectId(id);
                  setSelectedLayerTarget('effect');
                  setPreviewEffect(null);
                  setPreviewDraft(null);
                  const ef = effects.find((e) => e.instanceId === id);
                  if (ef && memoizedDefs.get(ef.effectId)?.shader === 'wave_warp') {
                    setRippleTouchEnabled(true);
                  }
                }}
                onToggleEnabled={handleToggleEnabled}
                onToggleSolo={handleToggleSolo}
                onToggleLocked={handleToggleLocked}
                onMoveEffect={handleMoveEffect}
                onDuplicateEffect={handleDuplicateEffect}
                onDeleteEffect={handleDeleteEffect}
                onChangeBlendMode={handleChangeBlendMode}
                onUpdateEffectPost={handleUpdateEffectPost}
                onUpdateParam={handleUpdateParam}
                onToggleKeyframe={handleToggleKeyframe}
                onResetEffect={handleResetEffect}
                rippleTouchEnabled={rippleTouchEnabled}
                onChangeRippleTouchEnabled={setRippleTouchEnabled}
                onClearTouchRipples={handleClearTouchRipples}
              />
            </div>

            {/* Mobile Full Draggable Timeline inside the bottom panel slot when Timeline tab is active */}
            <div
              className={`${
                mobileEffectsTab === 'timeline' ? 'flex order-3 flex-1' : 'hidden'
              } lg:hidden min-h-0 flex-col`}
            >
              <TimelineDock
                media={media}
                mediaTransform={mediaTransform}
                isMediaSelected={selectedLayerTarget === 'media'}
                effects={effects}
                selectedEffectId={selectedEffectId}
                audioTracks={audioTracks}
                selectedAudioId={selectedAudioId}
                isAudioSelected={selectedLayerTarget === 'audio'}
                selectedKeyframe={selectedKeyframe}
                timelineTime={timelineTime}
                duration={duration}
                zoom={timelineZoom}
                beatMarkersEnabled={beatMarkersEnabled}
                onSeek={seekTimeline}
                onChangeDuration={handleChangeDuration}
                onChangeZoom={setTimelineZoom}
                onToggleBeatMarkers={() => setBeatMarkersEnabled((v) => !v)}
                onSelectMediaLayer={() => {
                  setSelectedLayerTarget('media');
                  setPreviewEffect(null);
                  setPreviewDraft(null);
                }}
                onToggleMediaExpanded={handleToggleMediaExpanded}
                onToggleVideoAudioMute={() =>
                  handleUpdateMediaTransform({
                    audioMuted: !mediaTransform.audioMuted,
                  })
                }
                onSelectEffect={(id) => {
                  setSelectedEffectId(id);
                  setSelectedLayerTarget('effect');
                  setPreviewEffect(null);
                  setPreviewDraft(null);
                  const ef = effects.find((e) => e.instanceId === id);
                  if (ef && memoizedDefs.get(ef.effectId)?.shader === 'wave_warp') {
                    setRippleTouchEnabled(true);
                  }
                }}
                onToggleExpanded={handleToggleExpanded}
                onTrimEffect={handleTrimEffect}
                onOpenExtractAudio={() => handleOpenExtractAudio(media.type === 'video' ? media : null)}
                onSelectAudio={handleSelectAudio}
                onToggleAudioMute={handleToggleAudioMute}
                onMoveOrTrimAudio={handleMoveOrTrimAudio}
                onSplitAudio={handleSplitAudio}
                onDuplicateAudio={handleDuplicateAudio}
                onDeleteAudio={handleDeleteAudio}
                onSelectKeyframe={setSelectedKeyframe}
                onMoveKeyframe={handleMoveKeyframe}
                onChangeSelectedKeyframeEasing={handleChangeSelectedKeyframeEasing}
                onAddKeyframeAtPlayhead={handleAddKeyframeAtPlayhead}
                onDeleteSelectedKeyframe={handleDeleteSelectedKeyframe}
              />
            </div>
          </main>

          {/* Mobile bottom workspace tabs (Preview is always visible above) */}
          <div className="lg:hidden shrink-0 grid grid-cols-3 border-t border-[#1d222f] bg-[#0e1118]">
            {(
              [
                ['timeline', 'الخط الزمني'],
                ['controls', 'التحكم'],
                ['effects', 'التأثيرات'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobileEffectsTab(id)}
                className={`py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                  mobileEffectsTab === id
                    ? 'text-[#60a5fa] bg-[#151f33]'
                    : 'text-[#8b93a7]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Desktop Bottom Timeline & Keyframing Dock */}
          <div className="hidden lg:flex shrink-0 flex-col">
            <TimelineDock
              media={media}
              mediaTransform={mediaTransform}
              isMediaSelected={selectedLayerTarget === 'media'}
              effects={effects}
              selectedEffectId={selectedEffectId}
              audioTracks={audioTracks}
              selectedAudioId={selectedAudioId}
              isAudioSelected={selectedLayerTarget === 'audio'}
              selectedKeyframe={selectedKeyframe}
              timelineTime={timelineTime}
              duration={duration}
              zoom={timelineZoom}
              beatMarkersEnabled={beatMarkersEnabled}
              onSeek={seekTimeline}
              onChangeDuration={handleChangeDuration}
              onChangeZoom={setTimelineZoom}
              onToggleBeatMarkers={() => setBeatMarkersEnabled((v) => !v)}
              onSelectMediaLayer={() => {
                setSelectedLayerTarget('media');
                setPreviewEffect(null);
                setPreviewDraft(null);
              }}
              onToggleMediaExpanded={handleToggleMediaExpanded}
              onToggleVideoAudioMute={() =>
                handleUpdateMediaTransform({
                  audioMuted: !mediaTransform.audioMuted,
                })
              }
              onSelectEffect={(id) => {
                setSelectedEffectId(id);
                setSelectedLayerTarget('effect');
                setPreviewEffect(null);
                setPreviewDraft(null);
              }}
              onToggleExpanded={handleToggleExpanded}
              onTrimEffect={handleTrimEffect}
              onOpenExtractAudio={() => handleOpenExtractAudio(media.type === 'video' ? media : null)}
              onSelectAudio={handleSelectAudio}
              onToggleAudioMute={handleToggleAudioMute}
              onMoveOrTrimAudio={handleMoveOrTrimAudio}
              onSplitAudio={handleSplitAudio}
              onDuplicateAudio={handleDuplicateAudio}
              onDeleteAudio={handleDeleteAudio}
              onSelectKeyframe={setSelectedKeyframe}
              onMoveKeyframe={handleMoveKeyframe}
              onChangeSelectedKeyframeEasing={handleChangeSelectedKeyframeEasing}
              onAddKeyframeAtPlayhead={handleAddKeyframeAtPlayhead}
              onDeleteSelectedKeyframe={handleDeleteSelectedKeyframe}
            />
          </div>
        </>
      )}

      {/* SECTION: باك (Image Swing Studio) */}
      {activeSection === 'back' && (
        <BackStudio
          media={media}
          aspectRatio={aspectRatio}
          onChangeAspectRatio={setAspectRatio}
          customDims={customDims}
          swing={imageSwing}
          onChangeSwing={setImageSwing}
          ripple={backRipple}
          onChangeRipple={setBackRipple}
          isRippleRecording={isRippleRecording}
          rippleRecordSessionId={rippleRecordSessionId}
          onStartRippleRecording={handleStartRippleRecording}
          onStopRippleRecording={handleStopRippleRecording}
          mediaFit={backMediaFit}
          onChangeMediaFit={setBackMediaFit}
          timelineTime={timelineTime}
          timelineTimeRef={timelineTimeRef}
          duration={duration}
          isPlaying={isPlaying}
          loop={loop}
          playbackSpeed={playbackSpeed}
          onTogglePlay={handleTogglePlay}
          onStop={() => {
            setIsPlaying(false);
            seekTimeline(0);
          }}
          onSeek={seekTimeline}
          onToggleLoop={() => setLoop((v) => !v)}
          onChangeSpeed={setPlaybackSpeed}
          onChangeDuration={handleChangeDuration}
          onVideoEnded={handleVideoEnded}
        />
      )}

      {/* SECTION 2: PHOTOS & AI BACKGROUND REMOVAL */}
      {activeSection === 'cutout' && (
        <CutoutStudio
          mediaList={mediaLibrary}
          initialMediaId={cutoutInitialMediaId}
          onImportFiles={handleImportFiles}
          onSaveCutoutToMedia={handleSaveCutoutToMedia}
          onSendToEffects={handleSelectMediaForEffects}
          onSendToDesign={handleAddMediaToDesign}
        />
      )}

      {/* SECTION 3: ALIGHT MOTION-STYLE DESIGN STUDIO */}
      {activeSection === 'design' && (
        <DesignStudio
          project={designProject}
          onUpdateProject={setDesignProject}
          mediaList={mediaLibrary}
          onImportFiles={handleImportFiles}
          selectedLayerId={selectedDesignLayerId}
          onSelectLayer={setSelectedDesignLayerId}
        />
      )}

      {/* SECTION 4: UNIFIED MEDIA BIN */}
      {activeSection === 'media' && (
        <MediaBinStudio
          mediaList={mediaLibrary}
          activeMediaId={media.id}
          onImportFiles={handleImportFiles}
          onEditInEffects={handleSelectMediaForEffects}
          onOpenInCutout={(asset) => {
            setCutoutInitialMediaId(asset.id);
            setActiveSection('cutout');
          }}
          onAddToDesign={handleAddMediaToDesign}
          onExtractAudio={(asset) => {
            setActiveSection('effects');
            handleOpenExtractAudio(asset);
          }}
          onDeleteMedia={handleDeleteMedia}
        />
      )}

      {/* Mobile Bottom Section Navigation Bar */}
      <MobileSectionBar
        activeSection={activeSection}
        onChangeSection={(sec) => {
          setActiveSection(sec);
          if (sec !== 'effects' && sec !== 'back') setIsPlaying(false);
          if (sec !== 'back') setIsRippleRecording(false);
        }}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        exportMode={activeSection === 'back' ? 'back' : 'effects'}
        engine={engineRef.current}
        projectName={media.name}
        duration={duration}
        backDimensions={backExportDimensions}
        recordedRippleCount={backRipple.recordedNodes.length}
        onExportVideoFrames={handleExportVideoFrames}
        onExportBackVideo={handleExportBackVideo}
      />

      <ExtractAudioModal
        open={extractModalOpen}
        currentMedia={media}
        mediaLibrary={mediaLibrary}
        initialVideo={extractInitialVideo}
        onClose={() => setExtractModalOpen(false)}
        onStartExtract={handleStartExtractAudio}
      />

      {/* Compact non-blocking background audio extraction progress pill */}
      {extractJob && (
        <div
          dir="rtl"
          className={`fixed bottom-16 lg:bottom-4 start-3 z-40 w-[264px] max-w-[calc(100vw-24px)] px-3 py-2.5 rounded-lg border shadow-2xl backdrop-blur-md transition-opacity ${
            extractJob.state === 'error'
              ? 'bg-[#211214]/95 border-[#ef4444]/45 text-[#fca5a5]'
              : 'bg-[#0b1716]/95 border-[#10b981]/40 text-[#ecfdf5]'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                extractJob.state === 'error'
                  ? 'bg-[#ef4444]'
                  : extractJob.state === 'done'
                  ? 'bg-[#34d399]'
                  : 'bg-[#34d399] animate-pulse'
              }`}
            />
            <span className="text-[11px] font-semibold truncate flex-1" dir="auto">
              {extractJob.name}
            </span>
            {extractJob.state !== 'error' && (
              <span className="text-[11px] font-mono-tabular font-semibold text-[#6ee7b7] shrink-0">
                {extractJob.progress}%
              </span>
            )}
            <button
              type="button"
              onClick={handleCancelExtractAudio}
              aria-label={extractJob.state === 'running' ? 'إلغاء الاستخراج' : 'إغلاق'}
              className="p-0.5 text-[#8b93a7] hover:text-white cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
          <div className="text-[10px] opacity-80 mt-0.5 leading-snug">
            {extractJob.status}
          </div>
          {extractJob.state !== 'error' && (
            <div className="mt-1.5 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                style={{ width: `${extractJob.progress}%` }}
                className="h-full bg-[#34d399] transition-[width] duration-150"
              />
            </div>
          )}
        </div>
      )}

      <span className="sr-only">تم تحميل {EFFECTS_LIBRARY.length} تأثير GPU</span>
    </div>
  );
}
