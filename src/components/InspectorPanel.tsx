import React from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  AudioWaveform,
  Copy,
  Diamond,
  Download,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  Link2,
  Lock,
  RotateCcw,
  Scissors,
  Trash2,
  Unlink2,
  Unlock,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import {
  findKeyframeAtTime,
  normalizeAngle360,
  resolveEffectParamsAtTime,
  resolveMediaTransformAtTime,
} from '../engine/keyframes';
import {
  AnimatableParamKey,
  AnimationMode,
  AppliedEffect,
  AudioTrack,
  BlendMode,
  EasingType,
  EffectDefinition,
  EffectParams,
  MediaTransform,
  TransformAnimatableKey,
} from '../types/editor';

const COLOR_SWATCHES = [
  '#38bdf8',
  '#3b82f6',
  '#818cf8',
  '#ec4899',
  '#ef4444',
  '#fb923c',
  '#fbbf24',
  '#22c55e',
  '#2dd4bf',
  '#f8fafc',
];

const COLOR_COMBOS: { label: string; a: string; b: string }[] = [
  { label: 'ثلجي', a: '#38bdf8', b: '#6366f1' },
  { label: 'غروب', a: '#fb923c', b: '#ec4899' },
  { label: 'نيون', a: '#2dd4bf', b: '#a855f7' },
  { label: 'ذهبي', a: '#fbbf24', b: '#ef4444' },
];

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: 'عادي' },
  { value: 'screen', label: 'شاشة' },
  { value: 'add', label: 'إضافة' },
  { value: 'overlay', label: 'تراكب' },
  { value: 'multiply', label: 'ضرب' },
  { value: 'soft-light', label: 'ضوء ناعم' },
  { value: 'difference', label: 'فرق' },
];

const ANIMATION_MODES: { value: AnimationMode; label: string }[] = [
  { value: 'static', label: 'ثابت' },
  { value: 'pulse', label: 'نبض' },
  { value: 'sweep', label: 'مسح' },
  { value: 'beat', label: 'نبض الإيقاع' },
  { value: 'spin', label: 'دوران' },
  { value: 'wave', label: 'موجة' },
  { value: 'flicker', label: 'وميض' },
  { value: 'burst', label: 'انفجار' },
];

const EASING_OPTIONS: { value: EasingType; label: string }[] = [
  { value: 'linear', label: 'خطي' },
  { value: 'ease-in', label: 'دخول ناعم' },
  { value: 'ease-out', label: 'خروج ناعم' },
  { value: 'ease-in-out', label: 'دخول وخروج' },
  { value: 'bounce', label: 'ارتداد' },
  { value: 'elastic', label: 'مرن' },
  { value: 'hold', label: 'ثابت' },
];

interface SimpleSliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  hasAnyKf?: boolean;
  exactKf?: boolean;
  disableKeyframe?: boolean;
  disabled?: boolean;
  numericValue?: number;
  onNumericChange?: (v: number) => void;
  onChange: (value: number) => void;
  onToggleKeyframe?: () => void;
}

const SimpleSliderRow: React.FC<SimpleSliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  hasAnyKf = false,
  exactKf = false,
  disableKeyframe = false,
  disabled = false,
  numericValue,
  onNumericChange,
  onChange,
  onToggleKeyframe,
}) => {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 min-h-[30px]">
        <div className="flex items-center gap-2 min-w-0">
          {!disableKeyframe && onToggleKeyframe && (
            <button
              type="button"
              onClick={onToggleKeyframe}
              disabled={disabled}
              title={
                exactKf
                  ? `إزالة إطار مفتاحي لـ ${label} عند المؤشر`
                  : `إضافة إطار مفتاحي لـ ${label} عند المؤشر`
              }
              className={`p-2 -ms-2 rounded transition-colors cursor-pointer disabled:opacity-30 touch-manipulation ${
                exactKf
                  ? 'text-[#f59e0b]'
                  : hasAnyKf
                  ? 'text-[#60a5fa] hover:text-[#f59e0b]'
                  : 'text-[#5b6478] hover:text-[#cbd5e1]'
              }`}
            >
              <Diamond className="w-4 h-4" fill={exactKf ? 'currentColor' : 'none'} />
            </button>
          )}
          <span className="text-[13px] font-medium text-[#d2d8e6] truncate">
            {label}
          </span>
        </div>
        {onNumericChange && numericValue !== undefined ? (
          <input
            type="number"
            dir="ltr"
            value={numericValue}
            disabled={disabled}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (!Number.isNaN(parsed)) onNumericChange(parsed);
            }}
            className="w-[72px] h-8 px-2 text-end text-xs font-mono-tabular bg-[#151821] border border-[#2b3242] rounded-md text-[#f2f4f8] focus:outline-none focus:border-[#3b82f6] disabled:opacity-40"
          />
        ) : (
          <span dir="ltr" className="text-xs font-mono-tabular text-[#a3adc2] shrink-0">
            {displayValue}
          </span>
        )}
      </div>
      <div className="py-2.5 flex items-center" dir="ltr">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="studio-slider disabled:opacity-40"
        />
      </div>
    </div>
  );
};

