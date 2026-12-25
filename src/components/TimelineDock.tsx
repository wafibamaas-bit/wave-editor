import React, { useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  ChevronLeft,
  Copy,
  Diamond,
  Film,
  Image as ImageIcon,
  Minus,
  Plus,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { sliceWaveform } from '../engine/audioEngine';
import {
  ANIMATABLE_PARAM_LABELS,
  TRANSFORM_PARAM_LABELS,
  formatTimecode,
} from '../engine/keyframes';
import {
  AnimatableParamKey,
  AppliedEffect,
  AudioTrack,
  EasingType,
  MediaAsset,
  MediaTransform,
  SelectedKeyframeRef,
  TransformAnimatableKey,
} from '../types/editor';

interface TimelineDockProps {
  media: MediaAsset;
  mediaTransform: MediaTransform;
  isMediaSelected: boolean;
  effects: AppliedEffect[];
  selectedEffectId: string | null;
  audioTracks: AudioTrack[];
  selectedAudioId: string | null;
  isAudioSelected: boolean;
  selectedKeyframe: SelectedKeyframeRef | null;
  timelineTime: number;
  duration: number;
  zoom: number;
  beatMarkersEnabled: boolean;
  onSeek: (time: number) => void;
  onChangeDuration: (duration: number) => void;
  onChangeZoom: (zoom: number) => void;
  onToggleBeatMarkers: () => void;
  onSelectMediaLayer: () => void;
  onToggleMediaExpanded: () => void;
  onToggleVideoAudioMute: () => void;
  onSelectEffect: (instanceId: string) => void;
  onToggleExpanded: (instanceId: string) => void;
  onTrimEffect: (instanceId: string, startTime: number, endTime: number) => void;
  onOpenExtractAudio: () => void;
  onSelectAudio: (id: string) => void;
  onToggleAudioMute: (id: string) => void;
  onMoveOrTrimAudio: (
    id: string,
    patch: Partial<Pick<AudioTrack, 'startTime' | 'endTime' | 'sourceOffset'>>
  ) => void;
  onSplitAudio: (id: string) => void;
  onDuplicateAudio: (id: string) => void;
  onDeleteAudio: (id: string) => void;
  onSelectKeyframe: (ref: SelectedKeyframeRef | null) => void;
  onMoveKeyframe: (
    instanceId: string,
    paramKey: AnimatableParamKey | TransformAnimatableKey,
    keyframeId: string,
    newTime: number,
    target?: 'effect' | 'media'
  ) => void;
  onChangeSelectedKeyframeEasing: (easing: EasingType) => void;
  onAddKeyframeAtPlayhead: () => void;
  onDeleteSelectedKeyframe: () => void;
}

const DURATION_OPTIONS = [4, 6, 8, 12, 16, 30];

const EASING_OPTIONS: { value: EasingType; label: string }[] = [
  { value: 'linear', label: 'خطي' },
  { value: 'ease-in', label: 'دخول ناعم' },
  { value: 'ease-out', label: 'خروج ناعم' },
  { value: 'ease-in-out', label: 'دخول وخروج ناعم' },
  { value: 'bounce', label: 'ارتداد' },
  { value: 'elastic', label: 'مرن' },
  { value: 'hold', label: 'ثابت' },
];

export const TimelineDock: React.FC<TimelineDockProps> = ({
  media,
  mediaTransform,
  isMediaSelected,
  effects,
  selectedEffectId,
  audioTracks,
  selectedAudioId,
  isAudioSelected,
  selectedKeyframe,
  timelineTime,
  duration,
  zoom,
  beatMarkersEnabled,
  onSeek,
  onChangeDuration,
  onChangeZoom,
  onToggleBeatMarkers,
  onSelectMediaLayer,
  onToggleMediaExpanded,
  onToggleVideoAudioMute,
  onSelectEffect,
  onToggleExpanded,
  onTrimEffect,
  onOpenExtractAudio,
  onSelectAudio,
  onToggleAudioMute,
  onMoveOrTrimAudio,
  onSplitAudio,
  onDuplicateAudio,
  onDeleteAudio,
  onSelectKeyframe,
  onMoveKeyframe,
  onChangeSelectedKeyframeEasing,
  onAddKeyframeAtPlayhead,
  onDeleteSelectedKeyframe,
}) => {
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<
    | { type: 'playhead' }
    | {
        type: 'trim-start' | 'trim-end' | 'move-bar';
        instanceId: string;
        originX: number;
        origStart: number;
        origEnd: number;
      }
    | {
        type: 'audio-trim-start' | 'audio-trim-end' | 'audio-move';
        audioId: string;
        originX: number;
        origStart: number;
        origEnd: number;
        origOffset: number;
        origDuration: number;
      }
    | {
        type: 'move-kf';
        instanceId: string;
        paramKey: AnimatableParamKey | TransformAnimatableKey;
        keyframeId: string;
        target: 'effect' | 'media';
      }
    | null
  >(null);

  const trackWidthPx = Math.max(640, duration * 100 * zoom);

  const timeFromClientX = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(trackWidthPx, clientX - rect.left));
    return Number(((x / trackWidthPx) * duration).toFixed(2));
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    if (dragState.type === 'playhead') {
      onSeek(timeFromClientX(e.clientX));
    } else if (dragState.type === 'move-kf') {
      onMoveKeyframe(
        dragState.instanceId,
        dragState.paramKey,
        dragState.keyframeId,
        timeFromClientX(e.clientX),
        dragState.target
      );
    } else if (
      dragState.type === 'audio-move' ||
      dragState.type === 'audio-trim-start' ||
      dragState.type === 'audio-trim-end'
    ) {
      const dx = e.clientX - dragState.originX;
      const dt = (dx / trackWidthPx) * duration;
      if (dragState.type === 'audio-move') {
        const span = dragState.origEnd - dragState.origStart;
        const nextStart = Math.max(0, Math.min(duration - span, dragState.origStart + dt));
        onMoveOrTrimAudio(dragState.audioId, {
          startTime: Number(nextStart.toFixed(2)),
          endTime: Number((nextStart + span).toFixed(2)),
        });
      } else if (dragState.type === 'audio-trim-start') {
        const minDelta = Math.max(-dragState.origOffset, -dragState.origStart);
        const maxDelta = dragState.origEnd - dragState.origStart - 0.15;
        const clampedDt = Math.max(minDelta, Math.min(maxDelta, dt));
        onMoveOrTrimAudio(dragState.audioId, {
          startTime: Number((dragState.origStart + clampedDt).toFixed(2)),
          sourceOffset: Number((dragState.origOffset + clampedDt).toFixed(2)),
        });
      } else if (dragState.type === 'audio-trim-end') {
        const maxEnd = Math.min(
          duration,
          dragState.origStart + (dragState.origDuration - dragState.origOffset)
        );
        const nextEnd = Math.max(dragState.origStart + 0.15, Math.min(maxEnd, dragState.origEnd + dt));
        onMoveOrTrimAudio(dragState.audioId, {
          endTime: Number(nextEnd.toFixed(2)),
        });
      }
    } else {
      const el = trackAreaRef.current;
      if (!el) return;
      const dx = e.clientX - dragState.originX;
      const dt = (dx / trackWidthPx) * duration;
      if (dragState.type === 'trim-start') {
        const nextStart = Math.max(0, Math.min(dragState.origEnd - 0.2, dragState.origStart + dt));
        onTrimEffect(dragState.instanceId, Number(nextStart.toFixed(2)), dragState.origEnd);
      } else if (dragState.type === 'trim-end') {
        const nextEnd = Math.min(duration, Math.max(dragState.origStart + 0.2, dragState.origEnd + dt));
        onTrimEffect(dragState.instanceId, dragState.origStart, Number(nextEnd.toFixed(2)));
      } else if (dragState.type === 'move-bar') {
        const span = dragState.origEnd - dragState.origStart;
        const nextStart = Math.max(0, Math.min(duration - span, dragState.origStart + dt));
        onTrimEffect(
          dragState.instanceId,
          Number(nextStart.toFixed(2)),
          Number((nextStart + span).toFixed(2))
        );
      }
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const ticks = useMemo(() => {
    const step = zoom < 0.7 ? 2 : 1;
    const list: number[] = [];
    for (let t = 0; t <= duration; t += step) {
      list.push(t);
    }
    return list;
  }, [duration, zoom]);

  const beatTimes = useMemo(() => {
    if (!beatMarkersEnabled) return [];
    const list: number[] = [];
    for (let t = 0.5; t < duration; t += 0.5) {
      list.push(Number(t.toFixed(2)));
    }
    return list;
  }, [beatMarkersEnabled, duration]);

  const mediaKfKeys = (Object.keys(mediaTransform.keyframes) as TransformAnimatableKey[]).filter(
    (k) => (mediaTransform.keyframes[k]?.length ?? 0) > 0
  );

  // Look up easing of currently selected keyframe
  const selectedKfEasing: EasingType | null = useMemo(() => {
    if (!selectedKeyframe) return null;
    if (selectedKeyframe.target === 'media' || selectedKeyframe.instanceId === '__media__') {
      const list = mediaTransform.keyframes[selectedKeyframe.paramKey as TransformAnimatableKey];
      return list?.find((k) => k.id === selectedKeyframe.keyframeId)?.easing ?? null;
    }
    const ef = effects.find((e) => e.instanceId === selectedKeyframe.instanceId);
    const list = ef?.keyframes[selectedKeyframe.paramKey as AnimatableParamKey];
    return list?.find((k) => k.id === selectedKeyframe.keyframeId)?.easing ?? null;
  }, [effects, mediaTransform.keyframes, selectedKeyframe]);

  const selectedAudio = useMemo(
    () => (isAudioSelected ? audioTracks.find((a) => a.id === selectedAudioId) ?? null : null),
    [audioTracks, isAudioSelected, selectedAudioId]
  );
  const canSplitSelectedAudio = Boolean(
    selectedAudio &&
      timelineTime > selectedAudio.startTime + 0.15 &&
      timelineTime < selectedAudio.endTime - 0.15
  );
  const durationOptions = useMemo(() => {
    const set = new Set<number>(DURATION_OPTIONS);
    set.add(duration);
    return Array.from(set).sort((a, b) => a - b);
  }, [duration]);

  const playheadPct = (Math.min(duration, Math.max(0, timelineTime)) / duration) * 100;

  return (
    <section
      className="h-full lg:h-[196px] shrink-0 flex flex-col bg-[#0b0d12] border-t border-[#232732] select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      {/* Timeline toolbar */}
      <div className="h-9 shrink-0 ps-4 pe-3 flex items-center justify-between gap-2 border-b border-[#1c202b] bg-[#0d0f14] overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-[#f2f4f8]">الخط الزمني</span>

          <div className="h-3.5 w-px bg-[#232732]" />

          <button
            type="button"
            disabled={!selectedEffectId && !isMediaSelected}
            onClick={onAddKeyframeAtPlayhead}
            title="إضافة إطار مفتاحي عند المؤشر"
            className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#f59e0b] bg-[#2a2112] hover:bg-[#382b15] disabled:opacity-30 disabled:pointer-events-none rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Diamond className="w-3 h-3 fill-current" />
            <span>إضافة إطار مفتاحي</span>
          </button>

          {selectedKeyframe && selectedKfEasing && (
            <select
              aria-label="منحنى حركة الإطار المفتاحي المحدد"
              value={selectedKfEasing}
              onChange={(e) => onChangeSelectedKeyframeEasing(e.target.value as EasingType)}
              className="h-6 px-1.5 text-[10px] bg-[#151821] border border-[#f59e0b]/45 rounded text-[#fde68a] focus:outline-none cursor-pointer"
            >
              {EASING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {selectedKeyframe && (
            <button
              type="button"
              onClick={onDeleteSelectedKeyframe}
              title="حذف الإطار المفتاحي المحدد"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#f87171] bg-[#2b1517] hover:bg-[#3b1c1f] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>حذف</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenExtractAudio}
            title="استخراج الصوت من الفيديو"
            className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#6ee7b7] bg-[#0c2420] hover:bg-[#11332d] border border-[#10b981]/40 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AudioWaveform className="w-3 h-3" />
            <span>استخراج الصوت من الفيديو</span>
          </button>

          {selectedAudio && (
            <>
              <button
                type="button"
                disabled={!canSplitSelectedAudio}
                onClick={() => onSplitAudio(selectedAudio.id)}
                title="تقسيم الصوت عند المؤشر"
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#e2e8f0] bg-[#161c28] hover:bg-[#222a3a] border border-[#2c3447] disabled:opacity-30 disabled:pointer-events-none rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Scissors className="w-3 h-3" />
                <span>تقسيم</span>
              </button>
              <button
                type="button"
                onClick={() => onDuplicateAudio(selectedAudio.id)}
                title="تكرار الصوت"
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#e2e8f0] bg-[#161c28] hover:bg-[#222a3a] border border-[#2c3447] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>تكرار</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleAudioMute(selectedAudio.id)}
                title={selectedAudio.muted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                className={`p-1 rounded border transition-colors cursor-pointer shrink-0 ${
                  selectedAudio.muted
                    ? 'bg-[#2b1517] border-[#ef4444]/40 text-[#f87171]'
                    : 'bg-[#161c28] border-[#2c3447] text-[#6ee7b7]'
                }`}
              >
                {selectedAudio.muted ? (
                  <VolumeX className="w-3 h-3" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onDeleteAudio(selectedAudio.id)}
                title="حذف مسار الصوت"
                className="p-1 rounded bg-[#2b1517] hover:bg-[#3b1c1f] border border-[#ef4444]/40 text-[#f87171] cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleBeatMarkers}
            title="إظهار / إخفاء شبكة الإيقاع 120 BPM"
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              beatMarkersEnabled
                ? 'bg-[#172536] border-[#38bdf8]/60 text-[#7dd3fc]'
                : 'bg-[#141720] border-[#232732] text-[#8b93a7] hover:text-[#e5e9f0]'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>شبكة الإيقاع</span>
          </button>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] text-[#8b93a7]">
            <span>المدة</span>
            <select
              value={duration}
              onChange={(e) => onChangeDuration(Number(e.target.value))}
              className="h-6 px-1.5 text-[11px] font-mono-tabular bg-[#151821] border border-[#232732] rounded text-[#e5e9f0] focus:outline-none cursor-pointer"
            >
              {durationOptions.map((d) => (
                <option key={d} value={d}>
                  {d} ث
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1" dir="ltr">
            <button
              type="button"
              onClick={() => onChangeZoom(Math.max(0.5, Number((zoom - 0.25).toFixed(2))))}
              title="تصغير الخط الزمني"
              aria-label="تصغير الخط الزمني"
              className="p-1 text-[#8b93a7] hover:text-[#f2f4f8] rounded hover:bg-[#191d26] cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="text-[10px] font-mono-tabular text-[#7d869c] w-9 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onChangeZoom(Math.min(3, Number((zoom + 0.25).toFixed(2))))}
              title="تكبير الخط الزمني"
              aria-label="تكبير الخط الزمني"
              className="p-1 text-[#8b93a7] hover:text-[#f2f4f8] rounded hover:bg-[#191d26] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Main timeline grid: fixed track headers + scrollable track canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Headers — inset away from far right edge with comfortable card spacing */}
        <div className="w-44 sm:w-52 shrink-0 flex flex-col ps-3 pe-1.5 border-e border-[#232732] bg-[#0d0f14]">
          {/* Ruler corner */}
          <div className="h-6 shrink-0 px-2 flex items-center text-[10px] font-mono-tabular text-[#7d869c] border-b border-[#1c202b]" dir="ltr">
            {formatTimecode(timelineTime)}
          </div>

          <div className="flex-1 overflow-y-auto py-1">
            {/* Base Media Track Card */}
            <div className="h-10 py-1">
              <div
                onClick={onSelectMediaLayer}
                className={`h-full px-2 rounded-md border flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isMediaSelected
                    ? 'bg-[#17243b] border-[#3b82f6] text-[#f2f4f8]'
                    : 'bg-[#131722] border-[#252c3d] text-[#d8dee9] hover:border-[#374159]'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMediaExpanded();
                  }}
                  className="p-0.5 text-[#6d768a] hover:text-[#f2f4f8] cursor-pointer shrink-0"
                >
                  {mediaTransform.expanded ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronLeft className="w-3 h-3" />
                  )}
                </button>
                {media.type === 'video' ? (
                  <Film className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
                )}
                <span className="text-[11px] font-medium truncate">{media.name}</span>
                {media.type === 'video' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleVideoAudioMute();
                    }}
                    title={
                      mediaTransform.audioRemoved
                        ? 'تمت إزالة صوت الفيديو الأصلي'
                        : mediaTransform.audioMuted
                        ? 'إلغاء كتم صوت الفيديو الأصلي'
                        : 'كتم صوت الفيديو الأصلي'
                    }
                    className={`ms-auto p-0.5 rounded cursor-pointer shrink-0 ${
                      mediaTransform.audioMuted || mediaTransform.audioRemoved
                        ? 'text-[#f87171]'
                        : 'text-[#8b93a7] hover:text-white'
                    }`}
                  >
                    {mediaTransform.audioMuted || mediaTransform.audioRemoved ? (
                      <VolumeX className="w-3 h-3" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                  </button>
                )}
                {mediaKfKeys.length > 0 && (
                  <Diamond
                    className={`w-2.5 h-2.5 text-[#f59e0b] shrink-0 ${
                      media.type === 'video' ? '' : 'ms-auto'
                    }`}
                    fill="currentColor"
                  />
                )}
              </div>
            </div>

            {mediaTransform.expanded &&
              mediaKfKeys.map((pk) => (
                <div
                  key={`media-${pk}`}
                  className="h-6 ps-5 pe-2 my-0.5 rounded bg-[#0a0c11] border border-[#181d28] flex items-center justify-between text-[10px] text-[#7d869c]"
                >
                  <span className="truncate">{TRANSFORM_PARAM_LABELS[pk]}</span>
                  <span className="font-mono-tabular opacity-60">
                    {mediaTransform.keyframes[pk]?.length ?? 0}
                  </span>
                </div>
              ))}

            {/* Effect Track Cards */}
            {effects.map((ef) => {
              const kfParamKeys = (
                Object.keys(ef.keyframes) as AnimatableParamKey[]
              ).filter((k) => (ef.keyframes[k]?.length ?? 0) > 0);
              const isSelected = !isMediaSelected && ef.instanceId === selectedEffectId;
              return (
                <React.Fragment key={ef.instanceId}>
                  <div className="h-9 py-0.5">
                    <div
                      onClick={() => onSelectEffect(ef.instanceId)}
                      className={`h-full px-2 rounded-md border flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#17243b] border-[#3b82f6] text-[#f2f4f8]'
                          : 'bg-[#11151e] border-[#202636] text-[#b6bdce] hover:border-[#323a4f]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleExpanded(ef.instanceId);
                        }}
                        className="p-0.5 text-[#6d768a] hover:text-[#f2f4f8] cursor-pointer shrink-0"
                      >
                        {ef.expanded ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronLeft className="w-3 h-3" />
                        )}
                      </button>
                      <span className="text-[11px] font-medium truncate">
                        {ef.name}
                      </span>
                      {kfParamKeys.length > 0 && (
                        <Diamond
                          className="w-2.5 h-2.5 ms-auto text-[#f59e0b] shrink-0"
                          fill="currentColor"
                        />
                      )}
                    </div>
                  </div>

                  {ef.expanded &&
                    kfParamKeys.map((pk) => (
                      <div
                        key={pk}
                        className="h-6 ps-5 pe-2 my-0.5 rounded bg-[#0a0c11] border border-[#181d28] flex items-center justify-between text-[10px] text-[#7d869c]"
                      >
                        <span className="truncate">
                          {ANIMATABLE_PARAM_LABELS[pk]}
                        </span>
                        <span className="font-mono-tabular opacity-60">
                          {ef.keyframes[pk]?.length ?? 0}
                        </span>
                      </div>
                    ))}
                </React.Fragment>
              );
            })}

            {/* Extracted Audio Track Headers */}
            {audioTracks.map((aud) => {
              const active = isAudioSelected && aud.id === selectedAudioId;
              return (
                <div key={`ah-${aud.id}`} className="h-10 py-0.5">
                  <div
                    onClick={() => onSelectAudio(aud.id)}
                    className={`h-full px-2 rounded-md border flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#0e2a25] border-[#10b981] text-[#ecfdf5]'
                        : 'bg-[#0c1717] border-[#19332f] text-[#a7f3d0] hover:border-[#245049]'
                    }`}
                  >
                    <AudioWaveform className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
                    <span className="text-[11px] font-medium truncate flex-1" dir="auto">
                      {aud.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleAudioMute(aud.id);
                      }}
                      title={aud.muted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                      className={`p-0.5 rounded cursor-pointer shrink-0 ${
                        aud.muted ? 'text-[#f87171]' : 'text-[#6ee7b7] hover:text-white'
                      }`}
                    >
                      {aud.muted ? (
                        <VolumeX className="w-3 h-3" />
                      ) : (
                        <Volume2 className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Scrollable Tracks & Ruler — kept LTR so left-to-right time math & dragging remain exact */}
        <div dir="ltr" className="flex-1 overflow-x-auto overflow-y-auto relative bg-[#090b0f] touch-pan-x">
          <div
            ref={trackAreaRef}
            style={{ width: `${trackWidthPx}px` }}
            className="min-h-full relative"
          >
            {/* Time Ruler */}
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onSeek(timeFromClientX(e.clientX));
                setDragState({ type: 'playhead' });
              }}
              className="h-6 sticky top-0 z-10 bg-[#0d0f14] border-b border-[#1c202b] cursor-ew-resize relative touch-none"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: `${(t / duration) * 100}%` }}
                  className="absolute bottom-0 h-3 border-l border-[#303748] pl-1 text-[10px] font-mono-tabular text-[#7d869c]"
                >
                  {t}s
                </div>
              ))}
              {beatTimes.map((bt) => (
                <div
                  key={bt}
                  style={{ left: `${(bt / duration) * 100}%` }}
                  className="absolute bottom-0 h-1.5 w-px bg-[#38bdf8]/45"
                />
              ))}
            </div>

            {/* Base Media Clip Bar + Summary Keyframes */}
            <div className="pt-1">
              <div
                onClick={onSelectMediaLayer}
                className="h-10 border-b border-[#1a1e28] relative flex items-center px-1 cursor-pointer"
              >
              <div
                className={`h-6 w-full rounded-sm border flex items-center px-2 text-[10px] font-medium overflow-hidden ${
                  isMediaSelected
                    ? 'bg-[#1c3052] border-[#3b82f6] text-white'
                    : 'bg-[#162033] border-[#283c63] text-[#93c5fd]'
                }`}
              >
                <span className="truncate" dir="rtl">
                  {media.name} ({media.type === 'video' ? 'مقطع فيديو' : 'طبقة صورة'})
                </span>
              </div>

              {!mediaTransform.expanded &&
                mediaKfKeys.flatMap((pk) =>
                  (mediaTransform.keyframes[pk] ?? []).map((kf) => (
                    <button
                      key={`m-${pk}-${kf.id}`}
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectMediaLayer();
                        onSelectKeyframe({
                          instanceId: '__media__',
                          paramKey: pk,
                          keyframeId: kf.id,
                          target: 'media',
                        });
                        onSeek(kf.time);
                      }}
                      style={{ left: `${(kf.time / duration) * 100}%` }}
                      title={`${TRANSFORM_PARAM_LABELS[pk]} at ${kf.time.toFixed(2)}s (${kf.easing})`}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[5] w-2.5 h-2.5 rotate-45 bg-[#f59e0b] border border-[#090a0d] hover:scale-125 transition-transform cursor-pointer"
                    />
                  ))
                )}
              </div>
            </div>

            {/* Expanded Base Media Keyframe Sub-Tracks */}
            {mediaTransform.expanded &&
              mediaKfKeys.map((pk) => (
                <div
                  key={`mtrk-${pk}`}
                  className="h-6 my-0.5 border-b border-[#161a23] bg-[#080a0e] relative"
                >
                  {(mediaTransform.keyframes[pk] ?? []).map((kf) => {
                    const isKfSel =
                      selectedKeyframe?.target === 'media' &&
                      selectedKeyframe?.paramKey === pk &&
                      selectedKeyframe?.keyframeId === kf.id;
                    return (
                      <button
                        key={kf.id}
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          onSelectMediaLayer();
                          onSelectKeyframe({
                            instanceId: '__media__',
                            paramKey: pk,
                            keyframeId: kf.id,
                            target: 'media',
                          });
                          setDragState({
                            type: 'move-kf',
                            instanceId: '__media__',
                            paramKey: pk,
                            keyframeId: kf.id,
                            target: 'media',
                          });
                        }}
                        style={{ left: `${(kf.time / duration) * 100}%` }}
                        title={`${TRANSFORM_PARAM_LABELS[pk]}: ${kf.value.toFixed(2)} @ ${kf.time.toFixed(2)}s (${kf.easing})`}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rotate-45 border cursor-ew-resize transition-transform touch-none ${
                          isKfSel
                            ? 'bg-[#fef08a] border-[#f59e0b] scale-125'
                            : 'bg-[#f59e0b] border-[#090a0d] hover:scale-125'
                        }`}
                      />
                    );
                  })}
                </div>
              ))}

            {/* Effect Track Bars */}
            {effects.map((ef) => {
              const startPct = (ef.startTime / duration) * 100;
              const widthPct = (Math.max(0.2, ef.endTime - ef.startTime) / duration) * 100;
              const isSelected = !isMediaSelected && ef.instanceId === selectedEffectId;
              const kfParamKeys = (
                Object.keys(ef.keyframes) as AnimatableParamKey[]
              ).filter((k) => (ef.keyframes[k]?.length ?? 0) > 0);

              return (
                <React.Fragment key={ef.instanceId}>
                  <div className="h-9 border-b border-[#1a1e28] relative">
                    {/* Beat lines */}
                    {beatTimes.map((bt) => (
                      <div
                        key={bt}
                        style={{ left: `${(bt / duration) * 100}%` }}
                        className="absolute inset-y-0 w-px bg-[#38bdf8]/10 pointer-events-none"
                      />
                    ))}

                    {/* Draggable In/Out trim bar */}
                    <div
                      style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectEffect(ef.instanceId);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragState({
                          type: 'move-bar',
                          instanceId: ef.instanceId,
                          originX: e.clientX,
                          origStart: ef.startTime,
                          origEnd: ef.endTime,
                        });
                      }}
                      className={`absolute top-1.5 bottom-1.5 rounded-sm border flex items-center justify-between px-2 cursor-grab active:cursor-grabbing overflow-hidden transition-colors touch-none ${
                        isSelected
                          ? 'bg-[#203354] border-[#3b82f6] text-[#f2f4f8]'
                          : 'bg-[#171c29] border-[#2d3549] text-[#b6bdce] hover:border-[#424d69]'
                      } ${!ef.enabled ? 'opacity-40' : ''}`}
                    >
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragState({
                            type: 'trim-start',
                            instanceId: ef.instanceId,
                            originX: e.clientX,
                            origStart: ef.startTime,
                            origEnd: ef.endTime,
                          });
                        }}
                        className="absolute left-0 inset-y-0 w-2.5 cursor-ew-resize hover:bg-[#3b82f6]/60"
                      />

                      <span className="text-[10px] font-medium truncate pointer-events-none pl-1 pr-1">
                        {ef.name}
                      </span>

                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragState({
                            type: 'trim-end',
                            instanceId: ef.instanceId,
                            originX: e.clientX,
                            origStart: ef.startTime,
                            origEnd: ef.endTime,
                          });
                        }}
                        className="absolute right-0 inset-y-0 w-2.5 cursor-ew-resize hover:bg-[#3b82f6]/60"
                      />
                    </div>

                    {/* Collapsed keyframe summary diamonds */}
                    {!ef.expanded &&
                      kfParamKeys.flatMap((pk) =>
                        (ef.keyframes[pk] ?? []).map((kf) => (
                          <button
                            key={`${pk}-${kf.id}`}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectEffect(ef.instanceId);
                              onSelectKeyframe({
                                instanceId: ef.instanceId,
                                paramKey: pk,
                                keyframeId: kf.id,
                                target: 'effect',
                              });
                              onSeek(kf.time);
                            }}
                            style={{ left: `${(kf.time / duration) * 100}%` }}
                            title={`${ANIMATABLE_PARAM_LABELS[pk]} at ${kf.time.toFixed(2)}s (${kf.easing})`}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[5] w-2.5 h-2.5 rotate-45 bg-[#f59e0b] border border-[#090a0d] hover:scale-125 transition-transform cursor-pointer"
                          />
                        ))
                      )}
                  </div>

                  {/* Expanded per-parameter keyframe sub-tracks */}
                  {ef.expanded &&
                    kfParamKeys.map((pk) => (
                      <div
                        key={pk}
                        className="h-6 my-0.5 border-b border-[#161a23] bg-[#080a0e] relative"
                      >
                        {(ef.keyframes[pk] ?? []).map((kf) => {
                          const isKfSel =
                            selectedKeyframe?.target !== 'media' &&
                            selectedKeyframe?.instanceId === ef.instanceId &&
                            selectedKeyframe?.paramKey === pk &&
                            selectedKeyframe?.keyframeId === kf.id;
                          return (
                            <button
                              key={kf.id}
                              type="button"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                e.currentTarget.setPointerCapture(e.pointerId);
                                onSelectEffect(ef.instanceId);
                                onSelectKeyframe({
                                  instanceId: ef.instanceId,
                                  paramKey: pk,
                                  keyframeId: kf.id,
                                  target: 'effect',
                                });
                                setDragState({
                                  type: 'move-kf',
                                  instanceId: ef.instanceId,
                                  paramKey: pk,
                                  keyframeId: kf.id,
                                  target: 'effect',
                                });
                              }}
                              style={{ left: `${(kf.time / duration) * 100}%` }}
                              title={`${ANIMATABLE_PARAM_LABELS[pk]}: ${kf.value.toFixed(2)} @ ${kf.time.toFixed(2)}s (${kf.easing})`}
                              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rotate-45 border cursor-ew-resize transition-transform touch-none ${
                                isKfSel
                                  ? 'bg-[#fef08a] border-[#f59e0b] scale-125'
                                  : 'bg-[#f59e0b] border-[#090a0d] hover:scale-125'
                              }`}
                            />
                          );
                        })}
                      </div>
                    ))}
                </React.Fragment>
              );
            })}

            {/* Extracted Audio Waveform Track Bars */}
            {audioTracks.map((aud) => {
              const clipDuration = Math.max(0.15, aud.endTime - aud.startTime);
              const startPct = (aud.startTime / duration) * 100;
              const widthPct = (clipDuration / duration) * 100;
              const active = isAudioSelected && aud.id === selectedAudioId;
              const barCount = Math.max(28, Math.min(140, Math.round((clipDuration / duration) * trackWidthPx * 0.25)));
              const bars = sliceWaveform(aud, barCount);
              const fadeInPct = Math.min(100, (Math.max(0, aud.fadeIn) / clipDuration) * 100);
              const fadeOutPct = Math.min(100, (Math.max(0, aud.fadeOut) / clipDuration) * 100);

              return (
                <div key={`at-${aud.id}`} className="h-10 border-b border-[#16201f] relative">
                  {beatTimes.map((bt) => (
                    <div
                      key={bt}
                      style={{ left: `${(bt / duration) * 100}%` }}
                      className="absolute inset-y-0 w-px bg-[#38bdf8]/10 pointer-events-none"
                    />
                  ))}

                  <div
                    style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectAudio(aud.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragState({
                        type: 'audio-move',
                        audioId: aud.id,
                        originX: e.clientX,
                        origStart: aud.startTime,
                        origEnd: aud.endTime,
                        origOffset: aud.sourceOffset,
                        origDuration: aud.originalDuration,
                      });
                    }}
                    className={`absolute top-1 bottom-1 rounded-sm border overflow-hidden cursor-grab active:cursor-grabbing touch-none transition-colors ${
                      active
                        ? 'bg-[#0b2e28] border-[#34d399]'
                        : 'bg-[#0a1f1c] border-[#1b4a42] hover:border-[#2a7367]'
                    } ${aud.muted ? 'opacity-40' : ''}`}
                  >
                    {/* Live Waveform SVG */}
                    <svg
                      viewBox={`0 0 ${bars.length || 1} 32`}
                      preserveAspectRatio="none"
                      className="w-full h-full pointer-events-none block"
                    >
                      {bars.map((amp, i) => {
                        const h = Math.max(1.5, amp * 26 * Math.min(1.3, aud.volume));
                        const y = (32 - h) / 2;
                        return (
                          <rect
                            key={i}
                            x={i + 0.15}
                            y={y}
                            width={0.7}
                            height={Math.min(30, h)}
                            rx={0.25}
                            fill={aud.muted ? '#64748b' : active ? '#6ee7b7' : '#34d399'}
                            fillOpacity={active ? 0.92 : 0.72}
                          />
                        );
                      })}
                    </svg>

                    {/* Fade-in visual overlay */}
                    {fadeInPct > 0.5 && (
                      <div
                        style={{
                          width: `${fadeInPct}%`,
                          clipPath: 'polygon(0 0, 100% 0, 0 100%)',
                        }}
                        className="absolute inset-y-0 left-0 bg-black/55 pointer-events-none border-r border-white/25"
                      />
                    )}

                    {/* Fade-out visual overlay */}
                    {fadeOutPct > 0.5 && (
                      <div
                        style={{
                          width: `${fadeOutPct}%`,
                          clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
                        }}
                        className="absolute inset-y-0 right-0 bg-black/55 pointer-events-none border-l border-white/25"
                      />
                    )}

                    {/* Label pill */}
                    <div className="pointer-events-none absolute top-0.5 left-1.5 right-1.5 flex items-center justify-between text-[9px] font-medium text-[#ecfdf5] drop-shadow">
                      <span className="truncate">{aud.name}</span>
                      <span className="font-mono-tabular shrink-0 ms-1 opacity-85">
                        {Math.round(aud.volume * 100)}%
                      </span>
                    </div>

                    {/* Left trim handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectAudio(aud.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragState({
                          type: 'audio-trim-start',
                          audioId: aud.id,
                          originX: e.clientX,
                          origStart: aud.startTime,
                          origEnd: aud.endTime,
                          origOffset: aud.sourceOffset,
                          origDuration: aud.originalDuration,
                        });
                      }}
                      className="absolute left-0 inset-y-0 w-2.5 cursor-ew-resize hover:bg-[#34d399]/60"
                    />

                    {/* Right trim handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectAudio(aud.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragState({
                          type: 'audio-trim-end',
                          audioId: aud.id,
                          originX: e.clientX,
                          origStart: aud.startTime,
                          origEnd: aud.endTime,
                          origOffset: aud.sourceOffset,
                          origDuration: aud.originalDuration,
                        });
                      }}
                      className="absolute right-0 inset-y-0 w-2.5 cursor-ew-resize hover:bg-[#34d399]/60"
                    />
                  </div>
                </div>
              );
            })}

            {/* Directly draggable Playhead indicator line (touch-friendly hit area) */}
            <div
              style={{ left: `${playheadPct}%` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onSeek(timeFromClientX(e.clientX));
                setDragState({ type: 'playhead' });
              }}
              className="absolute top-0 bottom-0 -ml-3 w-6 flex justify-center cursor-ew-resize z-20 touch-none"
              aria-label="سحب مؤشر التشغيل"
            >
              <div className="relative h-full w-[1.5px] bg-[#ef4444]">
                <div className="absolute -top-0 -left-[6px] w-0 h-0 border-l-[6.5px] border-r-[6.5px] border-t-[8px] border-l-transparent border-r-transparent border-t-[#ef4444]" />
                <div className="absolute top-1.5 -left-[5px] w-[11px] h-[11px] rounded-full bg-[#ef4444] border border-white/80 shadow" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

interface MobileScrubberStripProps {
  timelineTime: number;
  duration: number;
  effects: AppliedEffect[];
  mediaTransform: MediaTransform;
  canAddKeyframe: boolean;
  onSeek: (time: number) => void;
  onAddKeyframe: () => void;
}

export const MobileScrubberStrip: React.FC<MobileScrubberStripProps> = ({
  timelineTime,
  duration,
  effects,
  mediaTransform,
  canAddKeyframe,
  onSeek,
  onAddKeyframe,
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const seekFromClientX = (clientX: number) => {
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((pct * duration).toFixed(2)));
  };

  const allKfTimes: number[] = [];
  Object.values(mediaTransform.keyframes).forEach((list) => {
    list?.forEach((k) => allKfTimes.push(k.time));
  });
  effects.forEach((ef) => {
    Object.values(ef.keyframes).forEach((list) => {
      list?.forEach((k) => allKfTimes.push(k.time));
    });
  });

  const playheadPct = (Math.min(duration, Math.max(0, timelineTime)) / Math.max(0.1, duration)) * 100;

  return (
    <div className="lg:hidden shrink-0 px-3 py-2 bg-[#0b0d12] border-t border-[#1c202b] flex items-center gap-2.5 select-none">
      <div
        ref={barRef}
        dir="ltr"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          seekFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          seekFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="flex-1 h-8 relative flex items-center cursor-ew-resize touch-none"
        aria-label="تمرير الخط الزمني"
      >
        <div className="w-full h-1.5 rounded-full bg-[#1e2433] relative overflow-hidden">
          <div
            style={{ width: `${playheadPct}%` }}
            className="h-full bg-[#3b82f6]/80"
          />
        </div>

        {/* Keyframe diamond markers */}
        {allKfTimes.map((t, idx) => (
          <span
            key={`${t}-${idx}`}
            style={{ left: `${(Math.min(duration, t) / Math.max(0.1, duration)) * 100}%` }}
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-[#f59e0b] border border-[#090a0d]"
          />
        ))}

        {/* Draggable playhead thumb */}
        <div
          style={{ left: `${playheadPct}%` }}
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#ef4444] border-2 border-white shadow-md"
        />
      </div>

      <button
        type="button"
        disabled={!canAddKeyframe}
        onClick={onAddKeyframe}
        title="إضافة إطار مفتاحي عند المؤشر"
        className="h-7 px-2 flex items-center gap-1 rounded bg-[#2a2112] border border-[#f59e0b]/40 text-[#f59e0b] text-[10px] font-medium disabled:opacity-30 shrink-0 cursor-pointer"
      >
        <Diamond className="w-3 h-3 fill-current" />
        <span>إطار</span>
      </button>
    </div>
  );
};
