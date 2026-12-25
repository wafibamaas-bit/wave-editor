import React from 'react';
import {
  Download,
  FolderOpen,
  Layers,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { ProjectMode, WorkspaceSection } from '../types/editor';

interface TopBarProps {
  activeSection: WorkspaceSection;
  onChangeSection: (section: WorkspaceSection) => void;
  projectMode: ProjectMode;
  onChangeMode: (mode: ProjectMode) => void;
  onTriggerImport: () => void;
  onOpenExport: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  mediaCount: number;
}

const MOBILE_SECTIONS: {
  id: WorkspaceSection;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'effects', label: 'التأثيرات', icon: Sparkles },
  { id: 'back', label: 'باك', icon: RotateCcw },
  { id: 'cutout', label: 'القص', icon: Scissors },
  { id: 'design', label: 'التصميم', icon: Layers },
  { id: 'media', label: 'الوسائط', icon: FolderOpen },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onChangeSection,
  projectMode,
  onChangeMode,
  onTriggerImport,
  onOpenExport,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  mediaCount,
}) => {
  return (
    <header className="h-12 shrink-0 flex items-center justify-between gap-3 px-3 sm:px-4 bg-[#0d0f14] border-b border-[#232732] select-none pt-safe">
      {/* Zone 1: Single wordmark (original WAVE EDITOR identity) */}
      <div className="flex items-center shrink-0">
        <span
          dir="ltr"
          className="font-display text-[15px] sm:text-base font-bold tracking-tight text-[#f2f4f8] whitespace-nowrap shrink-0"
        >
          WAVE EDITOR
        </span>
      </div>

      {/* Zone 2: Original v1 menu arrangement + preserved workspace tools */}
      <div className="hidden md:flex items-center gap-2 shrink-0">
        {/* Video / Photo mode toggle */}
        <div className="flex items-center gap-0.5 p-0.5 bg-[#141720] border border-[#232732] rounded-md">
          <button
            type="button"
            onClick={() => {
              onChangeMode('video');
              if (activeSection !== 'effects') onChangeSection('effects');
            }}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
              activeSection === 'effects' && projectMode === 'video'
                ? 'bg-[#252a37] text-[#f2f4f8]'
                : 'text-[#8b93a7] hover:text-[#f2f4f8]'
            }`}
          >
            فيديو
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeMode('photo');
              if (activeSection !== 'effects') onChangeSection('effects');
            }}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
              activeSection === 'effects' && projectMode === 'photo'
                ? 'bg-[#252a37] text-[#f2f4f8]'
                : 'text-[#8b93a7] hover:text-[#f2f4f8]'
            }`}
          >
            صورة
          </button>
        </div>

        <div className="h-4 w-px bg-[#232732]" />

        {/* Media, Import, Undo/Redo (original v1 order) */}
        <button
          type="button"
          onClick={() => onChangeSection(activeSection === 'media' ? 'effects' : 'media')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeSection === 'media'
              ? 'bg-[#1d283d] border-[#3b82f6] text-[#93c5fd]'
              : 'bg-[#141720] border-[#232732] text-[#d8dee9] hover:bg-[#1c212e]'
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>الوسائط</span>
          {mediaCount > 0 && (
            <span className="font-mono-tabular text-[10px] opacity-65" dir="ltr">
              {mediaCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onTriggerImport}
          title="استيراد صورة أو فيديو من الجهاز"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#d8dee9] bg-[#141720] hover:bg-[#1c212e] border border-[#232732] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>استيراد</span>
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="تراجع (Ctrl+Z)"
            aria-label="تراجع"
            className="p-1.5 rounded text-[#b6bdce] hover:text-[#f2f4f8] hover:bg-[#191d26] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="إعادة (Ctrl+Shift+Z)"
            aria-label="إعادة"
            className="p-1.5 rounded text-[#b6bdce] hover:text-[#f2f4f8] hover:bg-[#191d26] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="h-4 w-px bg-[#232732]" />

        {/* Preserved Cutout, Design & new باك studio tools */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeSection(activeSection === 'back' ? 'effects' : 'back')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'back'
                ? 'bg-[#1d283d] border border-[#3b82f6] text-[#93c5fd]'
                : 'text-[#8b93a7] hover:text-[#f2f4f8] hover:bg-[#191d26]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>باك</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSection(activeSection === 'cutout' ? 'effects' : 'cutout')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'cutout'
                ? 'bg-[#252a37] text-[#f2f4f8]'
                : 'text-[#8b93a7] hover:text-[#f2f4f8] hover:bg-[#191d26]'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>قص الخلفية</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSection(activeSection === 'design' ? 'effects' : 'design')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'design'
                ? 'bg-[#252a37] text-[#f2f4f8]'
                : 'text-[#8b93a7] hover:text-[#f2f4f8] hover:bg-[#191d26]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>التصميم</span>
          </button>
        </div>
      </div>

      {/* Zone 3: Mobile Import + primary Export */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onTriggerImport}
          title="استيراد صورة أو فيديو"
          className="md:hidden flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#d8dee9] bg-[#141720] hover:bg-[#1c212e] border border-[#232732] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>استيراد</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          disabled={activeSection !== 'effects' && activeSection !== 'back'}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3b82f6] hover:bg-[#2563eb] disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تصدير</span>
        </button>
      </div>
    </header>
  );
};

export const MobileSectionBar: React.FC<{
  activeSection: WorkspaceSection;
  onChangeSection: (section: WorkspaceSection) => void;
}> = ({ activeSection, onChangeSection }) => {
  return (
    <nav
      className="md:hidden shrink-0 grid grid-cols-5 border-t border-[#232732] bg-[#0b0d12] pb-12 pt-1 relative z-30 select-none shadow-[0_-10px_25px_rgba(0,0,0,0.6)]"
      aria-label="أقسام التطبيق"
    >
      {MOBILE_SECTIONS.map((s) => {
        const Icon = s.icon;
        const active = activeSection === s.id;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onChangeSection(s.id)}
            className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              active ? 'text-[#60a5fa]' : 'text-[#8b93a7]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="truncate max-w-full px-0.5">{s.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