interface InspectorPanelProps {
  mediaName: string;
  mediaType: 'image' | 'video';
  mediaTransform: MediaTransform;
  isMediaSelected: boolean;
  effects: AppliedEffect[];
  selectedEffectId: string | null;
  audioTracks: AudioTrack[];
  selectedAudioId: string | null;
  isAudioSelected: boolean;
  previewEffect: EffectDefinition | null;
  previewDraft: AppliedEffect | null;
  definitions: Map<string, EffectDefinition>;
  timelineTime: number;
  selectedEasing: EasingType;
  onChangeDefaultEasing: (easing: EasingType) => void;
  onSelectMediaLayer: () => void;
  onUpdateMediaTransform: (patch: Partial<MediaTransform>) => void;
  onToggleMediaKeyframe: (paramKey: TransformAnimatableKey, value: number) => void;
  onResetMediaTransform: () => void;
  onOpenExtractAudio: () => void;
  onSelectAudio: (id: string) => void;
  onUpdateAudio: (id: string, patch: Partial<AudioTrack>) => void;
  onToggleAudioMute: (id: string) => void;
  onSplitAudio: (id: string) => void;
  onDuplicateAudio: (id: string) => void;
  onDeleteAudio: (id: string) => void;
  onDownloadAudioWav: (id: string) => void;
  onSelectEffect: (instanceId: string) => void;
  onToggleEnabled: (instanceId: string) => void;
  onToggleSolo: (instanceId: string) => void;
  onToggleLocked: (instanceId: string) => void;
  onMoveEffect: (instanceId: string, dir: 'up' | 'down') => void;
  onDuplicateEffect: (instanceId: string) => void;
  onDeleteEffect: (instanceId: string) => void;
  onChangeBlendMode: (instanceId: string, mode: BlendMode) => void;
  onUpdateEffectPost: (instanceId: string, patch: { postBlur?: number; postGlow?: number }) => void;
  onUpdateParam: <K extends keyof EffectParams>(
    instanceId: string,
    key: K,
    value: EffectParams[K],
    isPreviewDraft?: boolean
  ) => void;
  onToggleKeyframe: (
    instanceId: string,
    paramKey: AnimatableParamKey,
    value: number
  ) => void;
  onResetEffect: (instanceId: string, isPreviewDraft?: boolean) => void;
  rippleTouchEnabled?: boolean;
  onChangeRippleTouchEnabled?: (enabled: boolean) => void;
  onClearTouchRipples?: (instanceId: string, isPreviewDraft?: boolean) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  mediaName,
  mediaType,
  mediaTransform,
  isMediaSelected,
  effects,
  selectedEffectId,
  audioTracks,
  selectedAudioId,
  isAudioSelected,
  previewEffect,
  previewDraft,
  definitions,
  timelineTime,
  selectedEasing,
  onChangeDefaultEasing,
  onSelectMediaLayer,
  onUpdateMediaTransform,
  onToggleMediaKeyframe,
  onResetMediaTransform,
  onOpenExtractAudio,
  onSelectAudio,
  onUpdateAudio,
  onToggleAudioMute,
  onSplitAudio,
  onDuplicateAudio,
  onDeleteAudio,
  onDownloadAudioWav,
  onSelectEffect,
  onToggleEnabled,
  onToggleSolo,
  onToggleLocked,
  onMoveEffect,
  onDuplicateEffect,
  onDeleteEffect,
  onChangeBlendMode,
  onUpdateEffectPost,
  onUpdateParam,
  onToggleKeyframe,
  onResetEffect,
  rippleTouchEnabled = true,
  onChangeRippleTouchEnabled,
  onClearTouchRipples,
}) => {
  const isEditingPreview = Boolean(previewEffect && previewDraft);
  const activeAudio =
    !isEditingPreview && isAudioSelected
      ? audioTracks.find((a) => a.id === selectedAudioId) ?? null
      : null;
  const activeEffect = isEditingPreview
    ? previewDraft
    : !isMediaSelected && !isAudioSelected
    ? effects.find((e) => e.instanceId === selectedEffectId) || null
    : null;
  const activeDef = activeEffect ? definitions.get(activeEffect.effectId) : null;

  const resolvedParams = activeEffect
    ? resolveEffectParamsAtTime(activeEffect, timelineTime).params
    : null;
  const resolvedMedia = resolveMediaTransformAtTime(mediaTransform, timelineTime);

  const setEffectNum = (
    key: AnimatableParamKey,
    value: number,
    isPreview: boolean
  ) => {
    if (!activeEffect) return;
    onUpdateParam(activeEffect.instanceId, key, value, isPreview);
  };

  const renderEffectSlider = (
    label: string,
    paramKey: AnimatableParamKey,
    min: number,
    max: number,
    step: number,
    displayValue: string,
    opts?: { numericValue?: number; onNumericChange?: (v: number) => void }
  ) => {
    if (!activeEffect || !resolvedParams) return null;
    const val = resolvedParams[paramKey] ?? 0;
    const kfList = activeEffect.keyframes[paramKey];
    const locked = Boolean(activeEffect.locked && !isEditingPreview);
    return (
      <SimpleSliderRow
        label={label}
        value={val}
        min={min}
        max={max}
        step={step}
        displayValue={displayValue}
        hasAnyKf={Boolean(kfList && kfList.length > 0)}
        exactKf={Boolean(findKeyframeAtTime(kfList, timelineTime))}
        disableKeyframe={isEditingPreview}
        disabled={locked}
        numericValue={opts?.numericValue}
        onNumericChange={opts?.onNumericChange}
        onChange={(v) => setEffectNum(paramKey, v, isEditingPreview)}
        onToggleKeyframe={() => onToggleKeyframe(activeEffect.instanceId, paramKey, val)}
      />
    );
  };

  const renderMediaSlider = (
    label: string,
    key: TransformAnimatableKey,
    value: number,
    min: number,
    max: number,
    step: number,
    displayValue: string,
    opts?: {
      numericValue?: number;
      onNumericChange?: (v: number) => void;
      onCustomChange?: (v: number) => void;
    }
  ) => {
    const kfList = mediaTransform.keyframes[key];
    return (
      <SimpleSliderRow
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        displayValue={displayValue}
        hasAnyKf={Boolean(kfList && kfList.length > 0)}
        exactKf={Boolean(findKeyframeAtTime(kfList, timelineTime))}
        disabled={mediaTransform.locked}
        numericValue={opts?.numericValue}
        onNumericChange={opts?.onNumericChange}
        onChange={(v) =>
          opts?.onCustomChange
            ? opts.onCustomChange(v)
            : onUpdateMediaTransform({ [key]: v })
        }
        onToggleKeyframe={() => onToggleMediaKeyframe(key, value)}
      />
    );
  };

  return (
    <aside className="w-full lg:w-[348px] xl:w-[392px] 2xl:w-[424px] h-full max-h-full min-h-0 flex-1 lg:flex-none lg:shrink-0 flex flex-col bg-[#0d0f14] lg:border-e border-[#232732] overflow-hidden">
      {/* Original Layers List (Media base layer + stacked effects) */}
      <div className="shrink-0 max-h-[126px] lg:max-h-[30%] flex flex-col border-b border-[#232732] bg-[#0b0d12]">
        <div className="px-3 py-1.5 border-b border-[#1c202b] flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#f2f4f8]">
            الطبقات ({effects.length + audioTracks.length + 1})
          </h3>
          <span className="text-[10px] text-[#7d869c]">من الأعلى للأسفل</span>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-y-contain touch-pan-y p-1.5 space-y-1">
          {/* Applied Effects Stack (top-to-bottom) */}
          {[...effects].reverse().map((ef, revIdx) => {
            const realIdx = effects.length - 1 - revIdx;
            const active =
              !isEditingPreview &&
              !isMediaSelected &&
              ef.instanceId === selectedEffectId;
            return (
              <div
                key={ef.instanceId}
                onClick={() => onSelectEffect(ef.instanceId)}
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
                      onToggleEnabled(ef.instanceId);
                    }}
                    title={ef.enabled ? 'إخفاء الطبقة' : 'إظهار الطبقة'}
                    className="p-0.5 text-[#9aa3b8] hover:text-white cursor-pointer shrink-0"
                  >
                    {ef.enabled ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 opacity-40" />
                    )}
                  </button>
                  <span className="text-[11px] font-medium truncate" dir="auto">
                    {ef.name}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLocked(ef.instanceId);
                    }}
                    title={ef.locked ? 'إلغاء القفل' : 'قفل الطبقة'}
                    className="p-0.5 text-[#6d768a] hover:text-white cursor-pointer"
                  >
                    {ef.locked ? (
                      <Lock className="w-3 h-3 text-[#f59e0b]" />
                    ) : (
                      <Unlock className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSolo(ef.instanceId);
                    }}
                    title="عرض التأثير منفرداً"
                    className={`px-1 py-0.5 text-[10px] font-mono-tabular font-semibold rounded cursor-pointer ${
                      ef.solo
                        ? 'bg-[#f59e0b]/25 text-[#fbbf24]'
                        : 'text-[#6d768a] hover:text-white'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    disabled={realIdx === effects.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveEffect(ef.instanceId, 'up');
                    }}
                    title="تحريك للأعلى"
                    className="p-0.5 text-[#6d768a] hover:text-white disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={realIdx === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveEffect(ef.instanceId, 'down');
                    }}
                    title="تحريك للأسفل"
                    className="p-0.5 text-[#6d768a] hover:text-white disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateEffect(ef.instanceId);
                    }}
                    title="تكرار"
                    className="p-0.5 text-[#6d768a] hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteEffect(ef.instanceId);
                    }}
                    title="حذف الطبقة"
                    className="p-0.5 text-[#6d768a] hover:text-[#ef4444] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Base Media Layer (Image or Video) */}
          <div
            onClick={onSelectMediaLayer}
            className={`flex items-center justify-between gap-1.5 px-2 py-2 rounded border text-xs cursor-pointer transition-colors ${
              !isEditingPreview && isMediaSelected
                ? 'bg-[#17243b] border-[#3b82f6] text-[#f2f4f8]'
                : 'bg-[#13161e] border-[#202532] text-[#b6bdce] hover:border-[#323a4f]'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateMediaTransform({ visible: !mediaTransform.visible });
                }}
                title={mediaTransform.visible ? 'إخفاء الطبقة' : 'إظهار الطبقة'}
                className="p-0.5 text-[#9aa3b8] hover:text-white cursor-pointer shrink-0"
              >
                {mediaTransform.visible ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 opacity-40" />
                )}
              </button>
              {mediaType === 'video' ? (
                <Film className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              )}
              <span className="text-[11px] font-medium truncate" dir="auto">
                {mediaName}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] text-[#7d869c]">
                {mediaType === 'video' ? 'فيديو' : 'صورة'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateMediaTransform({ locked: !mediaTransform.locked });
                }}
                title={mediaTransform.locked ? 'إلغاء القفل' : 'قفل الطبقة'}
                className="p-0.5 text-[#6d768a] hover:text-white cursor-pointer"
              >
                {mediaTransform.locked ? (
                  <Lock className="w-3 h-3 text-[#f59e0b]" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          {/* Extracted Audio Layers */}
          {audioTracks.map((aud) => {
            const active = !isEditingPreview && isAudioSelected && aud.id === selectedAudioId;
            return (
              <div
                key={aud.id}
                onClick={() => onSelectAudio(aud.id)}
                className={`flex items-center justify-between gap-1 px-2 py-2 rounded border text-xs cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0e2a25] border-[#10b981] text-[#ecfdf5]'
                    : 'bg-[#0d1817] border-[#1b3631] text-[#a7f3d0] hover:border-[#27524b]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleAudioMute(aud.id);
                    }}
                    title={aud.muted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                    className="p-0.5 text-[#6ee7b7] hover:text-white cursor-pointer shrink-0"
                  >
                    {aud.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#f87171]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <AudioWaveform className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
                  <span className="text-[11px] font-medium truncate" dir="auto">
                    {aud.name}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-[10px] font-mono-tabular text-[#6ee7b7]/80 me-1">
                    {Math.round(aud.volume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateAudio(aud.id);
                    }}
                    title="تكرار مسار الصوت"
                    className="p-0.5 text-[#6d768a] hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteAudio(aud.id);
                    }}
                    title="حذف مسار الصوت"
                    className="p-0.5 text-[#6d768a] hover:text-[#ef4444] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Layer Editing Controls */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch]">
        {activeAudio ? (
          <div className="p-4 pb-14 space-y-5">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#1d212c]">
              <div className="min-w-0">
                <div className="text-[11px] text-[#34d399] font-medium flex items-center gap-1">
                  <AudioWaveform className="w-3.5 h-3.5" />
                  <span>مسار صوتي مستخرج</span>
                </div>
                <h3 className="text-[15px] font-semibold text-[#f2f4f8] truncate mt-0.5">
                  {activeAudio.name}
                </h3>
                <p className="text-[11px] text-[#8b93a7] mt-0.5 font-mono-tabular">
                  {(activeAudio.endTime - activeAudio.startTime).toFixed(2)} ث ·{' '}
                  {Math.round(activeAudio.sampleRate / 1000)} kHz ·{' '}
                  {activeAudio.channels === 1 ? 'أحادي' : 'ستيريو'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleAudioMute(activeAudio.id)}
                title={activeAudio.muted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                className={`p-2.5 rounded-md border shrink-0 cursor-pointer transition-colors ${
                  activeAudio.muted
                    ? 'bg-[#2b1517] border-[#ef4444]/40 text-[#f87171]'
                    : 'bg-[#0e2a25] border-[#10b981]/40 text-[#6ee7b7]'
                }`}
              >
                {activeAudio.muted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Volume */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#cbd5e1]">مستوى الصوت</span>
                <span className="font-mono-tabular text-[#6ee7b7] font-semibold">
                  {activeAudio.muted ? 'مكتوم' : `${Math.round(activeAudio.volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={activeAudio.volume}
                onChange={(e) =>
                  onUpdateAudio(activeAudio.id, {
                    volume: Number(e.target.value),
                    muted: false,
                  })
                }
                className="w-full accent-[#10b981] cursor-pointer"
              />
              <div className="flex items-center gap-1.5">
                {[0.5, 1, 1.5, 2].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateAudio(activeAudio.id, { volume: preset, muted: false })}
                    className={`flex-1 py-1.5 text-[11px] font-mono-tabular rounded border cursor-pointer transition-colors ${
                      Math.abs(activeAudio.volume - preset) < 0.03 && !activeAudio.muted
                        ? 'bg-[#0e2a25] border-[#10b981] text-[#ecfdf5]'
                        : 'bg-[#141822] border-[#252c3d] text-[#9aa3b8] hover:text-white'
                    }`}
                  >
                    {Math.round(preset * 100)}%
                  </button>
                ))}
              </div>
            </div>

            {/* Fade In / Fade Out */}
            {(() => {
              const clipDur = Math.max(0.15, activeAudio.endTime - activeAudio.startTime);
              const maxFade = Number(Math.max(0.1, clipDur * 0.5).toFixed(2));
              return (
                <div className="pt-3 border-t border-[#1d212c] space-y-4">
                  <div className="text-[11px] font-semibold text-[#cbd5e1]">
                    التلاشي الصوتي (Fade In / Out)
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#a3adc2]">دخول تدريجي (Fade In)</span>
                      <span className="font-mono-tabular text-[#e2e8f0]">
                        {activeAudio.fadeIn.toFixed(2)} ث
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxFade}
                      step={0.05}
                      value={Math.min(maxFade, activeAudio.fadeIn)}
                      onChange={(e) =>
                        onUpdateAudio(activeAudio.id, { fadeIn: Number(e.target.value) })
                      }
                      className="w-full accent-[#10b981] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#a3adc2]">خروج تدريجي (Fade Out)</span>
                      <span className="font-mono-tabular text-[#e2e8f0]">
                        {activeAudio.fadeOut.toFixed(2)} ث
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxFade}
                      step={0.05}
                      value={Math.min(maxFade, activeAudio.fadeOut)}
                      onChange={(e) =>
                        onUpdateAudio(activeAudio.id, { fadeOut: Number(e.target.value) })
                      }
                      className="w-full accent-[#10b981] cursor-pointer"
                    />
                  </div>
                </div>
              );
            })()}

            {/* Timing Readout */}
            <div className="pt-3 border-t border-[#1d212c] grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded bg-[#12161f] border border-[#202635]">
                <div className="text-[10px] text-[#7d869c]">البداية</div>
                <div className="text-xs font-mono-tabular text-[#e2e8f0] mt-0.5">
                  {activeAudio.startTime.toFixed(2)}ث
                </div>
              </div>
              <div className="p-2 rounded bg-[#12161f] border border-[#202635]">
                <div className="text-[10px] text-[#7d869c]">النهاية</div>
                <div className="text-xs font-mono-tabular text-[#e2e8f0] mt-0.5">
                  {activeAudio.endTime.toFixed(2)}ث
                </div>
              </div>
              <div className="p-2 rounded bg-[#12161f] border border-[#202635]">
                <div className="text-[10px] text-[#7d869c]">القص</div>
                <div className="text-xs font-mono-tabular text-[#e2e8f0] mt-0.5">
                  {activeAudio.sourceOffset.toFixed(2)}ث
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="pt-3 border-t border-[#1d212c] grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={
                  !(
                    timelineTime > activeAudio.startTime + 0.15 &&
                    timelineTime < activeAudio.endTime - 0.15
                  )
                }
                onClick={() => onSplitAudio(activeAudio.id)}
                className="py-2.5 px-3 rounded-md border border-[#2d3548] bg-[#151a25] hover:bg-[#1f2636] text-xs font-medium text-[#e2e8f0] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>تقسيم عند المؤشر</span>
              </button>

              <button
                type="button"
                onClick={() => onDuplicateAudio(activeAudio.id)}
                className="py-2.5 px-3 rounded-md border border-[#2d3548] bg-[#151a25] hover:bg-[#1f2636] text-xs font-medium text-[#e2e8f0] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>تكرار المسار</span>
              </button>

              <button
                type="button"
                onClick={() => onDownloadAudioWav(activeAudio.id)}
                className="py-2.5 px-3 rounded-md border border-[#10b981]/40 bg-[#0c2420] hover:bg-[#11332d] text-xs font-medium text-[#6ee7b7] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تنزيل WAV</span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteAudio(activeAudio.id)}
                className="py-2.5 px-3 rounded-md border border-[#ef4444]/40 bg-[#2b1517] hover:bg-[#3b1c1f] text-xs font-medium text-[#fca5a5] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف المسار</span>
              </button>
            </div>
          </div>
        ) : !isEditingPreview && isMediaSelected ? (
          <div className="p-4 pb-14 space-y-6">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#1d212c]">
              <div className="min-w-0">
                <div className="text-[11px] text-[#60a5fa] font-medium">
                  {mediaType === 'video' ? 'تحويل الفيديو' : 'تحويل الصورة'}
                </div>
                <h3 className="text-[15px] font-semibold text-[#f2f4f8] truncate">
                  {mediaName}
                </h3>
                <p className="text-[11px] text-[#8b93a7] mt-0.5">
                  اسحب للتحريك · اقرص للتكبير · إصبعان للتدوير
                </p>
              </div>
              <button
                type="button"
                onClick={onResetMediaTransform}
                disabled={mediaTransform.locked}
                title="إعادة ضبط التحويل"
                className="p-2.5 rounded-md bg-[#151821] hover:bg-[#1f2432] text-[#9aa3b8] hover:text-[#f2f4f8] disabled:opacity-30 shrink-0 cursor-pointer touch-manipulation"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Original Video Audio Controls + Extract Audio Entry Point */}
            {mediaType === 'video' && (
              <div className="p-3 rounded-lg bg-[#0d1619] border border-[#1d3432] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#d1fae5]">
                    صوت الفيديو الأصلي
                  </span>
                  <span className="text-[10px] text-[#8b93a7]">
                    {mediaTransform.audioRemoved
                      ? 'تمت إزالة الصوت'
                      : mediaTransform.audioMuted
                      ? 'مكتوم'
                      : `${Math.round((mediaTransform.audioVolume ?? 1) * 100)}%`}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onOpenExtractAudio}
                  className="w-full py-2.5 px-3 rounded-md bg-[#0e2a25] hover:bg-[#133832] border border-[#10b981]/50 text-[#6ee7b7] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <AudioWaveform className="w-4 h-4" />
                  <span>استخراج الصوت من الفيديو</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(mediaTransform.audioRemoved)}
                    onClick={() =>
                      onUpdateMediaTransform({ audioMuted: !mediaTransform.audioMuted })
                    }
                    className={`py-2 px-2 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors ${
                      mediaTransform.audioMuted
                        ? 'bg-[#2b1517] border-[#ef4444]/40 text-[#fca5a5]'
                        : 'bg-[#141a24] border-[#293245] text-[#d8dee9] hover:bg-[#1c2433]'
                    }`}
                  >
                    {mediaTransform.audioMuted ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>{mediaTransform.audioMuted ? 'إلغاء الكتم' : 'كتم الصوت'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMediaTransform({
                        audioRemoved: !mediaTransform.audioRemoved,
                        audioMuted: !mediaTransform.audioRemoved ? true : false,
                      })
                    }
                    className={`py-2 px-2 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      mediaTransform.audioRemoved
                        ? 'bg-[#17243b] border-[#3b82f6] text-[#93c5fd]'
                        : 'bg-[#2b1517] border-[#ef4444]/40 text-[#fca5a5] hover:bg-[#3b1c1f]'
                    }`}
                  >
                    {mediaTransform.audioRemoved ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {mediaTransform.audioRemoved ? 'استعادة الصوت' : 'إزالة الصوت'}
                    </span>
                  </button>
                </div>

                {!mediaTransform.audioRemoved && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#9aa3b8]">
                      <span>مستوى صوت الفيديو</span>
                      <span className="font-mono-tabular">
                        {Math.round((mediaTransform.audioVolume ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={mediaTransform.audioVolume ?? 1}
                      onChange={(e) =>
                        onUpdateMediaTransform({
                          audioVolume: Number(e.target.value),
                          audioMuted: Number(e.target.value) === 0,
                        })
                      }
                      className="w-full accent-[#3b82f6] cursor-pointer"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Easing Selector */}
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-[#a3adc2]">
                منحنى الحركة
              </label>
              <select
                value={selectedEasing}
                onChange={(e) => onChangeDefaultEasing(e.target.value as EasingType)}
                className="h-10 px-3 text-xs bg-[#151821] border border-[#2b3242] rounded-md text-[#e5e9f0] focus:outline-none focus:border-[#3b82f6] cursor-pointer"
              >
                {EASING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Position X & Y */}
            <div className="pt-2 border-t border-[#1d212c] space-y-2.5">
              <div className="text-[11px] font-semibold text-[#cbd5e1]">
                الموضع (X / Y)
              </div>
              {renderMediaSlider(
                'الموضع X',
                'x',
                resolvedMedia.x,
                -1.5,
                1.5,
                0.01,
                `${Math.round(resolvedMedia.x * 100)}%`,
                {
                  numericValue: Math.round(resolvedMedia.x * 100),
                  onNumericChange: (v) =>
                    onUpdateMediaTransform({ x: Math.max(-1.5, Math.min(1.5, v / 100)) }),
                }
              )}
              {renderMediaSlider(
                'الموضع Y',
                'y',
                resolvedMedia.y,
                -1.5,
                1.5,
                0.01,
                `${Math.round(resolvedMedia.y * 100)}%`,
                {
                  numericValue: Math.round(resolvedMedia.y * 100),
                  onNumericChange: (v) =>
                    onUpdateMediaTransform({ y: Math.max(-1.5, Math.min(1.5, v / 100)) }),
                }
              )}
            </div>

            {/* Independent Width & Height Scale */}
            <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#cbd5e1]">
                  الحجم (العرض والارتفاع)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMediaTransform({ lockAspect: !mediaTransform.lockAspect })
                  }
                  disabled={mediaTransform.locked}
                  className={`flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] text-[11px] font-medium rounded-md border cursor-pointer ${
                    mediaTransform.lockAspect
                      ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                      : 'bg-[#141720] border-[#232732] text-[#8b93a7]'
                  }`}
                >
                  {mediaTransform.lockAspect ? (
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
              {renderMediaSlider(
                'العرض',
                'scaleX',
                resolvedMedia.scaleX,
                0.1,
                4,
                0.01,
                `${Math.round(resolvedMedia.scaleX * 100)}%`,
                {
                  numericValue: Math.round(resolvedMedia.scaleX * 100),
                  onNumericChange: (v) => {
                    const next = Math.max(0.1, Math.min(4, v / 100));
                    onUpdateMediaTransform(
                      mediaTransform.lockAspect
                        ? { scaleX: next, scaleY: next }
                        : { scaleX: next }
                    );
                  },
                  onCustomChange: (next) => {
                    onUpdateMediaTransform(
                      mediaTransform.lockAspect
                        ? { scaleX: next, scaleY: next }
                        : { scaleX: next }
                    );
                  },
                }
              )}
              {renderMediaSlider(
                'الارتفاع',
                'scaleY',
                resolvedMedia.scaleY,
                0.1,
                4,
                0.01,
                `${Math.round(resolvedMedia.scaleY * 100)}%`,
                {
                  numericValue: Math.round(resolvedMedia.scaleY * 100),
                  onNumericChange: (v) => {
                    const next = Math.max(0.1, Math.min(4, v / 100));
                    onUpdateMediaTransform(
                      mediaTransform.lockAspect
                        ? { scaleX: next, scaleY: next }
                        : { scaleY: next }
                    );
                  },
                  onCustomChange: (next) => {
                    onUpdateMediaTransform(
                      mediaTransform.lockAspect
                        ? { scaleX: next, scaleY: next }
                        : { scaleY: next }
                    );
                  },
                }
              )}
            </div>

            {/* Rotation 0°–360° & Flip */}
            <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
              <div className="text-[11px] font-semibold text-[#cbd5e1]">
                الدوران والعكس
              </div>
              {renderMediaSlider(
                'الدوران',
                'rotation',
                resolvedMedia.rotation,
                0,
                360,
                1,
                `${Math.round(resolvedMedia.rotation)}°`,
                {
                  numericValue: Math.round(resolvedMedia.rotation),
                  onNumericChange: (v) =>
                    onUpdateMediaTransform({ rotation: Math.round(normalizeAngle360(v)) }),
                }
              )}
              <div className="grid grid-cols-4 gap-2" dir="ltr">
                {[0, 90, 180, 270].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    disabled={mediaTransform.locked}
                    onClick={() => onUpdateMediaTransform({ rotation: deg })}
                    className={`min-h-[40px] py-2 text-xs font-mono-tabular rounded-md border cursor-pointer disabled:opacity-35 touch-manipulation ${
                      Math.round(resolvedMedia.rotation) === deg
                        ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                        : 'bg-[#141720] border-[#272d3b] text-[#a3adc2] hover:text-white'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={mediaTransform.locked}
                  onClick={() =>
                    onUpdateMediaTransform({ flipX: !mediaTransform.flipX })
                  }
                  className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-35 touch-manipulation ${
                    mediaTransform.flipX
                      ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                      : 'bg-[#141720] border-[#272d3b] text-[#cbd5e1]'
                  }`}
                >
                  <FlipHorizontal2 className="w-4 h-4" />
                  <span>عكس أفقي</span>
                </button>
                <button
                  type="button"
                  disabled={mediaTransform.locked}
                  onClick={() =>
                    onUpdateMediaTransform({ flipY: !mediaTransform.flipY })
                  }
                  className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-35 touch-manipulation ${
                    mediaTransform.flipY
                      ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                      : 'bg-[#141720] border-[#272d3b] text-[#cbd5e1]'
                  }`}
                >
                  <FlipVertical2 className="w-4 h-4" />
                  <span>عكس عمودي</span>
                </button>
              </div>
            </div>

            {/* Opacity, Blur & Glow */}
            <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
              <div className="text-[11px] font-semibold text-[#cbd5e1]">
                الشفافية والتمويه والتوهج
              </div>
              {renderMediaSlider(
                'الشفافية',
                'opacity',
                resolvedMedia.opacity,
                0,
                1,
                0.01,
                `${Math.round(resolvedMedia.opacity * 100)}%`
              )}
              {renderMediaSlider(
                'التمويه',
                'blur',
                resolvedMedia.blur,
                0,
                1,
                0.01,
                `${Math.round(resolvedMedia.blur * 100)}%`
              )}
              {renderMediaSlider(
                'التوهج',
                'glow',
                resolvedMedia.glow,
                0,
                1,
                0.01,
                `${Math.round(resolvedMedia.glow * 100)}%`
              )}
              <label className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[48px] bg-[#151821] border border-[#2b3242] rounded-md cursor-pointer">
                <span className="text-xs font-medium text-[#d2d8e6]">لون التوهج</span>
                <input
                  type="color"
                  value={mediaTransform.glowColor}
                  disabled={mediaTransform.locked}
                  onChange={(e) =>
                    onUpdateMediaTransform({ glowColor: e.target.value })
                  }
                  className="w-8 h-8 rounded border-0 bg-transparent p-0 cursor-pointer"
                />
              </label>
            </div>
          </div>
        ) : !activeEffect || !activeDef || !resolvedParams ? (
          <div className="h-44 flex flex-col items-center justify-center text-center px-5">
            <p className="text-xs font-medium text-[#b6bdce]">
              لا توجد طبقة محددة
            </p>
            <p className="text-[11px] text-[#7d869c] mt-1">
              اختر طبقة الصورة أو الفيديو أو أي تأثير لتعديل التحويلات والألوان والإطارات المفتاحية.
            </p>
          </div>
        ) : (
          <div className="p-4 pb-14 space-y-6">
            {/* Active effect header */}
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#1d212c]">
              <div className="min-w-0">
                <div className="text-[11px] text-[#60a5fa] font-medium">
                  {isEditingPreview ? 'معاينة مباشرة' : activeEffect.locked ? 'تأثير مقفل' : 'إعدادات التأثير'}
                </div>
                <h3 className="text-[15px] font-semibold text-[#f2f4f8] truncate">
                  {activeEffect.name}
                </h3>
                <p className="text-[11px] text-[#8b93a7] mt-0.5 leading-snug">
                  {activeDef.description}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                onClick={() => onResetEffect(activeEffect.instanceId, isEditingPreview)}
                title="إعادة ضبط الإعدادات"
                className="p-2.5 rounded-md bg-[#151821] hover:bg-[#1f2432] text-[#9aa3b8] hover:text-[#f2f4f8] disabled:opacity-30 shrink-0 cursor-pointer touch-manipulation"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Blend mode & keyframe easing */}
            {!isEditingPreview && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#a3adc2] mb-1.5">
                    وضع المزج
                  </label>
                  <select
                    value={activeEffect.blendMode}
                    disabled={Boolean(activeEffect.locked)}
                    onChange={(e) =>
                      onChangeBlendMode(
                        activeEffect.instanceId,
                        e.target.value as BlendMode
                      )
                    }
                    className="w-full h-10 px-3 text-xs bg-[#151821] border border-[#2b3242] rounded-md text-[#e5e9f0] focus:outline-none focus:border-[#3b82f6] cursor-pointer disabled:opacity-40"
                  >
                    {BLEND_MODES.map((bm) => (
                      <option key={bm.value} value={bm.value}>
                        {bm.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#a3adc2] mb-1.5">
                    منحنى الحركة
                  </label>
                  <select
                    value={selectedEasing}
                    onChange={(e) =>
                      onChangeDefaultEasing(e.target.value as EasingType)
                    }
                    className="w-full h-10 px-3 text-xs bg-[#151821] border border-[#2b3242] rounded-md text-[#e5e9f0] focus:outline-none focus:border-[#3b82f6] cursor-pointer"
                  >
                    {EASING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Interactive Touch Control for Water Ripple Effects */}
            {activeDef.shader === 'wave_warp' && (
              <div className="p-3 rounded-lg bg-[#0d1829] border border-[#24436b] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Waves className="w-4 h-4 text-[#38bdf8] shrink-0" />
                    <span className="text-xs font-semibold text-[#e2e8f0] truncate">
                      التحكم باللمس على الصورة
                    </span>
                  </div>
                  {(activeEffect.params.touchRipples?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                      onClick={() =>
                        onClearTouchRipples?.(activeEffect.instanceId, isEditingPreview)
                      }
                      className="px-2 py-1 text-[10px] font-medium rounded bg-[#182235] hover:bg-[#23324d] text-[#93c5fd] border border-[#2d456b] transition-colors cursor-pointer disabled:opacity-40"
                    >
                      مسح التموجات
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#94a3b8] leading-snug">
                  المس الصورة بإصبعك واسحبه لإنشاء وتحريك التموجات بحرية في أي مكان.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                    onClick={() => onChangeRippleTouchEnabled?.(true)}
                    className={`min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-40 ${
                      rippleTouchEnabled
                        ? 'bg-[#0e3259] border-[#38bdf8] text-[#e0f2fe]'
                        : 'bg-[#131926] border-[#253147] text-[#9aa8bf] hover:text-white'
                    }`}
                  >
                    لمس التموج
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeRippleTouchEnabled?.(false)}
                    className={`min-h-[34px] px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                      !rippleTouchEnabled
                        ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                        : 'bg-[#131926] border-[#253147] text-[#9aa8bf] hover:text-white'
                    }`}
                  >
                    تحريك الصورة
                  </button>
                </div>
              </div>
            )}

            {/* Core Parameters */}
            <div className="space-y-2.5">
              {renderEffectSlider(
                activeDef.shader === 'rainfall' ? 'قوة المطر' : 'القوة',
                'intensity',
                0,
                1.5,
                0.01,
                `${Math.round(resolvedParams.intensity * 100)}%`
              )}
              {renderEffectSlider(
                'الشفافية',
                'opacity',
                0,
                1,
                0.01,
                `${Math.round(resolvedParams.opacity * 100)}%`
              )}
              {renderEffectSlider(
                activeDef.shader === 'rainfall' ? 'حجم القطرات' : 'الحجم / المقياس',
                'size',
                0.05,
                2,
                0.01,
                `${Math.round(resolvedParams.size * 100)}%`
              )}
              {renderEffectSlider(
                activeDef.shader === 'rainfall' ? 'سرعة المطر' : 'السرعة',
                'speed',
                0,
                3,
                0.02,
                `${resolvedParams.speed.toFixed(1)}x`
              )}
            </div>

            {/* Position & Rotation */}
            {activeDef.shader !== 'rainfall' && (
              <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#cbd5e1]">
                  الموضع والاتجاه
                </div>
                {renderEffectSlider(
                  'الموضع X',
                  'posX',
                  -1,
                  1,
                  0.01,
                  `${Math.round(resolvedParams.posX * 100)}%`,
                  {
                    numericValue: Math.round(resolvedParams.posX * 100),
                    onNumericChange: (v) =>
                      setEffectNum('posX', Math.max(-1, Math.min(1, v / 100)), isEditingPreview),
                  }
                )}
                {renderEffectSlider(
                  'الموضع Y',
                  'posY',
                  -1,
                  1,
                  0.01,
                  `${Math.round(resolvedParams.posY * 100)}%`,
                  {
                    numericValue: Math.round(resolvedParams.posY * 100),
                    onNumericChange: (v) =>
                      setEffectNum('posY', Math.max(-1, Math.min(1, v / 100)), isEditingPreview),
                  }
                )}
                {renderEffectSlider(
                  'الدوران',
                  'rotation',
                  0,
                  360,
                  1,
                  `${Math.round(normalizeAngle360(resolvedParams.rotation))}°`,
                  {
                    numericValue: Math.round(normalizeAngle360(resolvedParams.rotation)),
                    onNumericChange: (v) =>
                      setEffectNum('rotation', Math.round(normalizeAngle360(v)), isEditingPreview),
                  }
                )}
                <div className="grid grid-cols-4 gap-2" dir="ltr">
                  {[0, 90, 180, 270].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                      onClick={() => setEffectNum('rotation', deg, isEditingPreview)}
                      className={`min-h-[40px] py-2 text-xs font-mono-tabular rounded-md border cursor-pointer disabled:opacity-35 touch-manipulation ${
                        Math.round(normalizeAngle360(resolvedParams.rotation)) === deg
                          ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                          : 'bg-[#141720] border-[#272d3b] text-[#a3adc2] hover:text-white'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Blur & Glow */}
            {!isEditingPreview && activeDef.shader !== 'rainfall' && (
              <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#cbd5e1]">
                  التمويه والتوهج
                </div>
                <SimpleSliderRow
                  label="التمويه"
                  value={activeEffect.postBlur ?? 0}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round((activeEffect.postBlur ?? 0) * 100)}%`}
                  disableKeyframe
                  disabled={Boolean(activeEffect.locked)}
                  onChange={(v) =>
                    onUpdateEffectPost(activeEffect.instanceId, { postBlur: v })
                  }
                />
                <SimpleSliderRow
                  label="التوهج"
                  value={activeEffect.postGlow ?? 0}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round((activeEffect.postGlow ?? 0) * 100)}%`}
                  disableKeyframe
                  disabled={Boolean(activeEffect.locked)}
                  onChange={(v) =>
                    onUpdateEffectPost(activeEffect.instanceId, { postGlow: v })
                  }
                />
              </div>
            )}

            {/* Effect-specific fine controls */}
            {activeDef.extraParams.length > 0 && (
              <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
                <div className="text-[11px] font-semibold text-[#cbd5e1]">
                  {activeDef.shader === 'rainfall' ? 'إعدادات هطول الأمطار' : 'إعدادات مخصصة'}
                </div>
                {activeDef.extraParams.map((ep) => (
                  <React.Fragment key={ep.key}>
                    {renderEffectSlider(
                      ep.label,
                      ep.key,
                      ep.min,
                      ep.max,
                      ep.step,
                      `${Math.round((resolvedParams[ep.key] ?? 0) * 100)}%`
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Colors & Combinations */}
            {activeDef.shader !== 'rainfall' && (
              <div className="pt-3 border-t border-[#1d212c] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#d2d8e6]">
                    الألوان والتركيبات
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                    onClick={() => {
                      const a = activeEffect.params.colorA;
                      const b = activeEffect.params.colorB;
                      onUpdateParam(activeEffect.instanceId, 'colorA', b, isEditingPreview);
                      onUpdateParam(activeEffect.instanceId, 'colorB', a, isEditingPreview);
                    }}
                    title="تبديل الألوان"
                    className="flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] text-[11px] text-[#b6bdce] hover:text-white bg-[#151821] border border-[#272d3b] rounded-md cursor-pointer disabled:opacity-35"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>تبديل</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[48px] bg-[#151821] border border-[#2b3242] rounded-md cursor-pointer">
                    <span className="text-xs font-medium text-[#d2d8e6]">الأساسي</span>
                    <div className="flex items-center gap-2">
                      <span dir="ltr" className="text-[11px] font-mono-tabular text-[#8b93a7] uppercase">
                        {activeEffect.params.colorA.slice(1, 5)}
                      </span>
                      <input
                        type="color"
                        disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                        value={activeEffect.params.colorA}
                        onChange={(e) =>
                          onUpdateParam(
                            activeEffect.instanceId,
                            'colorA',
                            e.target.value,
                            isEditingPreview
                          )
                        }
                        className="w-8 h-8 rounded border-0 bg-transparent p-0 cursor-pointer"
                      />
                    </div>
                  </label>

                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[48px] bg-[#151821] border border-[#2b3242] rounded-md cursor-pointer">
                    <span className="text-xs font-medium text-[#d2d8e6]">الثانوي</span>
                    <div className="flex items-center gap-2">
                      <span dir="ltr" className="text-[11px] font-mono-tabular text-[#8b93a7] uppercase">
                        {activeEffect.params.colorB.slice(1, 5)}
                      </span>
                      <input
                        type="color"
                        disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                        value={activeEffect.params.colorB}
                        onChange={(e) =>
                          onUpdateParam(
                            activeEffect.instanceId,
                            'colorB',
                            e.target.value,
                            isEditingPreview
                          )
                        }
                        className="w-8 h-8 rounded border-0 bg-transparent p-0 cursor-pointer"
                      />
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {COLOR_COMBOS.map((combo) => (
                    <button
                      key={combo.label}
                      type="button"
                      disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                      onClick={() => {
                        onUpdateParam(activeEffect.instanceId, 'colorA', combo.a, isEditingPreview);
                        onUpdateParam(activeEffect.instanceId, 'colorB', combo.b, isEditingPreview);
                      }}
                      className="min-h-[40px] flex items-center justify-center gap-2 py-2 px-2 text-xs font-medium text-[#d8dee9] bg-[#141720] hover:bg-[#1c2130] border border-[#2b3242] rounded-md cursor-pointer disabled:opacity-35 touch-manipulation"
                    >
                      <span
                        style={{
                          background: `linear-gradient(135deg, ${combo.a}, ${combo.b})`,
                        }}
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                      />
                      <span>{combo.label}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-0.5">
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                      onClick={() =>
                        onUpdateParam(
                          activeEffect.instanceId,
                          'colorA',
                          swatch,
                          isEditingPreview
                        )
                      }
                      title={`تعيين اللون الأساسي إلى ${swatch}`}
                      style={{ backgroundColor: swatch }}
                      className="h-8 w-full rounded-md border border-white/15 hover:scale-105 transition-transform cursor-pointer disabled:opacity-35 touch-manipulation"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Animation curve selector */}
            {activeDef.shader !== 'rainfall' && (
              <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
                <div className="text-xs font-semibold text-[#d2d8e6]">
                  الحركة
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ANIMATION_MODES.map((mode) => {
                    const active = activeEffect.params.animation === mode.value;
                    return (
                      <button
                        key={mode.value}
                        type="button"
                        disabled={Boolean(activeEffect.locked && !isEditingPreview)}
                        onClick={() =>
                          onUpdateParam(
                            activeEffect.instanceId,
                            'animation',
                            mode.value,
                            isEditingPreview
                          )
                        }
                        className={`min-h-[42px] px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap truncate cursor-pointer disabled:opacity-35 touch-manipulation ${
                          active
                            ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
                            : 'bg-[#141720] border-[#2b3242] text-[#a3adc2] hover:text-[#e5e9f0]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
