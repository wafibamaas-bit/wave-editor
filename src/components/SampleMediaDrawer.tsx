import React from 'react';
import { Upload, X } from 'lucide-react';
import { SAMPLE_MEDIA } from '../data/sampleMedia';
import { MediaAsset } from '../types/editor';

interface SampleMediaDrawerProps {
  open: boolean;
  activeMediaId: string;
  onClose: () => void;
  onSelectMedia: (asset: MediaAsset) => void;
  onTriggerImport: () => void;
}

export const SampleMediaDrawer: React.FC<SampleMediaDrawerProps> = ({
  open,
  activeMediaId,
  onClose,
  onSelectMedia,
  onTriggerImport,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#11141c] border border-[#272c3a] rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#232732] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#f2f4f8]">
              وسائط المشروع
            </h2>
            <p className="text-[11px] text-[#7d869c] mt-0.5">
              اختر لقطة جاهزة أو استورد صورتك أو فيديوك الخاص.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1 text-[#7d869c] hover:text-[#f2f4f8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {SAMPLE_MEDIA.map((item) => {
              const active = item.id === activeMediaId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectMedia(item);
                    onClose();
                  }}
                  className={`group rounded-md overflow-hidden border text-start transition-colors cursor-pointer ${
                    active
                      ? 'border-[#3b82f6] bg-[#17243b]'
                      : 'border-[#232732] bg-[#151821] hover:border-[#3c455c]'
                  }`}
                >
                  <div className="aspect-video w-full bg-[#0b0d12] overflow-hidden">
                    <img
                      src={item.src}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#f2f4f8]">
                      {item.name}
                    </span>
                    <span className="text-[10px] font-mono-tabular text-[#7d869c]" dir="ltr">
                      16:9
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onTriggerImport();
            }}
            className="w-full py-3 flex items-center justify-center gap-2 border border-dashed border-[#343c50] hover:border-[#3b82f6] bg-[#141720] hover:bg-[#172033] rounded-md text-xs font-medium text-[#cbd5e1] transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#60a5fa]" />
            <span>استيراد صورة أو فيديو من الجهاز</span>
          </button>
        </div>
      </div>
    </div>
  );
};
