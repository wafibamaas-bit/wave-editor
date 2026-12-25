import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Star, X } from 'lucide-react';
import { CATEGORY_MAP, EFFECT_CATEGORIES, EFFECTS_LIBRARY } from '../data/effectsLibrary';
import { renderEffectThumbnail } from '../engine/webglEngine';
import {
  EffectCategoryId,
  EffectDefinition,
  ProjectMode,
} from '../types/editor';

interface EffectThumbnailCardProps {
  effect: EffectDefinition;
  sourceElement: HTMLImageElement | HTMLCanvasElement | null;
  sourceKey: string;
  isFavorite: boolean;
  isPreviewing: boolean;
  onPreview: (effect: EffectDefinition) => void;
  onApply: (effect: EffectDefinition) => void;
  onToggleFavorite: (effectId: string) => void;
}

const EffectThumbnailCard: React.FC<EffectThumbnailCardProps> = React.memo(
  ({
    effect,
    sourceElement,
    sourceKey,
    isFavorite,
    isPreviewing,
    onPreview,
    onApply,
    onToggleFavorite,
  }) => {
    const cardRef = useRef<HTMLDivElement>(null);
    const [thumbUrl, setThumbUrl] = useState<string | null>(null);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
      const el = cardRef.current;
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            setIsVisible(true);
            obs.disconnect();
          }
        },
        { rootMargin: '120px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, []);

    useEffect(() => {
      if (!isVisible || !sourceElement) return;
      let cancelled = false;
      const timer = window.setTimeout(() => {
        if (cancelled) return;
        const url = renderEffectThumbnail(effect, sourceElement, sourceKey, 1.35);
        if (url && !cancelled) setThumbUrl(url);
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }, [isVisible, sourceElement, sourceKey, effect]);

    return (
      <div
        ref={cardRef}
        onClick={() => onPreview(effect)}
        onDoubleClick={() => onApply(effect)}
        className={`group relative flex flex-col rounded-md overflow-hidden border transition-colors cursor-pointer select-none touch-manipulation ${
          isPreviewing
            ? 'border-[#3b82f6] bg-[#161c2b]'
            : 'border-[#232732] bg-[#13161e] hover:border-[#374056] hover:bg-[#171b24]'
        }`}
      >
        <div className="relative aspect-video w-full bg-[#0c0e13] overflow-hidden">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={effect.name}
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
              draggable={false}
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center"
              style={{
                background: `linear-gradient(135deg, ${effect.defaults.colorB}33 0%, #0e1118 55%, ${effect.defaults.colorA}33 100%)`,
              }}
            >
              <span className="text-[11px] font-medium text-[#7b849b]">
                {effect.name.slice(0, 12)}
              </span>
            </div>
          )}

          {/* Actions: always accessible on touch devices, hover on desktop */}
          <div className="absolute top-1.5 end-1.5 flex items-center gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(effect.id);
              }}
              title={isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
              className={`p-1.5 rounded-md bg-[#090a0d]/85 backdrop-blur-sm transition-colors cursor-pointer touch-manipulation ${
                isFavorite
                  ? 'text-[#f59e0b]'
                  : 'text-[#cbd5e1] hover:text-[#f59e0b]'
              }`}
            >
              <Star
                className="w-3.5 h-3.5"
                fill={isFavorite ? 'currentColor' : 'none'}
              />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onApply(effect);
              }}
              title="تطبيق التأثير"
              className="p-1.5 rounded-md bg-[#3b82f6] text-white hover:bg-[#2563eb] transition-colors cursor-pointer touch-manipulation"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {isFavorite && (
            <div className="hidden lg:block absolute top-1.5 start-1.5 group-hover:opacity-0 transition-opacity pointer-events-none">
              <Star className="w-3.5 h-3.5 text-[#f59e0b]" fill="currentColor" />
            </div>
          )}
        </div>

        <div className="px-2.5 py-2 flex flex-col gap-0.5 min-w-0">
          <span className="text-xs font-medium text-[#eef1f6] truncate">
            {effect.name}
          </span>
          <span className="text-[10px] text-[#7d869c] truncate">
            {effect.description}
          </span>
        </div>
      </div>
    );
  }
);

EffectThumbnailCard.displayName = 'EffectThumbnailCard';

interface EffectsBrowserProps {
  projectMode: ProjectMode;
  favorites: string[];
  previewEffectId: string | null;
  sourceElement: HTMLImageElement | HTMLCanvasElement | null;
  sourceKey: string;
  onPreview: (effect: EffectDefinition) => void;
  onApply: (effect: EffectDefinition) => void;
  onToggleFavorite: (effectId: string) => void;
}

