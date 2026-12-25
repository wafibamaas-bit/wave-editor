import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { BackVideoExportResult } from '../engine/backVideoExporter';
import { WaveWebGLEngine } from '../engine/webglEngine';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  exportMode: 'effects' | 'back';
  engine: WaveWebGLEngine | null;
  projectName: string;
  duration: number;
  backDimensions?: { width: number; height: number };
  recordedRippleCount?: number;
  onExportVideoFrames: (
    onProgress: (pct: number) => void,
    fps: number
  ) => Promise<Blob>;
  onExportBackVideo?: (params: {
    onProgress: (pct: number) => void;
    fps: number;
    bitrateMbps: number;
    signal: AbortSignal;
  }) => Promise<BackVideoExportResult>;
}

interface PreviewVideoState {
  url: string;
  filename: string;
  result: BackVideoExportResult;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  exportMode,
  engine,
  projectName,
  duration,
  backDimensions,
  recordedRippleCount = 0,
  onExportVideoFrames,
  onExportBackVideo,
}) => {
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp' | 'webm'>('png');
  const [quality, setQuality] = useState(0.92);
  const [fps, setFps] = useState(30);
  const [bitrateMbps, setBitrateMbps] = useState(12);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewVideo, setPreviewVideo] = useState<PreviewVideoState | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const clearPreviewVideo = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewVideo(null);
  };

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsExporting(false);
      setProgress(0);
      setError(null);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      setPreviewVideo(null);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

  const safeName =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'wave-export';

  const handleDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCancelOrClose = () => {
    if (isExporting) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsExporting(false);
      setProgress(0);
      return;
    }
    clearPreviewVideo();
    onClose();
  };

  const handleBackVideoExport = async () => {
    if (!onExportBackVideo) {
      setError('محرك تصدير التأرجح غير جاهز.');
      return;
    }
    setError(null);
    clearPreviewVideo();
    setIsExporting(true);
    setProgress(0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await onExportBackVideo({
        onProgress: (pct) => setProgress(pct),
        fps,
        bitrateMbps,
        signal: controller.signal,
      });
      const url = URL.createObjectURL(res.blob);
      previewUrlRef.current = url;
      setPreviewVideo({
        url,
        filename: `${safeName}-swing.${res.extension}`,
        result: res,
      });
      setProgress(100);
      setIsExporting(false);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setIsExporting(false);
        setProgress(0);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'تعذّر تصدير الفيديو في هذا المتصفح.'
      );
      setIsExporting(false);
    } finally {
      abortRef.current = null;
    }
  };

  const handleExport = async () => {
    if (exportMode === 'back') {
      await handleBackVideoExport();
      return;
    }

    if (!engine) {
      setError('لوحة GPU غير جاهزة بعد.');
      return;
    }
    setError(null);

    if (format === 'webm') {
      setIsExporting(true);
      setProgress(0);
      try {
        const blob = await onExportVideoFrames((pct) => setProgress(pct), fps);
        const url = URL.createObjectURL(blob);
        handleDownload(url, `${safeName}.webm`);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        setProgress(100);
        setIsExporting(false);
        onClose();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'تصدير الفيديو غير مدعوم في هذا المتصفح.'
        );
        setIsExporting(false);
      }
      return;
    }

    const mime =
      format === 'png'
        ? 'image/png'
        : format === 'jpeg'
        ? 'image/jpeg'
        : 'image/webp';
    const dataUrl = engine.canvas.toDataURL(mime, quality);
    const ext = format === 'jpeg' ? 'jpg' : format;
    handleDownload(dataUrl, `${safeName}.${ext}`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      dir="rtl"
      onClick={() => !isExporting && handleCancelOrClose()}
    >
      <div
        className={`w-full ${
          exportMode === 'back' && previewVideo ? 'max-w-lg' : 'max-w-md'
        } bg-[#11141c] border border-[#272c3a] rounded-lg shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#232732] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#f2f4f8]">
            {exportMode === 'back'
              ? previewVideo
                ? 'معاينة الفيديو قبل الحفظ'
                : recordedRippleCount > 0
                ? 'تصدير فيديو التموج والتأثير (MP4)'
                : 'تصدير فيديو تأرجح الصورة (MP4)'
              : 'تصدير المشروع'}
          </h2>
          <button
            type="button"
            onClick={handleCancelOrClose}
            aria-label="إغلاق"
            className="p-1 text-[#7d869c] hover:text-[#f2f4f8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {exportMode === 'back' ? (
            previewVideo ? (
              <div className="space-y-3">
                <div className="rounded-lg overflow-hidden bg-black border border-[#262c3b] flex items-center justify-center">
                  <video
                    src={previewVideo.url}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="w-full max-h-[48vh] object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#141822] border border-[#232836] text-[11px] text-[#cbd5e1]">
                  <span className="flex items-center gap-1.5 font-medium text-[#93c5fd]">
                    <Play className="w-3.5 h-3.5" />
                    جاهز للحفظ بصيغة {previewVideo.result.extension.toUpperCase()}
                  </span>
                  <span className="font-mono-tabular text-[#94a3b8]" dir="ltr">
                    {previewVideo.result.width}×{previewVideo.result.height} ·{' '}
                    {previewVideo.result.fps} FPS · {previewVideo.result.duration.toFixed(1)}s ·{' '}
                    {(previewVideo.result.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-3.5 rounded-md bg-[#151d2e] border border-[#3b82f6]/50">
                  <Film className="w-5 h-5 text-[#60a5fa] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#f2f4f8]">
                        فيديو MP4 عالي الجودة
                      </span>
                      <span className="text-[11px] font-mono-tabular text-[#93c5fd]" dir="ltr">
                        {backDimensions ? `${backDimensions.width}×${backDimensions.height}` : ''}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94a3b8] mt-1 leading-relaxed">
                      {recordedRippleCount > 0
                        ? `يحفظ جميع التموجات المسجلة (${recordedRippleCount} حركة) بنفس توقيتها وقوتها عبر الخط الزمني (${duration} ثانية) مع معاينة قبل الحفظ.`
                        : `يصدّر حركة التأرجح المستمرة المرتبطة بالخط الزمني (${duration} ثانية) مع الحفاظ على جودة الصورة وعرض معاينة كاملة قبل الحفظ.`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#cbd5e1]">معدل الإطارات</span>
                  <div className="flex items-center gap-1" dir="ltr">
                    {[30, 60].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setFps(val)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular cursor-pointer border ${
                          fps === val
                            ? 'bg-[#1d283d] border-[#3b82f6] text-[#f2f4f8]'
                            : 'bg-[#141720] border-[#232732] text-[#8b93a7] hover:text-[#f2f4f8]'
                        }`}
                      >
                        {val} FPS
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#cbd5e1]">جودة الفيديو</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { mbps: 10, label: 'عالية' },
                        { mbps: 12, label: 'قياسية HD' },
                        { mbps: 18, label: 'فائقة' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.mbps}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setBitrateMbps(opt.mbps)}
                        className={`px-2.5 py-1 rounded text-[11px] cursor-pointer border ${
                          bitrateMbps === opt.mbps
                            ? 'bg-[#1d283d] border-[#3b82f6] text-[#f2f4f8]'
                            : 'bg-[#141720] border-[#232732] text-[#8b93a7] hover:text-[#f2f4f8]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'png', label: 'صورة PNG', sub: 'إطار بدون فقدان جودة', icon: 'img' },
                    { id: 'jpeg', label: 'صورة JPG', sub: 'حجم ملف مضغوط', icon: 'img' },
                    { id: 'webp', label: 'صورة WebP', sub: 'صيغة ويب حديثة', icon: 'img' },
                    { id: 'webm', label: 'فيديو WebM', sub: `متحرك ${duration} ثانية`, icon: 'vid' },
                  ] as const
                ).map((item) => {
                  const active = format === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setFormat(item.id)}
                      className={`flex items-start gap-2.5 p-3 rounded-md border text-start transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#17243b] border-[#3b82f6] text-[#f2f4f8]'
                          : 'bg-[#151821] border-[#232732] text-[#b6bdce] hover:border-[#374056]'
                      }`}
                    >
                      {item.icon === 'vid' ? (
                        <Film className="w-4 h-4 text-[#60a5fa] shrink-0 mt-0.5" />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-[#9aa3b8] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[11px] text-[#7d869c] mt-0.5">
                          {item.sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {(format === 'jpeg' || format === 'webp') && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#b6bdce]">الجودة</span>
                    <span className="font-mono-tabular text-[#8b93a7]" dir="ltr">
                      {Math.round(quality * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.01}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="studio-slider"
                  />
                </div>
              )}

              {format === 'webm' && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#b6bdce]">معدل الإطارات</span>
                  <div className="flex items-center gap-1" dir="ltr">
                    {[30, 60].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setFps(val)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular cursor-pointer ${
                          fps === val
                            ? 'bg-[#252a37] text-[#f2f4f8]'
                            : 'text-[#8b93a7] hover:text-[#f2f4f8]'
                        }`}
                      >
                        {val} FPS
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {isExporting && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#93c5fd]">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {exportMode === 'back'
                    ? 'جاري تصيير حركة التأرجح وتجهيز فيديو MP4...'
                    : 'جاري تصيير إطارات GPU...'}
                </span>
                <span className="font-mono-tabular" dir="ltr">
                  {Math.round(progress)}%
                </span>
              </div>
              <div className="h-1.5 bg-[#1b202b] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#3b82f6] transition-all duration-100"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-[#f87171] bg-[#2a1517] border border-[#5c2529] rounded px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3 bg-[#0d0f14] border-t border-[#232732] flex items-center justify-end gap-2">
          {exportMode === 'back' && previewVideo ? (
            <>
              <button
                type="button"
                onClick={clearPreviewVideo}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:text-white bg-[#151821] border border-[#252b38] rounded cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>إعادة التصدير</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload(previewVideo.url, previewVideo.filename)}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>حفظ الفيديو ({previewVideo.result.extension.toUpperCase()})</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCancelOrClose}
                className="px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:text-white rounded cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExport}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {exportMode === 'back'
                    ? 'تصدير ومعاينة MP4'
                    : format === 'webm'
                    ? 'تصيير وتنزيل'
                    : 'تنزيل'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
