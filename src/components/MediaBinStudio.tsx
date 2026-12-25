import React, { useRef } from 'react';
import {
  AudioWaveform,
  Film,
  Image as ImageIcon,
  Layers,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { MediaAsset } from '../types/editor';

interface MediaBinStudioProps {
  mediaList: MediaAsset[];
  activeMediaId: string;
  onImportFiles: (files: FileList | File[]) => void;
  onEditInEffects: (asset: MediaAsset) => void;
  onOpenInCutout: (asset: MediaAsset) => void;
  onAddToDesign: (asset: MediaAsset) => void;
  onExtractAudio?: (asset: MediaAsset) => void;
  onDeleteMedia: (id: string) => void;
}

export const MediaBinStudio: React.FC<MediaBinStudioProps> = ({
  mediaList,
  activeMediaId,
  onImportFiles,
  onEditInEffects,
  onOpenInCutout,
  onAddToDesign,
  onExtractAudio,
  onDeleteMedia,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#090a0d] overflow-hidden" dir="rtl">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Header bar */}
      <div className="shrink-0 px-4 sm:px-6 py-4 border-b border-[#232732] bg-[#0d0f14] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#f2f4f8]">
            مكتبة الوسائط ({mediaList.length})
          </h2>
          <p className="text-xs text-[#8b93a7] mt-0.5">
            أضف عدة صور وفيديوهات من معرض الهاتف أو الجهاز واستخدمها مباشرة داخل التأثيرات والتصميم.
          </p>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] rounded-md transition-colors cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>إضافة صور أو فيديوهات</span>
        </button>
      </div>

      {/* Media Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-7xl mx-auto">
          {/* Quick Upload Card */}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="aspect-[16/11] flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[#343c50] hover:border-[#3b82f6] bg-[#10131a] hover:bg-[#141b2b] transition-colors cursor-pointer"
          >
            <Upload className="w-6 h-6 text-[#60a5fa]" />
            <span className="text-xs font-semibold text-[#f2f4f8]">
              اختيار من المعرض
            </span>
            <span className="text-[11px] text-[#7d869c]">
              JPG, PNG, WebP, MP4, MOV, WebM
            </span>
          </button>

          {mediaList.map((item) => {
            const isActive = item.id === activeMediaId;
            return (
              <div
                key={item.id}
                className={`flex flex-col rounded-lg overflow-hidden border transition-colors ${
                  isActive
                    ? 'border-[#3b82f6] bg-[#141c2c]'
                    : 'border-[#232732] bg-[#11141c] hover:border-[#374056]'
                }`}
              >
                <div className="relative aspect-video bg-[#090a0d] checkerboard-bg overflow-hidden">
                  {item.type === 'video' ? (
                    <video
                      src={item.src}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={item.src}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#090a0d]/80 text-[10px] font-medium text-[#e2e8f0] flex items-center gap-1">
                    {item.type === 'video' ? (
                      <Film className="w-3 h-3 text-[#38bdf8]" />
                    ) : (
                      <ImageIcon className="w-3 h-3 text-[#a78bfa]" />
                    )}
                    <span>{item.type === 'video' ? 'فيديو' : 'صورة'}</span>
                  </div>
                </div>

                <div className="p-3 flex flex-col gap-2.5 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f2f4f8] truncate" dir="auto">
                      {item.name}
                    </span>
                    <span className="text-[10px] font-mono-tabular text-[#7d869c] shrink-0">
                      {item.width}×{item.height}
                    </span>
                  </div>

                  <div className="mt-auto flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onEditInEffects(item)}
                      className="flex-1 min-w-[78px] py-1.5 px-2 flex items-center justify-center gap-1 text-[11px] font-medium text-white bg-[#2563eb] hover:bg-[#1d4ed8] rounded cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>التأثيرات</span>
                    </button>

                    {item.type === 'image' && (
                      <button
                        type="button"
                        onClick={() => onOpenInCutout(item)}
                        className="py-1.5 px-2 flex items-center justify-center gap-1 text-[11px] font-medium text-[#cbd5e1] bg-[#1a1f2b] hover:bg-[#242b3c] rounded cursor-pointer"
                      >
                        <Scissors className="w-3 h-3 text-[#38bdf8]" />
                        <span>قص</span>
                      </button>
                    )}

                    {item.type === 'video' && onExtractAudio && (
                      <button
                        type="button"
                        onClick={() => onExtractAudio(item)}
                        title="استخراج الصوت من الفيديو"
                        className="py-1.5 px-2 flex items-center justify-center gap-1 text-[11px] font-medium text-[#6ee7b7] bg-[#0c2420] hover:bg-[#11332d] border border-[#10b981]/35 rounded cursor-pointer"
                      >
                        <AudioWaveform className="w-3 h-3" />
                        <span>الصوت</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddToDesign(item)}
                      className="py-1.5 px-2 flex items-center justify-center gap-1 text-[11px] font-medium text-[#cbd5e1] bg-[#1a1f2b] hover:bg-[#242b3c] rounded cursor-pointer"
                    >
                      <Layers className="w-3 h-3 text-[#f59e0b]" />
                      <span>للتصميم</span>
                    </button>

                    {!item.isSample && (
                      <button
                        type="button"
                        onClick={() => onDeleteMedia(item.id)}
                        title="حذف"
                        className="p-1.5 text-[#7d869c] hover:text-[#ef4444] rounded hover:bg-[#2a1517] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
