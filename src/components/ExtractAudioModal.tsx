import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AudioWaveform, Film, Upload, X } from 'lucide-react';
import { resumeSharedAudioContext } from '../engine/audioEngine';
import { MediaAsset } from '../types/editor';

export interface StartExtractRequest {
  source: File | string;
  labelName: string;
  sourceMediaId?: string;
  muteOriginalVideo: boolean;
  matchedCurrentVideo: boolean;
}

interface ExtractAudioModalProps {
  open: boolean;
  currentMedia: MediaAsset;
  mediaLibrary: MediaAsset[];
  initialVideo?: MediaAsset | null;
  onClose: () => void;
  onStartExtract: (req: StartExtractRequest) => void;
}

export const ExtractAudioModal: React.FC<ExtractAudioModalProps> = ({
  open,
  currentMedia,
  mediaLibrary,
  initialVideo,
  onClose,
  onStartExtract,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [muteOriginal, setMuteOriginal] = useState(false);

  const videoList = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    if (currentMedia.type === 'video') map.set(currentMedia.id, currentMedia);
    mediaLibrary.forEach((m) => {
      if (m.type === 'video') map.set(m.id, m);
    });
    return Array.from(map.values());
  }, [currentMedia, mediaLibrary]);

  useEffect(() => {
    if (!open) return;
    setMuteOriginal(false);
    if (initialVideo && initialVideo.type === 'video') {
      setSelectedVideoId(initialVideo.id);
    } else if (currentMedia.type === 'video') {
      setSelectedVideoId(currentMedia.id);
    } else if (videoList.length > 0) {
      setSelectedVideoId(videoList[0].id);
    } else {
      setSelectedVideoId('');
    }
  }, [currentMedia, initialVideo, open, videoList]);

  if (!open) return null;

  const launchExtraction = (
    source: File | string,
    labelName: string,
    sourceMediaId?: string
  ) => {
    void resumeSharedAudioContext();
    const matchedCurrentVideo =
      currentMedia.type === 'video' &&
      Boolean(sourceMediaId && sourceMediaId === currentMedia.id);
    // Close modal immediately — extraction runs non-blocking in the background with a compact % badge
    onClose();
    onStartExtract({
      source,
      labelName,
      sourceMediaId,
      muteOriginalVideo: muteOriginal,
      matchedCurrentVideo,
    });
  };

  const handleExtractSelected = () => {
    const target = videoList.find((v) => v.id === selectedVideoId);
    if (!target) return;
    launchExtraction(target.src, target.name, target.id);
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const cleanName = file.name.replace(/\.[^/.]+$/, '') || 'فيديو';
    launchExtraction(file, cleanName);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col bg-[#0d0f14] border border-[#232732] rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3.5 border-b border-[#1c202b] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0d2a26] border border-[#10b981]/40 flex items-center justify-center shrink-0">
              <AudioWaveform className="w-4 h-4 text-[#34d399]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#f2f4f8] truncate">
                استخراج الصوت من الفيديو
              </h2>
              <p className="text-[11px] text-[#8b93a7] truncate">
                يبدأ الاستخراج فوراً دون انتظار ودون المساس بالفيديو الأصلي
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded text-[#8b93a7] hover:text-white hover:bg-[#191d26] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain p-4 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp,.avi,audio/*"
            className="hidden"
            onChange={handlePickFile}
          />

          {/* Quick instant extract from phone gallery */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-3.5 px-4 rounded-lg border border-dashed border-[#10b981]/45 hover:border-[#34d399] bg-[#0a1d1b] hover:bg-[#0e2724] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#34d399] shrink-0" />
            <div className="text-right">
              <div className="text-xs font-semibold text-[#ecfdf5]">
                استيراد فيديو من معرض الهاتف
              </div>
              <div className="text-[10px] text-[#6ee7b7]/80">
                يبدأ الاستخراج تلقائياً فور الاختيار · MP4, MOV, M4V, WebM
              </div>
            </div>
          </button>

          {/* Pick a project video */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#d8dee9]">
                فيديوهات المشروع ({videoList.length})
              </span>
              {currentMedia.type === 'video' && (
                <span className="text-[10px] text-[#60a5fa]">
                  الفيديو الحالي محدد افتراضياً
                </span>
              )}
            </div>

            {videoList.length === 0 ? (
              <div className="py-5 px-3 rounded-lg bg-[#12151e] border border-[#1f2432] text-center text-xs text-[#7d869c]">
                لا يوجد فيديو في الخط الزمني حالياً. اضغط على «استيراد فيديو من معرض الهاتف» أعلاه لاستخراج الصوت فوراً.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto overscroll-y-contain pe-0.5">
                {videoList.map((vid) => {
                  const active = vid.id === selectedVideoId;
                  const isCurrent = vid.id === currentMedia.id;
                  return (
                    <button
                      key={vid.id}
                      type="button"
                      onClick={() => setSelectedVideoId(vid.id)}
                      className={`w-full p-2 rounded-lg border flex items-center gap-2.5 text-right transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0e2421] border-[#10b981] text-[#f2f4f8]'
                          : 'bg-[#12161f] border-[#202635] text-[#b6bdce] hover:border-[#323b50]'
                      }`}
                    >
                      <div className="w-16 h-10 rounded overflow-hidden bg-[#090a0d] shrink-0 border border-[#232938]">
                        <video
                          src={vid.src}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Film className="w-3 h-3 text-[#38bdf8] shrink-0" />
                          <span className="text-xs font-medium truncate" dir="auto">
                            {vid.name}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#7d869c] font-mono-tabular mt-0.5">
                          {vid.duration}s{isCurrent ? ' · الخط الزمني الحالي' : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#12161f] border border-[#202635] cursor-pointer">
            <input
              type="checkbox"
              checked={muteOriginal}
              onChange={(e) => setMuteOriginal(e.target.checked)}
              className="w-4 h-4 accent-[#10b981] rounded cursor-pointer"
            />
            <div className="text-[11px] text-[#cbd5e1] leading-snug">
              كتم صوت الفيديو الأصلي بعد الاستخراج
              <span className="block text-[10px] text-[#7d869c]">
                يمكنك كتمه أو إزالته أو استعادته لاحقاً دون تغيير الفيديو.
              </span>
            </div>
          </label>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 py-3 border-t border-[#1c202b] bg-[#0b0d12] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-[#cbd5e1] bg-[#171b24] hover:bg-[#222836] rounded-md cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={videoList.length === 0 || !selectedVideoId}
            onClick={handleExtractSelected}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#052e23] bg-[#34d399] hover:bg-[#10b981] disabled:opacity-40 disabled:pointer-events-none rounded-md cursor-pointer"
          >
            <AudioWaveform className="w-3.5 h-3.5" />
            <span>استخراج الصوت</span>
          </button>
        </div>
      </div>
    </div>
  );
};