export const EffectsBrowser: React.FC<EffectsBrowserProps> = ({
  projectMode,
  favorites,
  previewEffectId,
  sourceElement,
  sourceKey,
  onPreview,
  onApply,
  onToggleFavorite,
}) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<
    EffectCategoryId | 'all' | 'favorites'
  >('all');
  const [compatibleOnly, setCompatibleOnly] = useState(false);

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return EFFECTS_LIBRARY.filter((ef) => {
      if (activeCategory === 'favorites' && !favSet.has(ef.id)) return false;
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'favorites' &&
        ef.category !== activeCategory
      ) {
        return false;
      }
      if (compatibleOnly && ef.compatible !== 'both' && ef.compatible !== projectMode) {
        return false;
      }
      if (q) {
        const cat = CATEGORY_MAP.get(ef.category);
        const hay = `${ef.name} ${ef.description} ${ef.category} ${cat?.label ?? ''} ${cat?.shortLabel ?? ''} ${ef.tags.join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [activeCategory, compatibleOnly, favSet, projectMode, search]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ef of EFFECTS_LIBRARY) {
      map.set(ef.category, (map.get(ef.category) ?? 0) + 1);
    }
    return map;
  }, []);

  return (
    <aside className="w-full lg:w-[324px] xl:w-[372px] 2xl:w-[404px] h-full max-h-full min-h-0 flex-1 lg:flex-none lg:shrink-0 flex flex-col bg-[#0d0f14] lg:border-s border-[#232732] overflow-hidden">
      {/* Scrollable container on mobile (so header never traps grid at 0px); pinned header + scrollable grid on desktop */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] lg:overflow-hidden flex flex-col">
      {/* Header + Search */}
      <div className="p-3 pb-2.5 border-b border-[#232732] shrink-0">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[13px] font-semibold text-[#f2f4f8]">
            مكتبة التأثيرات
          </h2>
          <span className="text-[11px] font-mono-tabular text-[#8b93a7]">
            {filtered.length} من {EFFECTS_LIBRARY.length}
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#6d768a] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن تأثير، توهج، جليتش..."
            className="w-full h-9 ps-9 pe-8 text-xs bg-[#151821] border border-[#272d3b] rounded-md text-[#f2f4f8] placeholder-[#6d768a] focus:outline-none focus:border-[#3b82f6] transition-colors text-start"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="مسح البحث"
              className="absolute end-2 top-1/2 -translate-y-1/2 text-[#6d768a] hover:text-[#f2f4f8] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Quick filter bar */}
        <div className="flex items-center justify-between mt-2.5 gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer touch-manipulation ${
                activeCategory === 'all'
                  ? 'bg-[#252a37] text-[#f2f4f8]'
                  : 'text-[#8b93a7] hover:text-[#f2f4f8]'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setActiveCategory('favorites')}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer touch-manipulation ${
                activeCategory === 'favorites'
                  ? 'bg-[#252a37] text-[#f59e0b]'
                  : 'text-[#8b93a7] hover:text-[#f2f4f8]'
              }`}
            >
              <Star className="w-3.5 h-3.5" fill={activeCategory === 'favorites' ? 'currentColor' : 'none'} />
              <span>المفضلة</span>
              <span className="font-mono-tabular text-[11px] opacity-75">
                {favorites.length}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCompatibleOnly((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer touch-manipulation ${
              compatibleOnly
                ? 'bg-[#1e293b] text-[#60a5fa]'
                : 'text-[#7d869c] hover:text-[#cbd5e1]'
            }`}
          >
            {projectMode === 'photo' ? 'جاهز للصور' : 'جاهز للفيديو'}
          </button>
        </div>
      </div>

      {/* Category Strip */}
      <div className="shrink-0 border-b border-[#232732] px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {EFFECT_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              title={cat.label}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer touch-manipulation ${
                active
                  ? 'bg-[#3b82f6]/20 text-[#93c5fd]'
                  : 'text-[#8b93a7] hover:text-[#e2e8f0] hover:bg-[#171b24]'
              }`}
            >
              {cat.shortLabel}
              <span className="ms-1 font-mono-tabular text-[11px] opacity-65">
                {categoryCounts.get(cat.id) ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Category description bar */}
      {activeCategory !== 'all' && activeCategory !== 'favorites' && (
        <div className="px-3 py-1.5 bg-[#11141b] border-b border-[#232732] shrink-0">
          <div className="text-[11px] font-medium text-[#cbd5e1]">
            {EFFECT_CATEGORIES.find((c) => c.id === activeCategory)?.label}
          </div>
          <div className="text-[10px] text-[#7d869c] leading-snug mt-0.5">
            {EFFECT_CATEGORIES.find((c) => c.id === activeCategory)?.description}
          </div>
        </div>
      )}

      {/* Effects Grid */}
      <div className="shrink-0 p-3 pb-14 lg:pb-8 lg:shrink lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-y-contain [-webkit-overflow-scrolling:touch]">
        {filtered.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs font-medium text-[#b6bdce]">
              {activeCategory === 'favorites'
                ? 'لا توجد مفضلة بعد'
                : 'لا توجد تأثيرات مطابقة'}
            </p>
            <p className="text-[11px] text-[#7d869c] mt-1">
              {activeCategory === 'favorites'
                ? 'اضغط على أيقونة النجمة في أي تأثير لحفظه هنا.'
                : 'جرّب مسح البحث أو التبديل إلى فئة أخرى.'}
            </p>
            {(search || activeCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setActiveCategory('all');
                }}
                className="mt-3 px-3 py-1.5 text-[11px] font-medium text-[#93c5fd] bg-[#172033] hover:bg-[#1e2a44] rounded transition-colors cursor-pointer"
              >
                إعادة ضبط التصفية
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {filtered.map((effect) => (
              <EffectThumbnailCard
                key={effect.id}
                effect={effect}
                sourceElement={sourceElement}
                sourceKey={sourceKey}
                isFavorite={favSet.has(effect.id)}
                isPreviewing={previewEffectId === effect.id}
                onPreview={onPreview}
                onApply={onApply}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        )}
      </div>
      </div>

      {/* Subtle usage hint (desktop) */}
      <div className="hidden lg:flex px-3 py-1.5 border-t border-[#232732] bg-[#0b0d12] text-[10px] text-[#6d768a] shrink-0 items-center justify-between">
        <span>اضغط للمعاينة</span>
        <span aria-hidden="true">·</span>
        <span>اضغط مرتين للتطبيق</span>
      </div>
    </aside>
  );
};
