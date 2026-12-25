import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Download,
  Eraser,
  Eye,
  ImagePlus,
  Layers,
  Loader2,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  applyAiPolygonToMask,
  applyBrushStroke,
  applyMagicWandErase,
  applySmartCornerCutout,
  cloneCanvas,
  compositeCutoutToCanvas,
  createFullMask,
  CutoutBackgroundMode,
  exportTransparentCutoutDataUrl,
  loadWorkingCanvas,
} from '../engine/cutoutEngine';
import { CutoutSegmentationResult, MediaAsset } from '../types/editor';

type CutoutTool = 'wand' | 'erase' | 'restore';

interface CutoutStudioProps {
  mediaList: MediaAsset[];
  initialMediaId?: string;
  onImportFiles: (files: FileList | File[]) => void;
  onSendToEffects: (asset: MediaAsset) => void;
  onSendToDesign: (asset: MediaAsset) => void;
  onSaveCutoutToMedia: (asset: MediaAsset) => void;
}

const SOLID_BG_SWATCHES = [
  '#0f172a',
  '#1e293b',
  '#ffffff',
  '#00b140',
  '#2563eb',
  '#dc2626',
  '#f59e0b',
  '#7c3aed',
];

export const CutoutStudio: React.FC<CutoutStudioProps> = ({
  mediaList,
  initialMediaId,
  onImportFiles,
  onSendToEffects,
  onSendToDesign,
  onSaveCutoutToMedia,
}) => {
  const imageMedia = mediaList.filter((m) => m.type === 'image');
  const [selectedId, setSelectedId] = useState<string>(
    initialMediaId && imageMedia.some((m) => m.id === initialMediaId)
      ? initialMediaId
      : imageMedia[0]?.id || ''
  );

  useEffect(() => {
    if (
      initialMediaId &&
      imageMedia.some((m) => m.id === initialMediaId)
    ) {
      setSelectedId(initialMediaId);
    }
  }, [initialMediaId, imageMedia]);

  const activeAsset =
    imageMedia.find((m) => m.id === selectedId) || imageMedia[0] || null;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyPastRef = useRef<HTMLCanvasElement[]>([]);
  const historyFutureRef = useRef<HTMLCanvasElement[]>([]);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const isDrawingRef = useRef(false);

  const [tool, setTool] = useState<CutoutTool>('erase');
  const [brushSize, setBrushSize] = useState(32);
  const [wandTolerance, setWandTolerance] = useState(32);
  const [feather, setFeather] = useState(1.5);
  const [edgeExpand, setEdgeExpand] = useState(-0.5);
  const [bgMode, setBgMode] = useState<CutoutBackgroundMode>('transparent');
  const [bgColorA, setBgColorA] = useState('#0f172a');
  const [bgColorB, setBgColorB] = useState('#2563eb');
  const [showOriginal, setShowOriginal] = useState(false);
  const [showMaskOverlay, setShowMaskOverlay] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [isAiRunning, setIsAiRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const syncHistoryFlags = () => {
    setCanUndo(historyPastRef.current.length > 0);
    setCanRedo(historyFutureRef.current.length > 0);
  };

  const pushHistory = () => {
    if (!maskCanvasRef.current) return;
    historyPastRef.current.push(cloneCanvas(maskCanvasRef.current));
    if (historyPastRef.current.length > 20) historyPastRef.current.shift();
    historyFutureRef.current = [];
    syncHistoryFlags();
  };

  const redraw = useCallback(() => {
    if (
      !displayCanvasRef.current ||
      !srcCanvasRef.current ||
      !maskCanvasRef.current
    ) {
      return;
    }
    compositeCutoutToCanvas(
      displayCanvasRef.current,
      srcCanvasRef.current,
      maskCanvasRef.current,
      {
        backgroundMode: bgMode,
        backgroundColorA: bgColorA,
        backgroundColorB: bgColorB,
        feather,
        edgeExpand,
        showOriginal,
        showMaskOverlay,
      }
    );
  }, [
    bgColorA,
    bgColorB,
    bgMode,
    edgeExpand,
    feather,
    showMaskOverlay,
    showOriginal,
  ]);

  // Load selected photo into working pixel canvas
  useEffect(() => {
    if (!activeAsset) {
      setImageReady(false);
      return;
    }
    setImageReady(false);
    setErrorMessage(null);
    setStatusMessage(null);
    historyPastRef.current = [];
    historyFutureRef.current = [];
    syncHistoryFlags();

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const working = loadWorkingCanvas(img, 1280);
      srcCanvasRef.current = working;
      maskCanvasRef.current = createFullMask(working.width, working.height);
      setImageReady(true);
      window.requestAnimationFrame(() => {
        if (displayCanvasRef.current && srcCanvasRef.current && maskCanvasRef.current) {
          compositeCutoutToCanvas(
            displayCanvasRef.current,
            srcCanvasRef.current,
            maskCanvasRef.current,
            {
              backgroundMode: bgMode,
              backgroundColorA: bgColorA,
              backgroundColorB: bgColorB,
              feather,
              edgeExpand,
              showOriginal: false,
              showMaskOverlay: false,
            }
          );
        }
      });
    };
    img.src = activeAsset.src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAsset?.id, activeAsset?.src]);

  useEffect(() => {
    if (imageReady) redraw();
  }, [imageReady, redraw]);

  const handleUndo = () => {
    if (historyPastRef.current.length === 0 || !maskCanvasRef.current) return;
    historyFutureRef.current.push(cloneCanvas(maskCanvasRef.current));
    maskCanvasRef.current = historyPastRef.current.pop()!;
    syncHistoryFlags();
    redraw();
  };

  const handleRedo = () => {
    if (historyFutureRef.current.length === 0 || !maskCanvasRef.current) return;
    historyPastRef.current.push(cloneCanvas(maskCanvasRef.current));
    maskCanvasRef.current = historyFutureRef.current.pop()!;
    syncHistoryFlags();
    redraw();
  };

  const handleResetMask = () => {
    if (!srcCanvasRef.current) return;
    pushHistory();
    maskCanvasRef.current = createFullMask(
      srcCanvasRef.current.width,
      srcCanvasRef.current.height
    );
    setStatusMessage('تمت استعادة الصورة الأصلية بالكامل.');
    redraw();
  };

  // Real Server-Side Gemini AI Subject Detection + Exact Pixel Masking
  const handleAiAutoCutout = async () => {
    if (!srcCanvasRef.current || !maskCanvasRef.current || isAiRunning) return;
    setErrorMessage(null);
    setStatusMessage('جاري تحليل الشخصية بدقة عبر الذكاء الاصطناعي...');
    setIsAiRunning(true);

    try {
      // Send a compact JPEG copy (max 1024px) to the backend AI route for speed
      const temp = document.createElement('canvas');
      const maxSend = 1024;
      const scale = Math.min(
        1,
        maxSend / Math.max(srcCanvasRef.current.width, srcCanvasRef.current.height)
      );
      temp.width = Math.round(srcCanvasRef.current.width * scale);
      temp.height = Math.round(srcCanvasRef.current.height * scale);
      const tctx = temp.getContext('2d')!;
      tctx.drawImage(srcCanvasRef.current, 0, 0, temp.width, temp.height);
      const dataUrl = temp.toDataURL('image/jpeg', 0.86);

      const response = await fetch('/api/ai/cutout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
        }),
      });

      const payload = (await response.json()) as CutoutSegmentationResult & {
        error?: string;
      };

      if (!response.ok || !Array.isArray(payload.polygon)) {
        throw new Error(payload.error || 'تعذر تنفيذ القص التلقائي حالياً.');
      }

      pushHistory();
      maskCanvasRef.current = applyAiPolygonToMask(
        srcCanvasRef.current,
        payload.polygon,
        payload.backgroundColors || [],
        34
      );
      setShowOriginal(false);
      setStatusMessage(
        `تم عزل "${payload.label || 'الشخصية'}" مع الحفاظ الكامل على ملامح الوجه.`
      );
      redraw();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالخادم.';
      setErrorMessage(msg);
      setStatusMessage(null);
    } finally {
      setIsAiRunning(false);
    }
  };

  // Instant Local Smart Edge Cutout
  const handleSmartEdgeCutout = () => {
    if (!srcCanvasRef.current) return;
    pushHistory();
    maskCanvasRef.current = applySmartCornerCutout(
      srcCanvasRef.current,
      wandTolerance
    );
    setShowOriginal(false);
    setStatusMessage('تم قص لون الخلفية الخارجي بنقرة واحدة.');
    redraw();
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!srcCanvasRef.current || !maskCanvasRef.current || showOriginal) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);

    if (tool === 'wand') {
      pushHistory();
      applyMagicWandErase(
        srcCanvasRef.current,
        maskCanvasRef.current,
        pt.x,
        pt.y,
        wandTolerance
      );
      setStatusMessage('تم مسح المنطقة المحددة بالعصا السحرية.');
      redraw();
      return;
    }

    pushHistory();
    isDrawingRef.current = true;
    lastPtRef.current = pt;
    applyBrushStroke(
      maskCanvasRef.current,
      pt.x,
      pt.y,
      pt.x,
      pt.y,
      brushSize,
      tool,
      0.72
    );
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !maskCanvasRef.current || !lastPtRef.current) {
      return;
    }
    const pt = getCanvasPoint(e);
    applyBrushStroke(
      maskCanvasRef.current,
      lastPtRef.current.x,
      lastPtRef.current.y,
      pt.x,
      pt.y,
      brushSize,
      tool === 'restore' ? 'restore' : 'erase',
      0.72
    );
    lastPtRef.current = pt;
    redraw();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPtRef.current = null;
  };

  const createCutoutAsset = (): MediaAsset | null => {
    if (!srcCanvasRef.current || !maskCanvasRef.current || !activeAsset) {
      return null;
    }
    const dataUrl = exportTransparentCutoutDataUrl(
      srcCanvasRef.current,
      maskCanvasRef.current,
      feather,
      edgeExpand
    );
    return {
      id: `cutout-${Date.now()}`,
      name: `${activeAsset.name} (مقصوصة)`,
      type: 'image',
      src: dataUrl,
      duration: 8,
      width: srcCanvasRef.current.width,
      height: srcCanvasRef.current.height,
    };
  };

  const handleDownloadPng = () => {
    if (!srcCanvasRef.current || !maskCanvasRef.current || !activeAsset) return;
    let dataUrl = '';
    if (bgMode === 'transparent') {
      dataUrl = exportTransparentCutoutDataUrl(
        srcCanvasRef.current,
        maskCanvasRef.current,
        feather,
        edgeExpand
      );
    } else if (displayCanvasRef.current) {
      dataUrl = displayCanvasRef.current.toDataURL('image/png');
    }
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${activeAsset.name.replace(/\s+/g, '-')}-cutout.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-[#090a0d]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Left Photo Strip (Desktop sidebar / Mobile top strip) */}
      <aside className="lg:w-60 shrink-0 flex flex-col border-b lg:border-b-0 lg:border-e border-[#232732] bg-[#0d0f14]">
        <div className="px-3 py-2.5 flex items-center justify-between border-b border-[#1c202b]">
          <h2 className="text-xs font-semibold text-[#f2f4f8]">
            الصور ({imageMedia.length})
          </h2>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#93c5fd] bg-[#162238] hover:bg-[#1e2f4f] rounded cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>من المعرض</span>
          </button>
        </div>

        <div className="flex lg:flex-col gap-2 p-2 overflow-x-auto lg:overflow-y-auto">
          {imageMedia.map((img) => {
            const active = img.id === activeAsset?.id;
            return (
              <button
                key={img.id}
                type="button"
                onClick={() => setSelectedId(img.id)}
                className={`shrink-0 w-24 lg:w-full flex flex-col rounded-md overflow-hidden border text-start transition-colors cursor-pointer ${
                  active
                    ? 'border-[#3b82f6] bg-[#172236]'
                    : 'border-[#232732] bg-[#13161e] hover:border-[#343c50]'
                }`}
              >
                <div className="aspect-video w-full bg-[#090a0d] overflow-hidden">
                  <img
                    src={img.src}
                    alt={img.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="px-1.5 py-1 text-[10px] font-medium text-[#e2e8f0] truncate w-full text-start" dir="auto">
                  {img.name}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Center Interactive Cutout Stage */}
      <section className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Stage Toolbar */}
        <div className="h-10 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-[#1c202b] bg-[#0b0d12]">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="تراجع"
              className="p-1.5 rounded text-[#cbd5e1] hover:bg-[#191d26] disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              title="إعادة"
              className="p-1.5 rounded text-[#cbd5e1] hover:bg-[#191d26] disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetMask}
              title="إعادة ضبط القناع"
              className="p-1.5 rounded text-[#cbd5e1] hover:bg-[#191d26] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowMaskOverlay((v) => !v)}
              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                showMaskOverlay
                  ? 'bg-[#3b1c1f] border-[#ef4444] text-[#fca5a5]'
                  : 'bg-[#141720] border-[#232732] text-[#9aa3b8]'
              }`}
            >
              إظهار القص
            </button>
            <button
              type="button"
              onPointerDown={() => setShowOriginal(true)}
              onPointerUp={() => setShowOriginal(false)}
              onPointerLeave={() => setShowOriginal(false)}
              onClick={() => setShowOriginal((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                showOriginal
                  ? 'bg-[#17243b] border-[#3b82f6] text-[#93c5fd]'
                  : 'bg-[#141720] border-[#232732] text-[#9aa3b8]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>الأصلية</span>
            </button>
          </div>
        </div>

        {/* Status / Error Feedback */}
        {(statusMessage || errorMessage) && (
          <div
            className={`shrink-0 px-3 py-1.5 text-[11px] border-b flex items-center justify-between gap-2 ${
              errorMessage
                ? 'bg-[#2a1517] border-[#5c2529] text-[#fca5a5]'
                : 'bg-[#122038] border-[#25447a] text-[#93c5fd]'
            }`}
            dir="rtl"
          >
            <span className="truncate">{errorMessage || statusMessage}</span>
            {isAiRunning && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
          </div>
        )}

        {/* Canvas */}
        <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 overflow-hidden">
          {!activeAsset ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-8 border border-dashed border-[#343c50] rounded-lg text-center hover:border-[#3b82f6] transition-colors cursor-pointer"
            >
              <Scissors className="w-7 h-7 text-[#60a5fa] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#f2f4f8]">
                اختر صورة من المعرض لبدء قص الخلفية
              </p>
            </button>
          ) : (
            <div className="relative max-w-full max-h-full checkerboard-bg rounded shadow-[0_20px_60px_rgba(0,0,0,0.65)] ring-1 ring-[#272c3a] overflow-hidden">
              <canvas
                ref={displayCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="max-w-full max-h-[calc(100dvh-280px)] lg:max-h-[calc(100dvh-160px)] w-auto h-auto block touch-none select-none"
                style={{
                  cursor: tool === 'wand' ? 'crosshair' : 'cell',
                }}
              />
            </div>
          )}
        </div>
      </section>

      {/* Right Tools & Controls Panel */}
      <aside className="lg:w-[312px] shrink-0 flex flex-col border-t lg:border-t-0 lg:border-s border-[#232732] bg-[#0d0f14] max-h-[42dvh] lg:max-h-none overflow-y-auto">
        <div className="p-3 space-y-4" dir="rtl">
          {/* Primary AI Cutout Button */}
          <div className="space-y-2">
            <button
              type="button"
              disabled={!imageReady || isAiRunning}
              onClick={handleAiAutoCutout}
              className="w-full py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
            >
              {isAiRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>قص تلقائي بالذكاء الاصطناعي</span>
            </button>

            <button
              type="button"
              disabled={!imageReady || isAiRunning}
              onClick={handleSmartEdgeCutout}
              className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-medium text-[#d8dee9] bg-[#171b24] hover:bg-[#212736] border border-[#2a3040] rounded-md transition-colors cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5 text-[#38bdf8]" />
              <span>قص سريع للخلفية الخارجية</span>
            </button>
          </div>

          {/* Manual Tools */}
          <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
            <div className="text-[11px] font-semibold text-[#cbd5e1]">
              أدوات القص اليدوي
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'erase', label: 'مسح', icon: Eraser },
                  { id: 'restore', label: 'استرجاع', icon: Brush },
                  { id: 'wand', label: 'عصا سحرية', icon: Wand2 },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTool(item.id)}
                    className={`py-2 px-2 flex flex-col items-center gap-1 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#17243b] border-[#3b82f6] text-[#93c5fd]'
                        : 'bg-[#141720] border-[#232732] text-[#8b93a7] hover:text-[#f2f4f8]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {tool === 'wand' ? (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#b6bdce]">حساسية اللون</span>
                  <span className="font-mono-tabular text-[#8b93a7]">
                    {wandTolerance}
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={85}
                  value={wandTolerance}
                  onChange={(e) => setWandTolerance(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#b6bdce]">حجم الفرشاة</span>
                  <span className="font-mono-tabular text-[#8b93a7]">
                    {brushSize}px
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={100}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>
            )}
          </div>

          {/* Edge Refinement */}
          <div className="pt-3 border-t border-[#1d212c] space-y-2.5">
            <div className="text-[11px] font-semibold text-[#cbd5e1]">
              تعديل حدود القص
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#b6bdce]">نعومة الحواف</span>
                <span className="font-mono-tabular text-[#8b93a7]">
                  {feather.toFixed(1)}px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={feather}
                onChange={(e) => setFeather(Number(e.target.value))}
                className="studio-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#b6bdce]">توسيع / تقليص الحد</span>
                <span className="font-mono-tabular text-[#8b93a7]">
                  {edgeExpand > 0 ? `+${edgeExpand}` : edgeExpand}
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={edgeExpand}
                onChange={(e) => setEdgeExpand(Number(e.target.value))}
                className="studio-slider"
              />
            </div>
          </div>

          {/* Background Replacement */}
          <div className="pt-3 border-t border-[#1d212c] space-y-2">
            <div className="text-[11px] font-semibold text-[#cbd5e1]">
              الخلفية الجديدة
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'transparent', label: 'شفاف' },
                  { id: 'solid', label: 'لون' },
                  { id: 'gradient', label: 'تدرج' },
                  { id: 'blur', label: 'تمويه' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setBgMode(m.id)}
                  className={`py-1.5 text-[11px] font-medium rounded border cursor-pointer ${
                    bgMode === m.id
                      ? 'bg-[#17243b] border-[#3b82f6] text-[#93c5fd]'
                      : 'bg-[#141720] border-[#232732] text-[#8b93a7]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {(bgMode === 'solid' || bgMode === 'gradient') && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-1">
                  {SOLID_BG_SWATCHES.map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() => setBgColorA(sw)}
                      style={{ backgroundColor: sw }}
                      className="w-6 h-6 rounded-sm border border-white/20 cursor-pointer"
                    />
                  ))}
                </div>
                {bgMode === 'gradient' && (
                  <div className="flex items-center gap-2 text-[11px] text-[#8b93a7]">
                    <label className="flex items-center gap-1.5">
                      <span>من</span>
                      <input
                        type="color"
                        value={bgColorA}
                        onChange={(e) => setBgColorA(e.target.value)}
                        className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span>إلى</span>
                      <input
                        type="color"
                        value={bgColorB}
                        onChange={(e) => setBgColorB(e.target.value)}
                        className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Export / Send Actions */}
          <div className="pt-3 border-t border-[#1d212c] space-y-1.5">
            <button
              type="button"
              disabled={!imageReady}
              onClick={handleDownloadPng}
              className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-40 rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>حفظ PNG بجودة عالية</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!imageReady}
                onClick={() => {
                  const asset = createCutoutAsset();
                  if (asset) {
                    onSaveCutoutToMedia(asset);
                    onSendToEffects(asset);
                  }
                }}
                className="py-2 px-2 flex items-center justify-center gap-1 text-[11px] font-medium text-[#cbd5e1] bg-[#161a24] hover:bg-[#202636] border border-[#2a3040] rounded-md cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-[#60a5fa]" />
                <span>للتأثيرات</span>
              </button>
              <button
                type="button"
                disabled={!imageReady}
                onClick={() => {
                  const asset = createCutoutAsset();
                  if (asset) {
                    onSaveCutoutToMedia(asset);
                    onSendToDesign(asset);
                  }
                }}
                className="py-2 px-2 flex items-center justify-center gap-1 text-[11px] font-medium text-[#cbd5e1] bg-[#161a24] hover:bg-[#202636] border border-[#2a3040] rounded-md cursor-pointer"
              >
                <Layers className="w-3 h-3 text-[#f59e0b]" />
                <span>للتصميم</span>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
