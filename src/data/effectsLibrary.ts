import {
  AnimationMode,
  EffectCategoryId,
  EffectCategoryMeta,
  EffectDefinition,
  EffectParams,
  ExtraParamMeta,
  ShaderProgramId,
} from '../types/editor';

export const EFFECT_CATEGORIES: EffectCategoryMeta[] = [
  {
    id: 'neon-glow',
    label: 'نيون وتوهج',
    shortLabel: 'نيون',
    accent: '#38bdf8',
    description: 'هالات مضيئة، تتبع حواف، شبكات ليزر، ولمعات نجمية.',
  },
  {
    id: 'cosmic-plasma',
    label: 'كوني وبلازما',
    shortLabel: 'كوني',
    accent: '#a78bfa',
    description: 'شفق قطبي، مجرات دوّارة، سحب سديمية، وحلقات طاقة.',
  },
  {
    id: 'fire-energy',
    label: 'نار وطاقة',
    shortLabel: 'نار',
    accent: '#fb923c',
    description: 'لهب متصاعد، شرر متطاير، صواعق برق، وموجات صدمة.',
  },
  {
    id: 'rgb-glitch',
    label: 'RGB وجليتش',
    shortLabel: 'جليتش',
    accent: '#f472b6',
    description: 'انفصال لوني، تتبع VHS، تمزق رقمي، وخطوط مسح CRT.',
  },
  {
    id: '3d-effects',
    label: 'تأثيرات 3D',
    shortLabel: '3D',
    accent: '#60a5fa',
    description: 'إمالة منظور، قلب بطاقات، عدسة سمكة، وكاليدوسكوب.',
  },
  {
    id: 'blur-motion',
    label: 'تمويه وحركة',
    shortLabel: 'تمويه',
    accent: '#94a3b8',
    description: 'زوم شعاعي، حركة اتجاهية، بوكيه عدسة، وتركيز مائل.',
  },
  {
    id: 'shake-distortion',
    label: 'اهتزاز وتشويه',
    shortLabel: 'اهتزاز',
    accent: '#facc15',
    description: 'اهتزاز صدمة، تموجات ماء، انسياب سائل، وتحطم زجاج.',
  },
  {
    id: 'color-grading',
    label: 'تدرج لوني سينمائي',
    shortLabel: 'ألوان',
    accent: '#fbbf24',
    description: 'محاكاة أفلام، تلوين مزدوج، درجات ثنائية، وإطلالات درامية.',
  },
  {
    id: 'transitions',
    label: 'انتقالات',
    shortLabel: 'انتقالات',
    accent: '#34d399',
    description: 'ومضة زوم، كشف دائري، سحب سريع، ستائر، وحرق ضوئي.',
  },
  {
    id: 'masking-bg',
    label: 'قناع وقص الخلفية',
    shortLabel: 'قناع',
    accent: '#2dd4bf',
    description: 'كروما، عزل سطوع، قص هندسي، وعزل لوني انتقائي.',
  },
  {
    id: 'football-editing',
    label: 'تأثيرات كرة القدم',
    shortLabel: 'كرة القدم',
    accent: '#22c55e',
    description: 'كشافات ملاعب، تركيز على اللاعب، صدمة الهدف، وتدرج المباريات.',
  },
];

interface SeedEffect {
  /** Preserves original ASCII id slug for favorites and saved state compatibility. */
  key: string;
  name: string;
  desc: string;
  shader: ShaderProgramId;
  colorA?: string;
  colorB?: string;
  intensity?: number;
  opacity?: number;
  size?: number;
  speed?: number;
  posX?: number;
  posY?: number;
  rotation?: number;
  animation?: AnimationMode;
  extraA?: number;
  extraB?: number;
  extraC?: number;
  extraD?: number;
  extraE?: number;
  variant?: number;
  compatible?: 'both' | 'video' | 'photo';
  tags?: string[];
}

function extraLabelsForShader(shader: ShaderProgramId): ExtraParamMeta[] {
  switch (shader) {
    case 'neon_glow':
      return [
        { key: 'extraA', label: 'العتبة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'صبغة اللون', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'تماسك الهالة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'edge_neon':
      return [
        { key: 'extraA', label: 'عتبة الحواف', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'تعتيم الأساس', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'إزاحة الخط', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'starburst':
      return [
        { key: 'extraA', label: 'عتبة اللمعة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'بريق الإضاءة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'عدد الأشعة', min: 0, max: 1, step: 0.01, format: 'number' },
      ];
    case 'cosmic_plasma':
      return [
        { key: 'extraA', label: 'مزج إضافي', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'الكثافة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'إزاحة الصبغة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'starfield_vortex':
      return [
        { key: 'extraA', label: 'حدة الحلقة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'كثافة النجوم', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'شدة الالتفاف', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'fire_energy':
      return [
        { key: 'extraA', label: 'القلب الساخن', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'كثافة الشرر', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'تشوه الحرارة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'lightning_arc':
      return [
        { key: 'extraA', label: 'وميض القوس', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'الانتشار', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'التعرّج', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'shockwave':
      return [
        { key: 'extraA', label: 'وضع ثابت', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'توهج الحلقة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'انفصال المنشور', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'rgb_glitch':
      return [
        { key: 'extraA', label: 'شدة التمزق', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'كثافة الشرائح', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'صبغة المسح', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'crt_vhs':
      return [
        { key: 'extraA', label: 'تشويش الشريط', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'خطوط المسح', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'تباعد الخطوط', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'pixel_sort':
      return [
        { key: 'extraA', label: 'العتبة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'مزج الصبغة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'التفاصيل', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'transform_3d':
      return [
        { key: 'extraA', label: 'إمالة X', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'إمالة Y', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'لمعان زجاجي', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'fisheye_sphere':
      return [
        { key: 'extraA', label: 'الانحناء', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'الالتفاف', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'ظل الحواف', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'kaleido_prism':
      return [
        { key: 'extraA', label: 'الأقسام', min: 0, max: 1, step: 0.01, format: 'number' },
        { key: 'extraB', label: 'انحياز المرآة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'انفصال المنشور', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'radial_blur':
      return [
        { key: 'extraA', label: 'ثنائي الاتجاه', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'التلاشي', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'حافة لونية', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'directional_blur':
      return [
        { key: 'extraA', label: 'انحياز الأثر', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'التنعيم', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'الغالق', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'gaussian_bokeh':
      return [
        { key: 'extraA', label: 'توهج حالم', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'بروز البوكيه', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'النعومة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'tilt_shift':
      return [
        { key: 'extraA', label: 'التشبع', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'كمية التمويه', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'نعومة التركيز', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'shake_impact':
      return [
        { key: 'extraA', label: 'تأرجح الميل', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'التخميد', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'RGB الصدمة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'wave_warp':
      return [
        { key: 'extraA', label: 'موجة متقاطعة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'التخميد', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'التردد', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'glass_shatter':
      return [
        { key: 'extraA', label: 'بريق الشقوق', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'الانتشار', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'صقيع الحواف', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'color_grade':
    case 'duotone_lut':
      return [
        { key: 'extraA', label: shader === 'duotone_lut' ? 'محور الظلال' : 'التشبع', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'التباين', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'تحبب وإطار داكن', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'transition_fx':
      return [
        { key: 'extraA', label: 'نمط الشكل', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'توهج الحافة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'معاينة متكررة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'mask_key':
      return [
        { key: 'extraA', label: 'التنعيم', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'تعتيم القناع', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'قص شفاف', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'chroma_key':
      return [
        { key: 'extraA', label: 'السماحية', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'التنعيم', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'خلفية شفافة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'football_spotlight':
      return [
        { key: 'extraA', label: 'النعومة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'تعتيم الجمهور', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'حلقة الهالة', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'football_floodlight':
      return [
        { key: 'extraA', label: 'قوة الشعاع', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'ضباب الملعب', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'المسح الضوئي', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'football_impact':
      return [
        { key: 'extraA', label: 'ضربة الاهتزاز', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'ومضة الصدمة', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'ضربة الألوان', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'football_pitch':
      return [
        { key: 'extraA', label: 'إبراز العشب', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraB', label: 'تباين البث', min: 0, max: 1, step: 0.01, format: 'percent' },
        { key: 'extraC', label: 'صبغة التدرج', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
    case 'rainfall':
      return [
        { key: 'extraA', label: 'كثافة المطر', min: 0, max: 1, step: 0.01, format: 'percent' },
      ];
  }
}

function slug(category: EffectCategoryId, key: string): string {
  return `${category}-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

function build(category: EffectCategoryId, seeds: SeedEffect[]): EffectDefinition[] {
  return seeds.map((s) => {
    const defaults: EffectParams = {
      intensity: s.intensity ?? 0.78,
      opacity: s.opacity ?? 1,
      colorA: s.colorA ?? '#38bdf8',
      colorB: s.colorB ?? '#818cf8',
      size: s.size ?? 0.75,
      speed: s.speed ?? 1.0,
      posX: s.posX ?? 0,
      posY: s.posY ?? 0,
      rotation: s.rotation ?? 0,
      animation: s.animation ?? 'static',
      extraA: s.extraA ?? 0.45,
      extraB: s.extraB ?? 0.55,
      extraC: s.extraC ?? 0.35,
      extraD: s.extraD,
      extraE: s.extraE,
      variant: s.variant ?? 0,
    };

    const supportsColors = ![
      'radial_blur',
      'directional_blur',
      'gaussian_bokeh',
      'tilt_shift',
      'shake_impact',
      'wave_warp',
      'rainfall',
    ].includes(s.shader);

    const supportsPosition = [
      'neon_glow',
      'starburst',
      'cosmic_plasma',
      'starfield_vortex',
      'fire_energy',
      'lightning_arc',
      'shockwave',
      'transform_3d',
      'fisheye_sphere',
      'kaleido_prism',
      'radial_blur',
      'tilt_shift',
      'wave_warp',
      'transition_fx',
      'mask_key',
      'football_spotlight',
      'football_floodlight',
      'football_impact',
    ].includes(s.shader);

    const supportsRotation = ![
      'color_grade',
      'duotone_lut',
      'chroma_key',
      'football_pitch',
      'gaussian_bokeh',
      'rainfall',
    ].includes(s.shader);

    return {
      id: slug(category, s.key),
      name: s.name,
      category,
      description: s.desc,
      shader: s.shader,
      tags: s.tags ?? [category, s.key.toLowerCase(), s.name],
      compatible: s.compatible ?? 'both',
      defaults,
      supportsColors,
      supportsPosition,
      supportsRotation,
      supportsAnimation: true,
      extraParams: extraLabelsForShader(s.shader),
    };
  });
}

// 1. نيون وتوهج (22 تأثير)
const NEON_GLOW = build('neon-glow', [
  { key: 'Electric Halo', name: 'هالة كهربائية', desc: 'حلقة توهج مزدوجة اللون تحيط بالمناطق الساطعة.', shader: 'neon_glow', colorA: '#38bdf8', colorB: '#6366f1', intensity: 0.85, size: 0.85, variant: 1, animation: 'pulse' },
  { key: 'Cyan Pulse Rim', name: 'حافة سماوية نابضة', desc: 'توهج سماوي كهربائي حاد مثالي للمونتاج الليلي.', shader: 'neon_glow', colorA: '#06b6d4', colorB: '#22d3ee', intensity: 0.9, size: 0.7, extraA: 0.35, extraB: 0.8, variant: 0 },
  { key: 'Magenta Aura', name: 'هالة أرجوانية', desc: 'توهج أرجواني مخملي غني بتلاشي ناعم.', shader: 'neon_glow', colorA: '#ec4899', colorB: '#a855f7', intensity: 0.82, size: 0.9, extraA: 0.4, extraB: 0.75, variant: 1 },
  { key: 'Solar Bloom', name: 'توهج شمسي', desc: 'إشراقة ذهبية دافئة تغمر الإضاءات العالية.', shader: 'neon_glow', colorA: '#f59e0b', colorB: '#fde047', intensity: 0.8, size: 1.0, extraA: 0.5, extraB: 0.55, variant: 0 },
  { key: 'Edge Neon Tracer', name: 'راسم حواف نيون', desc: 'تتبع فوري للحواف بخطوط نيون مضيئة.', shader: 'edge_neon', colorA: '#22d3ee', colorB: '#f472b6', intensity: 0.92, size: 0.55, extraA: 0.25, extraB: 0.65 },
  { key: 'Laser Grid Glow', name: 'شبكة ليزر متوهجة', desc: 'شبكة نيون منظورية تعلو الخطوط الساطعة.', shader: 'neon_glow', colorA: '#3b82f6', colorB: '#06b6d4', intensity: 0.8, size: 0.65, extraC: 0.6, variant: 2 },
  { key: 'Dual-Tone Halo', name: 'هالة ثنائية اللون', desc: 'حلقة محيطية تجمع الدافئ والبارد حول المركز.', shader: 'neon_glow', colorA: '#fb7185', colorB: '#38bdf8', intensity: 0.88, size: 0.9, variant: 1 },
  { key: 'Soft Dream Bloom', name: 'توهج حالم ناعم', desc: 'ضبابية مضيئة ناعمة مناسبة للبورتريه.', shader: 'neon_glow', colorA: '#e0e7ff', colorB: '#c4b5fd', intensity: 0.72, size: 1.25, extraA: 0.2, extraB: 0.3 },
  { key: 'Prism Outline', name: 'محيط منشوري', desc: 'تحديد حواف نيون متعدد الألوان عالي التباين.', shader: 'edge_neon', colorA: '#38bdf8', colorB: '#fbbf24', intensity: 0.9, size: 0.7, extraA: 0.2, extraB: 0.85 },
  { key: 'Ultraviolet Wash', name: 'غسيل فوق بنفسجي', desc: 'توهج بنفسجي عميق يغمر الدرجات المتوسطة.', shader: 'neon_glow', colorA: '#8b5cf6', colorB: '#ec4899', intensity: 0.85, size: 1.1, extraA: 0.28, extraB: 0.9 },
  { key: 'Golden Crown Glow', name: 'توهج التاج الذهبي', desc: 'هالة كهرمانية دافئة تسطع أعلى مركز الإطار.', shader: 'neon_glow', colorA: '#fbbf24', colorB: '#f97316', intensity: 0.86, size: 0.8, posY: 0.12, variant: 1 },
  { key: 'Emerald Outline', name: 'محيط زمردي', desc: 'تتبع حواف زمردي حاد مثالي لقص اللاعبين.', shader: 'edge_neon', colorA: '#10b981', colorB: '#34d399', intensity: 0.95, size: 0.5, extraA: 0.22, extraB: 0.78 },
  { key: 'Starburst Glint', name: 'لمعة نجمية', desc: 'انفجار ضوئي متعدد الأشعة يلمع فوق النقاط الساطعة.', shader: 'starburst', colorA: '#ffffff', colorB: '#38bdf8', intensity: 0.88, size: 0.85, extraC: 0.5 },
  { key: 'Diamond Sparkle', name: 'بريق ماسي', desc: 'نجمة عدسة رباعية حادة تلمع فوق الإضاءة.', shader: 'starburst', colorA: '#fef08a', colorB: '#f472b6', intensity: 0.8, size: 0.65, extraB: 0.9, extraC: 0.05 },
  { key: 'Crimson Edge', name: 'حافة قرمزية', desc: 'تحديد حواف أحمر قوي أمام الظلال الداكنة.', shader: 'edge_neon', colorA: '#ef4444', colorB: '#f97316', intensity: 0.92, size: 0.6, extraA: 0.24, extraB: 0.82 },
  { key: 'Acid Halo', name: 'هالة ليمونية', desc: 'حلقة نيون ليمونية كهربائية بلمعة قوية.', shader: 'neon_glow', colorA: '#84cc16', colorB: '#22d3ee', intensity: 0.9, size: 0.78, variant: 1 },
  { key: 'Phosphor Bloom', name: 'توهج فوسفوري', desc: 'إشراقة فوسفورية كلاسيكية فوق مناطق الضوء.', shader: 'neon_glow', colorA: '#4ade80', colorB: '#2dd4bf', intensity: 0.76, size: 0.95, extraA: 0.35, extraB: 0.72 },
  { key: 'Hyper Grid', name: 'شبكة هايبر', desc: 'خطوط شبكة متوهجة دقيقة مع لمعان متحرك.', shader: 'neon_glow', colorA: '#ec4899', colorB: '#22d3ee', intensity: 0.78, size: 0.6, rotation: 22, extraC: 0.85, variant: 2 },
  { key: 'Warm Halation', name: 'هالة فيلم دافئة', desc: 'توهج فيلمي أحمر برتقالي خفيف حول الحواف الساطعة.', shader: 'neon_glow', colorA: '#f97316', colorB: '#dc2626', intensity: 0.68, size: 1.05, extraA: 0.58, extraB: 0.75 },
  { key: 'Indigo Aura', name: 'هالة نيلية', desc: 'توهج نيلي كهربائي عميق مع حافة ناعمة.', shader: 'neon_glow', colorA: '#6366f1', colorB: '#3b82f6', intensity: 0.82, size: 0.92, variant: 1 },
  { key: 'Sunburst Flare', name: 'وهج شمسي مشع', desc: 'أشعة ضوئية مشعة تنطلق من نقطة التركيز.', shader: 'starburst', colorA: '#fde68a', colorB: '#fb923c', intensity: 0.82, size: 1.05, extraC: 0.85 },
  { key: 'Silver Rim Outline', name: 'حافة فضية', desc: 'تحديد خطوط كروم فضي بسيط وأنيق.', shader: 'edge_neon', colorA: '#f8fafc', colorB: '#94a3b8', intensity: 0.85, size: 0.45, extraA: 0.3, extraB: 0.7 },
]);

// 2. كوني وبلازما (22 تأثير)
const COSMIC_PLASMA = build('cosmic-plasma', [
  { key: 'Aurora Ribbon', name: 'شريط الشفق', desc: 'ستارة شفق قطبي منسابة تتموج عبر الإطار.', shader: 'cosmic_plasma', colorA: '#34d399', colorB: '#38bdf8', intensity: 0.82, size: 0.9, variant: 0, animation: 'wave' },
  { key: 'Violet Aurora', name: 'شفق بنفسجي', desc: 'موجة شفق حريرية بالبنفسجي والسماوي.', shader: 'cosmic_plasma', colorA: '#a78bfa', colorB: '#22d3ee', intensity: 0.84, size: 0.85, rotation: -12, variant: 0 },
  { key: 'Nebula Drift', name: 'انجراف السديم', desc: 'سحب سديمية فضائية بطيئة تمتزج بسلاسة.', shader: 'cosmic_plasma', colorA: '#ec4899', colorB: '#6366f1', intensity: 0.78, size: 1.05, variant: 1 },
  { key: 'Solar Plasma', name: 'بلازما شمسية', desc: 'أمواج بلازما سائلة مشحونة بطاقة كهرمانية.', shader: 'cosmic_plasma', colorA: '#f59e0b', colorB: '#ef4444', intensity: 0.76, size: 0.85, variant: 2 },
  { key: 'Liquid Chrome Plasma', name: 'بلازما كروم سائل', desc: 'موجات بلازما معدنية زرقاء فضية متداخلة.', shader: 'cosmic_plasma', colorA: '#e2e8f0', colorB: '#3b82f6', intensity: 0.72, size: 0.95, variant: 2 },
  { key: 'Deep Void Vortex', name: 'دوامة الفراغ العميق', desc: 'دوامة جاذبية دوّارة تسحب الإضاءة المحيطية.', shader: 'starfield_vortex', colorA: '#818cf8', colorB: '#06b6d4', intensity: 0.88, size: 0.95, variant: 1, animation: 'spin' },
  { key: 'Starfield Parallax', name: 'حقل نجوم متلألئ', desc: 'نجوم متلألئة متراكبة بسلاسة في الخلفية.', shader: 'starfield_vortex', colorA: '#f8fafc', colorB: '#93c5fd', intensity: 0.95, size: 0.75, extraB: 0.6, variant: 0 },
  { key: 'Golden Stardust', name: 'غبار النجوم الذهبي', desc: 'جزيئات كونية ذهبية متلألئة فوق الظلال.', shader: 'starfield_vortex', colorA: '#fde68a', colorB: '#fb923c', intensity: 0.92, size: 0.85, extraB: 0.75, variant: 0 },
  { key: 'Supernova Core', name: 'نواة سوبرنوفا', desc: 'نواة كونية متمددة مشعة محاطة بسديم.', shader: 'cosmic_plasma', colorA: '#fde047', colorB: '#a855f7', intensity: 0.88, size: 0.95, variant: 3 },
  { key: 'Quantum Ripples', name: 'تموجات كمومية', desc: 'أشرطة بلازما متداخلة بالسماوي والنعناعي.', shader: 'cosmic_plasma', colorA: '#2dd4bf', colorB: '#6366f1', intensity: 0.78, size: 0.7, variant: 2 },
  { key: 'Galaxy Swirl', name: 'دوامة المجرة', desc: 'أذرع مجرة حلزونية تدور وتضيء في المركز.', shader: 'starfield_vortex', colorA: '#f472b6', colorB: '#38bdf8', intensity: 0.86, size: 1.0, extraC: 0.7, variant: 1 },
  { key: 'Dark Matter Aura', name: 'هالة المادة المظلمة', desc: 'نواة طاقة نيلية داكنة تحيط بالعنصر.', shader: 'cosmic_plasma', colorA: '#4f46e5', colorB: '#0f172a', intensity: 0.9, size: 1.15, extraA: 0.2, variant: 3 },
  { key: 'Eclipse Ring', name: 'حلقة الكسوف', desc: 'إكليل كسوف كوكبي مضيء بأشعة متوهجة.', shader: 'starfield_vortex', colorA: '#fbbf24', colorB: '#f43f5e', intensity: 0.92, size: 0.85, extraA: 0.6, extraB: 0.8, variant: 2 },
  { key: 'Portal Horizon', name: 'أفق البوابة', desc: 'حلقة بوابة سماوية دوّارة بخطوط ضوئية شعاعية.', shader: 'starfield_vortex', colorA: '#22d3ee', colorB: '#818cf8', intensity: 0.9, size: 0.95, extraA: 0.45, extraB: 0.9, variant: 2 },
  { key: 'Astral Mist', name: 'ضباب نجمي', desc: 'غشاء ضباب كوني ناعم بالأزرق والوردي.', shader: 'cosmic_plasma', colorA: '#5eead4', colorB: '#f9a8d4', intensity: 0.68, size: 1.2, extraA: 0.1, variant: 1 },
  { key: 'Crimson Nebula', name: 'سديم قرمزي', desc: 'طبقة سحب كونية قرمزية وبنفسجية عميقة.', shader: 'cosmic_plasma', colorA: '#f43f5e', colorB: '#7c3aed', intensity: 0.8, size: 0.9, variant: 1 },
  { key: 'Emerald Plasma', name: 'بلازما زمردية', desc: 'بلازما سائلة خضراء عالية التباين.', shader: 'cosmic_plasma', colorA: '#10b981', colorB: '#06b6d4', intensity: 0.76, size: 0.75, variant: 2 },
  { key: 'Comet Sparkle', name: 'بريق المذنّب', desc: 'نجوم باردة كثيفة متلألئة بحركة عميقة.', shader: 'starfield_vortex', colorA: '#67e8f9', colorB: '#c084fc', intensity: 0.92, size: 0.95, extraB: 0.88, variant: 0 },
  { key: 'Neutron Pulse', name: 'نبض نيوتروني', desc: 'هالة نواة نابضة عالية الطاقة بخيوط مضيئة.', shader: 'cosmic_plasma', colorA: '#38bdf8', colorB: '#f8fafc', intensity: 0.86, size: 0.8, variant: 3, animation: 'pulse' },
  { key: 'Horizon Rift', name: 'صدع الأفق', desc: 'شق شفق قطبي مائل يقطع المشهد بوهج دافئ.', shader: 'cosmic_plasma', colorA: '#fb7185', colorB: '#fbbf24', intensity: 0.84, size: 0.72, rotation: 30, variant: 0 },
  { key: 'Cyber Vortex', name: 'دوامة سايبر', desc: 'حلزون طاقة ملتف بالأرجواني والأزرق.', shader: 'starfield_vortex', colorA: '#ec4899', colorB: '#3b82f6', intensity: 0.85, size: 0.85, extraC: 0.95, variant: 1 },
  { key: 'Halo Eclipse', name: 'هالة الكسوف', desc: 'حلقة مدارية بيضاء ثلجية تطوق المركز.', shader: 'starfield_vortex', colorA: '#e2e8f0', colorB: '#38bdf8', intensity: 0.88, size: 0.95, extraA: 0.85, extraB: 0.2, variant: 2 },
]);

// 3. نار وطاقة (22 تأثير)
const FIRE_ENERGY = build('fire-energy', [
  { key: 'Inferno Flare', name: 'لهب الجحيم', desc: 'ألسنة لهب كهرمانية مشتعلة تتصاعد أسفل الإطار.', shader: 'fire_energy', colorA: '#fde047', colorB: '#dc2626', intensity: 0.9, size: 0.95, extraA: 0.8, variant: 0 },
  { key: 'Blue Plasma Fire', name: 'نار البلازما الزرقاء', desc: 'لهب بلازما أزرق وسماوي عالي الحرارة.', shader: 'fire_energy', colorA: '#67e8f9', colorB: '#2563eb', intensity: 0.88, size: 0.9, extraA: 0.75, variant: 0 },
  { key: 'Purple Witchfire', name: 'نار بنفسجية', desc: 'حجاب لهب بنفسجي وأرجواني غامض ومتصاعد.', shader: 'fire_energy', colorA: '#f0abfc', colorB: '#7e22ce', intensity: 0.86, size: 0.9, variant: 0 },
  { key: 'Embers Drift', name: 'جمر متطاير', desc: 'جمرات برتقالية متوهجة تصعد باستمرار.', shader: 'fire_energy', colorA: '#fdba74', colorB: '#ea580c', intensity: 0.95, size: 0.85, extraB: 0.7, variant: 1 },
  { key: 'Gold Spark Storm', name: 'عاصفة شرر ذهبية', desc: 'شرر ذهبي كثيف ينجرف قطرياً عبر اللقطة.', shader: 'fire_energy', colorA: '#fef08a', colorB: '#f59e0b', intensity: 0.95, size: 0.95, extraB: 0.85, rotation: 18, variant: 1 },
  { key: 'Lava Vein Glow', name: 'عروق الحمم', desc: 'شقوق حمم منصهرة متوهجة فوق الصورة.', shader: 'fire_energy', colorA: '#fb923c', colorB: '#b91c1c', intensity: 0.82, size: 0.8, extraA: 0.65, variant: 2 },
  { key: 'Lightning Bolt Arc', name: 'قوس صاعقة برق', desc: 'شرارات برق متفرعة عالية الجهد تومض ديناميكياً.', shader: 'lightning_arc', colorA: '#67e8f9', colorB: '#3b82f6', intensity: 0.95, size: 0.7, extraB: 0.55, extraC: 0.65 },
  { key: 'Gold Thunder Arc', name: 'رعد ذهبي', desc: 'ضربة برق ذهبية دافئة تقطع المشهد قطرياً.', shader: 'lightning_arc', colorA: '#fde047', colorB: '#f97316', intensity: 0.92, size: 0.75, rotation: -24, extraB: 0.45 },
  { key: 'Violet Static', name: 'شحنات بنفسجية', desc: 'أقواس كهربائية بنفسجية متقطعة وحيوية.', shader: 'lightning_arc', colorA: '#e879f9', colorB: '#7c3aed', intensity: 0.9, size: 0.8, extraC: 0.85 },
  { key: 'Crimson Strike', name: 'ضربة قرمزية', desc: 'صواعق حمراء قوية تخترق وسط الإطار.', shader: 'lightning_arc', colorA: '#fca5a5', colorB: '#dc2626', intensity: 0.94, size: 0.72, rotation: 14 },
  { key: 'Shockwave Ring', name: 'حلقة موجة الصدمة', desc: 'موجة صدمة انكسارية متمددة بتوهج منشوري.', shader: 'shockwave', colorA: '#38bdf8', colorB: '#818cf8', intensity: 0.88, size: 0.85, extraB: 0.75, extraC: 0.6 },
  { key: 'Solar Shockwave', name: 'موجة صدمة شمسية', desc: 'حلقة انفجار ذهبية تشوّه الضوء من المركز.', shader: 'shockwave', colorA: '#fde047', colorB: '#f97316', intensity: 0.9, size: 0.9, extraB: 0.9, extraC: 0.4 },
  { key: 'Heat Mirage', name: 'سراب حراري', desc: 'تشوه حراري صاعد ناعم مع وميض دافئ.', shader: 'fire_energy', colorA: '#fb923c', colorB: '#f59e0b', intensity: 0.62, size: 0.8, extraC: 0.95, variant: 0 },
  { key: 'Kinetic Core', name: 'نواة حركية', desc: 'انفجار طاقة أبيض مزرق مركّز في المنتصف.', shader: 'fire_energy', colorA: '#e0f2fe', colorB: '#0284c7', intensity: 0.86, size: 0.85, extraA: 0.9, variant: 2 },
  { key: 'Phoenix Wash', name: 'وهج العنقاء', desc: 'هالة كهرمانية نارية تغمر كامل الإطار.', shader: 'fire_energy', colorA: '#fbbf24', colorB: '#ef4444', intensity: 0.82, size: 1.3, extraA: 0.6, variant: 0 },
  { key: 'Ion Sparks', name: 'شرر أيوني', desc: 'جزيئات طاقة فيروزية باردة تتصاعد بسلاسة.', shader: 'fire_energy', colorA: '#5eead4', colorB: '#06b6d4', intensity: 0.92, size: 0.75, extraB: 0.78, variant: 1 },
  { key: 'Emerald Flame', name: 'لهب زمردي', desc: 'نار خضراء زاهية تتصاعد من أسفل الإطار.', shader: 'fire_energy', colorA: '#86efac', colorB: '#15803d', intensity: 0.85, size: 0.92, variant: 0 },
  { key: 'Pulse Wave', name: 'موجة نبض', desc: 'حلقة انكسار ثابتة ومركّزة حول العنصر.', shader: 'shockwave', colorA: '#f472b6', colorB: '#38bdf8', intensity: 0.84, size: 0.75, extraA: 0.9, extraB: 0.85 },
  { key: 'Overdrive Core', name: 'نواة الطاقة القصوى', desc: 'نواة منصهرة قرمزية عالية التباين تشع للخارج.', shader: 'fire_energy', colorA: '#fef08a', colorB: '#991b1b', intensity: 0.9, size: 1.0, extraA: 0.85, variant: 2 },
  { key: 'Twin Voltage', name: 'جهد مزدوج', desc: 'أقواس كهربائية أفقية متوازية تومض مع الإيقاع.', shader: 'lightning_arc', colorA: '#ffffff', colorB: '#38bdf8', intensity: 0.88, size: 0.6, extraB: 0.8, animation: 'flicker' },
  { key: 'Ember Horizon', name: 'أفق الجمر', desc: 'توهج رماد قرمزي دافئ يجتاح المشهد صعوداً.', shader: 'fire_energy', colorA: '#f87171', colorB: '#991b1b', intensity: 0.9, size: 1.05, extraB: 0.6, variant: 1 },
  { key: 'Blast Ripple', name: 'موجة انفجار', desc: 'حلقة صدمة سريعة متزامنة مع لحظات الإيقاع.', shader: 'shockwave', colorA: '#ffffff', colorB: '#22d3ee', intensity: 0.92, size: 0.8, speed: 1.8, extraC: 0.9, animation: 'beat' },
]);

// 4. RGB وجليتش (22 تأثير)
const RGB_GLITCH = build('rgb-glitch', [
  { key: 'Chromatic Split', name: 'انفصال RGB لوني', desc: 'فصل أفقي نقي لقنوات الأحمر والأزرق.', shader: 'rgb_glitch', colorA: '#22d3ee', colorB: '#f43f5e', intensity: 0.75, size: 0.65, variant: 0 },
  { key: 'Digital Tear', name: 'تمزق رقمي', desc: 'إزاحة شرائح أفقية عشوائية مع حواف RGB حادة.', shader: 'rgb_glitch', colorA: '#06b6d4', colorB: '#ec4899', intensity: 0.85, size: 0.75, extraA: 0.55, extraB: 0.65, variant: 1 },
  { key: 'Chromatic Zoom', name: 'زوم لوني RGB', desc: 'انفصال RGB شعاعي يتزايد نحو الأطراف.', shader: 'rgb_glitch', colorA: '#38bdf8', colorB: '#f43f5e', intensity: 0.82, size: 0.7, variant: 2 },
  { key: 'VHS Tracking', name: 'تتبع VHS', desc: 'شريط تتبع كلاسيكي مع نزيف لوني وتشويش.', shader: 'crt_vhs', colorA: '#a78bfa', colorB: '#38bdf8', intensity: 0.8, size: 0.7, extraA: 0.55, extraB: 0.55 },
  { key: 'Scanline CRT', name: 'خطوط مسح CRT', desc: 'خطوط شاشة CRT قديمة مع انحراف لوني خفيف.', shader: 'crt_vhs', colorA: '#38bdf8', colorB: '#0f172a', intensity: 0.72, size: 0.45, extraA: 0.2, extraB: 0.88, extraC: 0.75 },
  { key: 'Tape Flutter', name: 'اهتزاز شريط قديم', desc: 'انجراف لوني وتحبب شبيه بكاميرات الفيديو القديمة.', shader: 'crt_vhs', colorA: '#fbbf24', colorB: '#ef4444', intensity: 0.85, size: 0.8, extraA: 0.9, extraB: 0.4 },
  { key: 'Data Corrupt', name: 'تلف البيانات', desc: 'كتل فسيفساء رقمية تقفز مع الزمن.', shader: 'pixel_sort', colorA: '#22d3ee', colorB: '#f472b6', intensity: 0.88, size: 0.85, extraA: 0.55, extraB: 0.5, variant: 0 },
  { key: 'Macro Block', name: 'كتل بكسل كبيرة', desc: 'انفجارات بكسل رقمية ممتزجة بالصورة الأصلية.', shader: 'pixel_sort', colorA: '#818cf8', colorB: '#10b981', intensity: 0.92, size: 1.2, extraA: 0.4, extraB: 0.3, variant: 0 },
  { key: 'Halftone Glitch', name: 'جليتش نقاط الطباعة', desc: 'شبكة نقاط كوميكس فنية فوق الإطار.', shader: 'pixel_sort', colorA: '#f472b6', colorB: '#0f172a', intensity: 0.8, size: 0.9, extraB: 0.4, variant: 1 },
  { key: 'Pixel Sort Wave', name: 'موجة فرز البكسل', desc: 'تمدد اتجاهي للبكسلات حسب السطوع.', shader: 'pixel_sort', colorA: '#38bdf8', colorB: '#f8fafc', intensity: 0.82, size: 0.85, extraA: 0.45, variant: 2 },
  { key: 'Vertical Sort', name: 'فرز بكسل عمودي', desc: 'تسييل عمودي للبكسلات وفق الإضاءة.', shader: 'pixel_sort', colorA: '#fde047', colorB: '#ef4444', intensity: 0.85, size: 0.9, rotation: 90, extraA: 0.5, variant: 2 },
  { key: 'Strobe Split', name: 'انفصال وميضي', desc: 'فصل شرائح RGB وامض وعالي التأثير.', shader: 'rgb_glitch', colorA: '#f43f5e', colorB: '#22d3ee', intensity: 0.95, size: 0.9, extraA: 0.72, extraC: 0.65, variant: 1, animation: 'flicker' },
  { key: 'Diagonal RGB', name: 'RGB قطري', desc: 'إزاحة لونية بزاوية 45 درجة عبر الحواف.', shader: 'rgb_glitch', colorA: '#a78bfa', colorB: '#34d399', intensity: 0.8, size: 0.72, rotation: 45, variant: 0 },
  { key: 'Signal Drop', name: 'انقطاع الإشارة', desc: 'تمزقات شرائح دقيقة تحاكي فقدان البث.', shader: 'rgb_glitch', colorA: '#f8fafc', colorB: '#38bdf8', intensity: 0.9, size: 0.8, extraA: 0.65, extraB: 0.92, variant: 1 },
  { key: 'Phosphor Shift', name: 'إزاحة فوسفورية', desc: 'نزيف أخضر وأرجواني ناعم فوق المشاهد الساطعة.', shader: 'rgb_glitch', colorA: '#4ade80', colorB: '#e879f9', intensity: 0.72, size: 0.6, extraC: 0.5, variant: 0 },
  { key: 'Matrix Slices', name: 'شرائح ماتريكس', desc: 'تمزقات أفقية حادة بلون زمردي رقمي.', shader: 'rgb_glitch', colorA: '#22c55e', colorB: '#052e16', intensity: 0.86, size: 0.78, extraA: 0.6, extraC: 0.85, variant: 1 },
  { key: 'Print Dots', name: 'نقاط طباعة', desc: 'ملمس نقاط أحادي اللون دقيق بأسلوب المجلات.', shader: 'pixel_sort', colorA: '#f8fafc', colorB: '#111827', intensity: 0.75, size: 0.45, extraB: 0.15, variant: 1 },
  { key: 'Broadcast Fault', name: 'عطل البث', desc: 'شريط VHS ثقيل مع إزاحة قوية للأحمر والأزرق.', shader: 'crt_vhs', colorA: '#ef4444', colorB: '#3b82f6', intensity: 0.95, size: 0.95, extraA: 0.75, extraB: 0.7 },
  { key: 'Prism Radial RGB', name: 'انحراف منشوري RGB', desc: 'انحراف لوني واسع ينحني حول الحواف.', shader: 'rgb_glitch', colorA: '#fbbf24', colorB: '#818cf8', intensity: 0.92, size: 0.95, variant: 2 },
  { key: 'Mosaic Pulse', name: 'نبض الفسيفساء', desc: 'بريق كتل رقمية متزامن مع الإيقاع.', shader: 'pixel_sort', colorA: '#38bdf8', colorB: '#a855f7', intensity: 0.82, size: 0.95, extraA: 0.65, variant: 0, animation: 'beat' },
  { key: 'Interlace Tear', name: 'تمزق متداخل', desc: 'جليتش خطوط مسح سريعة عبر المناطق المضيئة.', shader: 'rgb_glitch', colorA: '#ffffff', colorB: '#64748b', intensity: 0.78, size: 0.55, extraA: 0.45, extraB: 0.98, variant: 1 },
  { key: 'Color Drift', name: 'انجراف لوني', desc: 'فصل RGB بطيء وحالم يتنفس بموجة ناعمة.', shader: 'rgb_glitch', colorA: '#fb7185', colorB: '#38bdf8', intensity: 0.68, size: 0.6, variant: 0, animation: 'wave' },
]);

// 5. تأثيرات 3D (22 تأثير)
const THREE_D_EFFECTS = build('3d-effects', [
  { key: 'Perspective Tilt', name: 'إمالة منظورية 3D', desc: 'إمالة بطاقة ثلاثية الأبعاد مع لمعان خفيف.', shader: 'transform_3d', colorA: '#38bdf8', colorB: '#0f172a', intensity: 0.82, size: 0.8, extraA: 0.72, extraB: 0.32, extraC: 0.65, variant: 0 },
  { key: '3D Card Flip', name: 'قلب بطاقة 3D', desc: 'دوران سلس للبطاقة حول المحور العمودي.', shader: 'transform_3d', colorA: '#a78bfa', colorB: '#111827', intensity: 0.9, size: 0.75, speed: 0.9, extraC: 0.75, variant: 2 },
  { key: 'Isometric Float', name: 'طفو أيزومتري', desc: 'مستوى 3D عائم يتمايل بلطف في الفراغ.', shader: 'transform_3d', colorA: '#60a5fa', colorB: '#0f172a', intensity: 0.85, size: 0.78, extraA: 0.5, extraB: 0.5, extraC: 0.8, variant: 1 },
  { key: 'Left Swing Plane', name: 'إطار مائل يساراً', desc: 'تأطير منظوري درامي مائل نحو اليسار.', shader: 'transform_3d', colorA: '#22d3ee', colorB: '#090a0d', intensity: 0.92, size: 0.82, extraA: 0.12, extraB: 0.48, variant: 0 },
  { key: 'Right Swing Plane', name: 'إطار مائل يميناً', desc: 'تأطير منظوري درامي مائل نحو اليمين.', shader: 'transform_3d', colorA: '#f472b6', colorB: '#090a0d', intensity: 0.92, size: 0.82, extraA: 0.88, extraB: 0.48, variant: 0 },
  { key: 'Low Angle Tilt', name: 'زاوية منخفضة', desc: 'ميلان كاميرا 3D للأعلى لإبراز الهيبة والعمق.', shader: 'transform_3d', colorA: '#fbbf24', colorB: '#0f172a', intensity: 0.88, size: 0.82, extraA: 0.5, extraB: 0.15, variant: 0 },
  { key: 'Top Down Lean', name: 'زاوية علوية', desc: 'إسقاط إمالة علوية حادة بأسلوب تحريري.', shader: 'transform_3d', colorA: '#94a3b8', colorB: '#090a0d', intensity: 0.88, size: 0.82, extraA: 0.5, extraB: 0.85, variant: 0 },
  { key: 'Fisheye Lens', name: 'عدسة عين السمكة', desc: 'تشويه عدسة واسعة محدّب مع تظليل الأطراف.', shader: 'fisheye_sphere', colorA: '#ffffff', colorB: '#000000', intensity: 0.88, size: 0.9, extraA: 0.92, extraC: 0.55, variant: 0 },
  { key: 'Pinch Warp', name: 'انضغاط بصري', desc: 'سحب عدسة مقعّر يتجه نحو المركز.', shader: 'fisheye_sphere', colorA: '#ffffff', colorB: '#000000', intensity: 0.85, size: 0.85, extraA: 0.08, extraC: 0.4, variant: 0 },
  { key: 'Sphere Bulge', name: 'انتفاخ كروي', desc: 'تكبير زجاجي كروي ناعم في منتصف الصورة.', shader: 'fisheye_sphere', colorA: '#ffffff', colorB: '#000000', intensity: 0.92, size: 0.85, extraA: 0.82, extraC: 0.72, variant: 1 },
  { key: 'Tunnel Perspective', name: 'نفق منظور 3D', desc: 'نفق ثلاثي الأبعاد لا نهائي يندفع للأمام.', shader: 'fisheye_sphere', colorA: '#38bdf8', colorB: '#0f172a', intensity: 0.9, size: 0.8, speed: 0.85, extraB: 0.5, extraC: 0.65, variant: 2 },
  { key: 'Mirror Fold X', name: 'مرآة أفقية', desc: 'انعكاس مرآوي أفقي متماثل من المنتصف.', shader: 'kaleido_prism', colorA: '#38bdf8', colorB: '#818cf8', intensity: 1.0, size: 0.8, variant: 1 },
  { key: 'Quad Mirror 3D', name: 'مرآة رباعية 3D', desc: 'انعكاس مكعب مرآوي من أربعة أرباع.', shader: 'kaleido_prism', colorA: '#22d3ee', colorB: '#f472b6', intensity: 1.0, size: 0.8, extraC: 0.25, variant: 2 },
  { key: 'Kaleido 6-Way', name: 'كاليدوسكوب سداسي', desc: 'منشور كاليدوسكوب سداسي دوّار.', shader: 'kaleido_prism', colorA: '#38bdf8', colorB: '#a78bfa', intensity: 0.95, size: 0.8, extraA: 0.4, extraC: 0.45, variant: 0 },
  { key: 'Kaleido 10-Way', name: 'كاليدوسكوب عشري', desc: 'كاليدوسكوب هندسي كثيف بعشر شرائح ماسية.', shader: 'kaleido_prism', colorA: '#f59e0b', colorB: '#ec4899', intensity: 0.95, size: 0.85, extraA: 0.82, extraC: 0.6, variant: 0 },
  { key: 'Hologram Sheet', name: 'لوحة هولوجرام', desc: 'إطار عرض هولوجرام عائم بلمعان سماوي.', shader: 'transform_3d', colorA: '#22d3ee', colorB: '#0c4a6e', intensity: 0.84, size: 0.74, extraA: 0.68, extraB: 0.38, extraC: 1.0, variant: 1 },
  { key: 'Tilted Horizon', name: 'أفق مائل', desc: 'إطار عائم بزاوية ديناميكية ومنظور واضح.', shader: 'transform_3d', colorA: '#f8fafc', colorB: '#0f172a', intensity: 0.85, size: 0.78, rotation: 16, extraA: 0.6, extraB: 0.4, variant: 0 },
  { key: 'Prism Extrude', name: 'بروز منشوري', desc: 'انعكاس بصري ثلاثي مع فصل RGB.', shader: 'kaleido_prism', colorA: '#67e8f9', colorB: '#f472b6', intensity: 0.92, size: 0.75, extraA: 0.12, extraC: 0.95, variant: 0 },
  { key: 'Orb Lens', name: 'عدسة بلورية', desc: 'فقاعة عدسة كريستالية منحنية تركز على الوسط.', shader: 'fisheye_sphere', colorA: '#ffffff', colorB: '#000000', intensity: 0.9, size: 1.15, extraA: 0.25, extraC: 0.85, variant: 1 },
  { key: 'Spiral Tunnel', name: 'نفق حلزوني', desc: 'ممر ثلاثي الأبعاد ملتف بتأثير ساحر.', shader: 'fisheye_sphere', colorA: '#a855f7', colorB: '#000000', intensity: 0.9, size: 0.85, extraB: 0.95, extraC: 0.8, variant: 2 },
  { key: 'Corner Pin Swing', name: 'إمالة زاوية حادة', desc: 'حركة منظور قطرية لطيفة لمقدمات الفيديو.', shader: 'transform_3d', colorA: '#fb923c', colorB: '#0f172a', intensity: 0.88, size: 0.76, rotation: -10, extraA: 0.22, extraB: 0.78, variant: 0 },
  { key: 'Glass Cube', name: 'مكعب زجاجي', desc: 'إطار مرآة رباعية مشطوف بحواف لونية.', shader: 'kaleido_prism', colorA: '#93c5fd', colorB: '#0f172a', intensity: 0.96, size: 0.72, extraC: 0.8, variant: 2 },
]);

// 6. تمويه وحركة (22 تأثير)
const BLUR_MOTION = build('blur-motion', [
  { key: 'Radial Zoom Blur', name: 'تمويه زوم شعاعي', desc: 'تمويه زوم سريع ينطلق من نقطة التركيز.', shader: 'radial_blur', intensity: 0.72, size: 0.75, variant: 0 },
  { key: 'Spin Blur', name: 'تمويه دوّار', desc: 'تمويه حركة دوراني يلتف حول المركز.', shader: 'radial_blur', intensity: 0.76, size: 0.7, variant: 1 },
  { key: 'Chromatic Zoom Blur', name: 'تمويه زوم لوني', desc: 'زوم شعاعي ممزوج بفصل لوني عند الحواف.', shader: 'radial_blur', intensity: 0.82, size: 0.85, extraC: 0.88, variant: 0 },
  { key: 'Directional Whip', name: 'سحب حركة أفقي', desc: 'خط تمويه حركة سريع باتجاه أفقي حاد.', shader: 'directional_blur', intensity: 0.82, size: 0.8, rotation: 0 },
  { key: 'Vertical Drop Blur', name: 'سقوط حركة عمودي', desc: 'أثر تمويه حركة سريع للأسفل أو الأعلى.', shader: 'directional_blur', intensity: 0.8, size: 0.85, rotation: 90 },
  { key: 'Diagonal Speed Blur', name: 'تمويه سرعة قطري', desc: 'خط سرعة بزاوية 35 درجة لمشاهد الأكشن.', shader: 'directional_blur', intensity: 0.78, size: 0.8, rotation: 35 },
  { key: 'Gaussian Softness', name: 'نعومة غاوسية', desc: 'تمويه عدسة غاوسي حريري متعدد المراحل.', shader: 'gaussian_bokeh', intensity: 0.68, size: 0.7, variant: 0 },
  { key: 'Dream Diffusion', name: 'انتشار حالم', desc: 'توهج تركيز ناعم ضبابي فوق مناطق الضوء.', shader: 'gaussian_bokeh', intensity: 0.6, size: 0.85, extraA: 0.92, variant: 0 },
  { key: 'Lens Bokeh', name: 'بوكيه العدسة', desc: 'دوائر بوكيه تبرز النقاط الساطعة في الخلفية.', shader: 'gaussian_bokeh', intensity: 0.78, size: 0.85, extraB: 0.88, variant: 1 },
  { key: 'Creamy Bokeh', name: 'بوكيه كريمي', desc: 'عزل عمق ميدان قوي مع توهج ناعم وفخم.', shader: 'gaussian_bokeh', intensity: 0.92, size: 1.0, extraB: 0.65, variant: 1 },
  { key: 'Tilt-Shift Focus', name: 'تركيز مائل أفقي', desc: 'شريط تركيز أفقي انتقائي مع تعزيز الألوان.', shader: 'tilt_shift', intensity: 0.85, size: 0.45, extraA: 0.65, extraB: 0.72, variant: 0 },
  { key: 'Vertical Tilt-Shift', name: 'تركيز مائل عمودي', desc: 'ممر حاد عمودي مثالي لصور البورتريه.', shader: 'tilt_shift', intensity: 0.85, size: 0.42, rotation: 90, extraA: 0.5, extraB: 0.75, variant: 0 },
  { key: 'Iris Focus', name: 'تركيز دائري', desc: 'بقعة تركيز دائرية حادة محاطة بتمويه شعاعي.', shader: 'tilt_shift', intensity: 0.86, size: 0.48, extraA: 0.45, extraB: 0.78, variant: 1 },
  { key: 'Diagonal Rack', name: 'تركيز قطري', desc: 'مستوى تركيز تحريري مائل يقطع الإطار.', shader: 'tilt_shift', intensity: 0.82, size: 0.45, rotation: -32, extraA: 0.35, extraB: 0.7, variant: 0 },
  { key: 'Shutter Drag', name: 'جر الغالق', desc: 'تمويه تعريض طويل باتجاه واحد خلف الحركة.', shader: 'directional_blur', intensity: 0.9, size: 1.05, extraA: 1.0, rotation: 0 },
  { key: 'Center Sharp Zoom', name: 'زوم بمركز حاد', desc: 'تمويه سرعة نابض لطيف يرتكز على العنصر.', shader: 'radial_blur', intensity: 0.62, size: 0.65, extraA: 0.5, variant: 0, animation: 'pulse' },
  { key: 'Frost Glass', name: 'زجاج مصنفر', desc: 'تمويه زجاج ضبابي كثيف ينعم التفاصيل.', shader: 'gaussian_bokeh', intensity: 0.98, size: 1.25, variant: 0 },
  { key: 'Anamorphic Streak', name: 'خط أنامورفيك', desc: 'تمويه خطي سينمائي عريض عبر مصادر الضوء.', shader: 'directional_blur', intensity: 0.74, size: 1.15, rotation: 0, extraA: 0.5 },
  { key: 'Ghost Trail', name: 'أثر شبحي', desc: 'تمويه شعاعي صدوي ناعم بانجراف واسع.', shader: 'radial_blur', intensity: 0.84, size: 0.9, extraA: 0.85, variant: 0 },
  { key: 'Prism Spin Blur', name: 'تمويه دوّار منشوري', desc: 'دوران طاقي ممزوج بألوان RGB عند الحواف.', shader: 'radial_blur', intensity: 0.85, size: 0.8, extraC: 0.95, variant: 1 },
  { key: 'Double Soft Mist', name: 'ضباب سينمائي ناعم', desc: 'نعومة سينمائية خفيفة تخفف حدة الصورة الرقمية.', shader: 'gaussian_bokeh', intensity: 0.42, size: 0.55, extraA: 0.8, variant: 0 },
  { key: 'Portrait Halo Focus', name: 'تركيز هالة البورتريه', desc: 'تركيز دائري ناعم واسع يبرز الوجه.', shader: 'tilt_shift', intensity: 0.75, size: 0.6, extraA: 0.3, extraB: 0.65, variant: 1 },
]);

// 7. اهتزاز وتشويه (23 تأثير)
const SHAKE_DISTORTION = build('shake-distortion', [
  { key: 'Rainfall', name: 'هطول الأمطار', desc: 'قطرات مطر خفيفة وطبيعية تتساقط باستمرار فوق الصورة.', shader: 'rainfall', intensity: 0.9, opacity: 0.88, size: 0.85, speed: 1.0, extraA: 0.55, tags: ['rainfall', 'rain', 'drops', 'video star', 'هطول الأمطار', 'مطر', 'أمطار', 'قطرات'] },
  { key: 'Earthquake Shake', name: 'اهتزاز زلزالي', desc: 'اهتزاز كاميرا قوي متعدد الترددات مع عكس الحواف.', shader: 'shake_impact', intensity: 0.8, size: 0.75, speed: 1.2, extraA: 0.65, extraC: 0.4, variant: 0 },
  { key: 'Impact Punch', name: 'ضربة صدمة', desc: 'اهتزاز مع دفعة زوم مثالي للضربات والإيقاعات.', shader: 'shake_impact', intensity: 0.9, size: 0.8, speed: 1.6, extraA: 0.5, extraC: 0.8, variant: 1, animation: 'beat' },
  { key: 'Handheld Drift', name: 'اهتزاز يدوي ناعم', desc: 'تنفس كاميرا سينمائية محمولة باليد بشكل طبيعي.', shader: 'shake_impact', intensity: 0.35, size: 0.45, speed: 0.35, extraA: 0.35, variant: 0 },
  { key: 'Whip Shake', name: 'رجّة سريعة', desc: 'اهتزاز دوراني حاد وعالي السرعة.', shader: 'shake_impact', intensity: 0.85, size: 0.7, speed: 2.0, extraA: 1.0, extraC: 0.6, variant: 1 },
  { key: 'Wave Warp', name: 'تشوه موجي', desc: 'انحناء موجي سلس يجري عبر الصورة.', shader: 'wave_warp', intensity: 0.78, size: 0.7, extraA: 0.25, extraC: 0.35, variant: 0 },
  { key: 'Cross Ripple', name: 'تموج متقاطع', desc: 'تشوه جيبي متناغم على محورين.', shader: 'wave_warp', intensity: 0.75, size: 0.65, extraA: 0.9, extraC: 0.5, variant: 0 },
  { key: 'Water Ripple', name: 'تموج الماء', desc: 'حلقات سائلة متحدة المركز تتسع للخارج.', shader: 'wave_warp', intensity: 0.85, size: 0.75, extraB: 0.65, extraC: 0.55, variant: 1 },
  { key: 'Heat Wave', name: 'موجة حرارة', desc: 'تموج سراب صحراوي سريع ومتلألئ.', shader: 'wave_warp', intensity: 0.58, size: 0.45, extraA: 0.2, extraC: 0.92, variant: 0 },
  { key: 'Liquid Morph', name: 'انصهار سائل', desc: 'إزاحة عضوية سائلة تشبه الذوبان.', shader: 'wave_warp', intensity: 0.82, size: 0.8, extraC: 0.3, variant: 2 },
  { key: 'Turbid Flow', name: 'تيار مضطرب', desc: 'تشوه تيار مائي متدفق بدقة.', shader: 'wave_warp', intensity: 0.72, size: 0.68, extraC: 0.78, variant: 2 },
  { key: 'Glass Shatter', name: 'تحطم الزجاج', desc: 'ألواح زجاج متصدعة بشقوق مضيئة.', shader: 'glass_shatter', colorA: '#e0f2fe', colorB: '#38bdf8', intensity: 0.82, size: 0.8, extraA: 0.85 },
  { key: 'Crystal Crack', name: 'تشقق كريستالي', desc: 'شظايا فسيفساء صغيرة تكسر انكسار الصورة.', shader: 'glass_shatter', colorA: '#f8fafc', colorB: '#818cf8', intensity: 0.75, size: 0.45, extraA: 0.95 },
  { key: 'Ice Fracture', name: 'كسر الجليد', desc: 'ألواح جليدية كبيرة تتباعد ببريق بارد.', shader: 'glass_shatter', colorA: '#67e8f9', colorB: '#3b82f6', intensity: 0.88, size: 1.25, extraA: 0.7 },
  { key: 'Shock Jiggle', name: 'ارتجاج صدمة', desc: 'نبضة ارتجاج مرنة وسريعة بحافة RGB.', shader: 'shake_impact', intensity: 0.7, size: 0.65, speed: 2.4, extraC: 0.9, variant: 0 },
  { key: 'Subtle Bounce', name: 'ارتداد إيقاعي', desc: 'اهتزاز عمودي نابض متناغم مع الإيقاع.', shader: 'shake_impact', intensity: 0.55, size: 0.55, speed: 1.0, extraA: 0.15, variant: 1, animation: 'pulse' },
  { key: 'Pool Ring', name: 'حلقة المسبح', desc: 'موجة ماء واسعة وهادئة تتمدد نحو الأطراف.', shader: 'wave_warp', intensity: 0.7, size: 0.9, extraB: 0.9, extraC: 0.25, variant: 1 },
  { key: 'Melt Flow', name: 'ذوبان سريالي', desc: 'تشوه سائل قوي مثالي للانتقالات الإبداعية.', shader: 'wave_warp', intensity: 0.95, size: 1.15, extraC: 0.18, variant: 2 },
  { key: 'Diamond Shatter', name: 'تحطم ماسي', desc: 'كسر زجاجي حاد بفواصل ذهبية دافئة.', shader: 'glass_shatter', colorA: '#fde68a', colorB: '#f59e0b', intensity: 0.85, size: 0.7, extraA: 1.0 },
  { key: 'Vibration Blur', name: 'اهتزاز دقيق', desc: 'ارتجاف ميكروي عالي التردد.', shader: 'shake_impact', intensity: 0.48, size: 0.5, speed: 2.8, extraA: 0.2, extraC: 0.55, variant: 0 },
  { key: 'Sound Wave', name: 'موجة صوتية', desc: 'خطوط تموج أفقية متفاعلة كالموجات الصوتية.', shader: 'wave_warp', intensity: 0.65, size: 0.55, extraA: 0.0, extraC: 0.88, variant: 0 },
  { key: 'Echo Jolt', name: 'صدمة الصدى', desc: 'هزة صدمة لونية قوية تحرك حواف الإطار.', shader: 'shake_impact', intensity: 0.95, size: 0.92, speed: 1.5, extraC: 1.0, variant: 1 },
  { key: 'Oil Slick Ripple', name: 'تموج زيتي', desc: 'تموج سائل بطيء وناعم بلمعان هادئ.', shader: 'wave_warp', intensity: 0.68, size: 0.85, speed: 0.45, extraC: 0.45, variant: 2 },
]);

// 8. تدرج لوني سينمائي (22 تأثير)
const COLOR_GRADING = build('color-grading', [
  { key: 'Teal and Orange', name: 'فيروزي وبرتقالي', desc: 'تدرج سينمائي شهير بدفء غني للبشرة.', shader: 'color_grade', colorA: '#f59e0b', colorB: '#0ea5e9', intensity: 0.82, extraA: 0.65, extraB: 0.65, extraC: 0.3 },
  { key: 'Kodak 2383 Print', name: 'طباعة كوداك 2383', desc: 'منحنى ألوان فيلمي دافئ بظلال مخملية عميقة.', shader: 'color_grade', colorA: '#fbbf24', colorB: '#1e3a5f', intensity: 0.78, extraA: 0.58, extraB: 0.7, extraC: 0.42 },
  { key: 'Noir Contrast', name: 'تباين نوار', desc: 'أبيض وأسود سينمائي حاد وعالي التباين.', shader: 'color_grade', colorA: '#f8fafc', colorB: '#0f172a', intensity: 0.9, extraA: 0.0, extraB: 0.88, extraC: 0.55 },
  { key: 'Golden Hour', name: 'الساعة الذهبية', desc: 'دفء غروب مشرق يغمر الإضاءات بالكهرمان.', shader: 'color_grade', colorA: '#fb923c', colorB: '#451a03', intensity: 0.76, extraA: 0.68, extraB: 0.55, extraC: 0.25 },
  { key: 'Cold Steel', name: 'فولاذ بارد', desc: 'درجات زرقاء رمادية باردة بأسلوب الإثارة.', shader: 'color_grade', colorA: '#cbd5e1', colorB: '#1e293b', intensity: 0.82, extraA: 0.28, extraB: 0.68, extraC: 0.32 },
  { key: 'Bleach Bypass', name: 'تباين مبيّض', desc: 'مظهر خشن منخفض التشبع وعالي التباين.', shader: 'color_grade', colorA: '#e2e8f0', colorB: '#334155', intensity: 0.85, extraA: 0.22, extraB: 0.9, extraC: 0.5 },
  { key: 'Vintage 16mm', name: 'فيلم 16mm عتيق', desc: 'ألوان فيلمية باهتة دافئة مع تحبب وإطار داكن.', shader: 'color_grade', colorA: '#fde68a', colorB: '#44403c', intensity: 0.8, extraA: 0.42, extraB: 0.4, extraC: 0.75 },
  { key: 'Emerald Matrix', name: 'ماتريكس زمردي', desc: 'صبغة زمردية باردة شهيرة عبر الظلال.', shader: 'color_grade', colorA: '#86efac', colorB: '#064e3b', intensity: 0.82, extraA: 0.55, extraB: 0.68, extraC: 0.35 },
  { key: 'Velvet Sunset', name: 'غروب مخملي', desc: 'إضاءات وردية متوازنة مع ظلال نيلية عميقة.', shader: 'color_grade', colorA: '#fb7185', colorB: '#312e81', intensity: 0.8, extraA: 0.65, extraB: 0.6, extraC: 0.28 },
  { key: 'Crisp Broadcast', name: 'بث نقي', desc: 'تدرج نهاري واضح وحاد وعالي الصفاء.', shader: 'color_grade', colorA: '#ffffff', colorB: '#0f172a', intensity: 0.68, extraA: 0.68, extraB: 0.74, extraC: 0.1 },
  { key: 'Moody Shadows', name: 'ظلال درامية', desc: 'درجات رمادية داكنة بتباين متزن ومؤثر.', shader: 'color_grade', colorA: '#94a3b8', colorB: '#0b1120', intensity: 0.85, extraA: 0.38, extraB: 0.72, extraC: 0.55 },
  { key: 'Fuji Velvia', name: 'فوجي فيلفيا', desc: 'ألوان مشبعة وزاهية مثالية للمشاهد المفتوحة.', shader: 'color_grade', colorA: '#fef08a', colorB: '#1d4ed8', intensity: 0.78, extraA: 0.86, extraB: 0.7, extraC: 0.18 },
  { key: 'Cross Process', name: 'معالجة متقاطعة', desc: 'تحول لوني جريء بين الأصفر والسماوي.', shader: 'color_grade', colorA: '#fde047', colorB: '#0d9488', intensity: 0.82, extraA: 0.65, extraB: 0.75, extraC: 0.38 },
  { key: 'Night Street Blue', name: 'أزرق شوارع الليل', desc: 'تدرج ليلي سينمائي بالسماوي والبنفسجي.', shader: 'color_grade', colorA: '#38bdf8', colorB: '#312e81', intensity: 0.85, extraA: 0.62, extraB: 0.7, extraC: 0.38 },
  { key: 'Sepia Archive', name: 'أرشيف سيبيا', desc: 'طباعة بنية دافئة كلاسيكية بطابع أرشيفي.', shader: 'duotone_lut', colorA: '#f5d0a9', colorB: '#2b1b12', intensity: 0.92, extraA: 0.3, extraB: 0.6, extraC: 0.55 },
  { key: 'Matte Film', name: 'فيلم مطفي', desc: 'ظلال مرفوعة ناعمة ودفء عضوي لطيف.', shader: 'color_grade', colorA: '#fef3c7', colorB: '#475569', intensity: 0.7, extraA: 0.45, extraB: 0.34, extraC: 0.45 },
  { key: 'Arctic Frost', name: 'صقيع قطبي', desc: 'تدرج شتوي بارد بالأبيض والأزرق الجليدي.', shader: 'color_grade', colorA: '#e0f2fe', colorB: '#0c4a6e', intensity: 0.82, extraA: 0.38, extraB: 0.65, extraC: 0.25 },
  { key: 'Warm Tungsten', name: 'تنغستن دافئ', desc: 'إضاءة استوديو داخلية كهرمانية دافئة.', shader: 'color_grade', colorA: '#fdba74', colorB: '#431407', intensity: 0.76, extraA: 0.55, extraB: 0.58, extraC: 0.32 },
  { key: 'Duotone Crimson', name: 'ثنائي قرمزي', desc: 'ملصق فني يحوّل الظلال إلى الأسود والأحمر.', shader: 'duotone_lut', colorA: '#f43f5e', colorB: '#09090b', intensity: 0.95, extraA: 0.2, extraB: 0.72, extraC: 0.25 },
  { key: 'Duotone Cobalt', name: 'ثنائي كوبالت', desc: 'خريطة ثنائية اللون بالأزرق الملكي والفضي.', shader: 'duotone_lut', colorA: '#93c5fd', colorB: '#0c1445', intensity: 0.95, extraA: 0.15, extraB: 0.75, extraC: 0.2 },
  { key: 'Duotone Gold', name: 'ثنائي ذهبي', desc: 'تدرج فاخر بالأسود والذهبي المعدني.', shader: 'duotone_lut', colorA: '#fde68a', colorB: '#0a0a0a', intensity: 0.94, extraA: 0.25, extraB: 0.78, extraC: 0.18 },
  { key: 'Neon Duotone', name: 'ثنائي نيون', desc: 'إضاءات سماوية حادة فوق ظلال بنفسجية عميقة.', shader: 'duotone_lut', colorA: '#22d3ee', colorB: '#4c1d95', intensity: 0.92, extraA: 0.2, extraB: 0.68, extraC: 0.12 },
]);

// 9. انتقالات (22 تأثير)
const TRANSITIONS = build('transitions', [
  { key: 'Zoom Flash In', name: 'ومضة زوم للداخل', desc: 'انفجار زوم سريع ينتهي بومضة ساطعة.', shader: 'transition_fx', colorA: '#ffffff', colorB: '#000000', intensity: 0.95, size: 0.9, extraC: 0.95, variant: 0, compatible: 'video' },
  { key: 'Warm Flash Dip', name: 'ومضة دافئة', desc: 'انتقال ومضة كاميرا كهرمانية ذهبية.', shader: 'transition_fx', colorA: '#fbbf24', colorB: '#000000', intensity: 0.92, size: 0.7, extraC: 0.95, variant: 0, compatible: 'video' },
  { key: 'Cyan Flash Hit', name: 'ضربة ومضة سماوية', desc: 'قطع وميض سماوي كهربائي متزامن مع الإيقاع.', shader: 'transition_fx', colorA: '#22d3ee', colorB: '#000000', intensity: 0.92, size: 0.85, extraC: 0.95, variant: 0, compatible: 'video' },
  { key: 'Iris Reveal', name: 'كشف دائري', desc: 'فتحة عدسة سينمائية دائرية بحافة مضيئة.', shader: 'transition_fx', colorA: '#38bdf8', colorB: '#090a0d', intensity: 1.0, extraA: 0.0, extraB: 0.8, extraC: 0.95, variant: 1, compatible: 'video' },
  { key: 'Diamond Reveal', name: 'كشف معيني', desc: 'انتقال قناع معيني هندسي حاد.', shader: 'transition_fx', colorA: '#f472b6', colorB: '#090a0d', intensity: 1.0, extraA: 0.9, extraB: 0.75, extraC: 0.95, variant: 1, compatible: 'video' },
  { key: 'Gold Iris Open', name: 'كشف دائري ذهبي', desc: 'مسح دائري كلاسيكي متوهج بالذهب.', shader: 'transition_fx', colorA: '#fbbf24', colorB: '#090a0d', intensity: 1.0, extraA: 0.0, extraB: 1.0, extraC: 0.95, variant: 1, compatible: 'video' },
  { key: 'Split Curtain', name: 'ستارة منقسمة', desc: 'ستارة متماثلة تفتح من المنتصف للخارج.', shader: 'transition_fx', colorA: '#38bdf8', colorB: '#090a0d', intensity: 1.0, rotation: 0, extraA: 0.0, extraC: 0.95, variant: 2, compatible: 'video' },
  { key: 'Vertical Curtain', name: 'ستارة عمودية', desc: 'أشرطة سينمائية تفتح من خط المنتصف.', shader: 'transition_fx', colorA: '#38bdf8', colorB: '#090a0d', intensity: 1.0, rotation: 90, extraA: 0.0, extraC: 0.95, variant: 2, compatible: 'video' },
  { key: 'Diagonal Wipe', name: 'مسح قطري', desc: 'انتقال ستارة مائل بزاوية 45 درجة.', shader: 'transition_fx', colorA: '#34d399', colorB: '#090a0d', intensity: 1.0, rotation: 45, extraA: 0.0, extraC: 0.95, variant: 2, compatible: 'video' },
  { key: 'Blinds Wipe', name: 'مسح شرائحي', desc: 'شرائح متكررة تفتح بسلاسة.', shader: 'transition_fx', colorA: '#f8fafc', colorB: '#090a0d', intensity: 1.0, size: 0.65, extraA: 0.9, extraC: 0.95, variant: 2, compatible: 'video' },
  { key: 'Angled Blinds', name: 'شرائح مائلة', desc: 'انتقال شرائح قطرية ديناميكية.', shader: 'transition_fx', colorA: '#38bdf8', colorB: '#090a0d', intensity: 1.0, rotation: 35, size: 0.8, extraA: 0.9, extraC: 0.95, variant: 2, compatible: 'video' },
  { key: 'Whip Pan Left', name: 'سحب سريع لليسار', desc: 'انزلاق أفقي سريع مع تمويه حركة ممتد.', shader: 'transition_fx', intensity: 1.0, rotation: 0, extraC: 0.95, variant: 3, compatible: 'video' },
  { key: 'Whip Pan Right', name: 'سحب سريع لليمين', desc: 'انزلاق عكسي سريع بأثر ناعم.', shader: 'transition_fx', intensity: 1.0, rotation: 180, extraC: 0.95, variant: 3, compatible: 'video' },
  { key: 'Whip Up', name: 'سحب للأعلى', desc: 'انزلاق عمودي خاطف للأعلى بتمويه سرعة.', shader: 'transition_fx', intensity: 1.0, rotation: 90, extraC: 0.95, variant: 3, compatible: 'video' },
  { key: 'Whip Down', name: 'سحب للأسفل', desc: 'انتقال سقوط عمودي سريع للأسفل.', shader: 'transition_fx', intensity: 1.0, rotation: -90, extraC: 0.95, variant: 3, compatible: 'video' },
  { key: 'Luma Burn', name: 'حرق ضوئي', desc: 'تلاشي حرق فيلمي دافئ مدفوع بالإضاءات.', shader: 'transition_fx', colorA: '#fb923c', colorB: '#090a0d', intensity: 0.95, extraC: 0.95, variant: 4, compatible: 'video' },
  { key: 'Ice Luma Fade', name: 'تلاشي ضوئي ثلجي', desc: 'ذوبان سطوع بارد بالفضي والأزرق.', shader: 'transition_fx', colorA: '#38bdf8', colorB: '#090a0d', intensity: 0.95, extraC: 0.95, variant: 4, compatible: 'video' },
  { key: 'Crimson Burn', name: 'حرق قرمزي', desc: 'ذوبان إضاءة بحواف حمراء لمونتاج الحماس.', shader: 'transition_fx', colorA: '#ef4444', colorB: '#090a0d', intensity: 0.95, extraC: 0.95, variant: 4, compatible: 'video' },
  { key: 'Glitch Cut', name: 'قطع جليتش', desc: 'دفعة تمزق RGB سريعة للقطوع الحادة.', shader: 'rgb_glitch', colorA: '#22d3ee', colorB: '#ec4899', intensity: 0.95, size: 1.05, extraA: 0.78, variant: 1, animation: 'burst', compatible: 'video' },
  { key: 'Spin Wipe', name: 'مسح دوّار', desc: 'انفجار تمويه شعاعي دوّار للانتقالات الحماسية.', shader: 'radial_blur', intensity: 0.92, size: 0.95, variant: 1, animation: 'burst', compatible: 'video' },
  { key: 'Exposure Punch', name: 'دفعة تعريض', desc: 'انتقال زوم بومضة أرجوانية عالية الطاقة.', shader: 'transition_fx', colorA: '#f472b6', colorB: '#090a0d', intensity: 0.95, size: 1.0, extraC: 0.95, variant: 0, compatible: 'video' },
  { key: 'Timeline Iris', name: 'عدسة الخط الزمني', desc: 'كشف دائري يدوي يمكن تحريكه بالإطارات المفتاحية.', shader: 'transition_fx', colorA: '#38bdf8', colorB: '#090a0d', intensity: 1.0, extraA: 0.0, extraB: 0.65, extraC: 0.0, variant: 1, compatible: 'video' },
]);

// 10. قناع وقص الخلفية (22 تأثير)
const MASKING_BG = build('masking-bg', [
  { key: 'Chroma Key Green', name: 'كروما خضراء', desc: 'إزالة الخلفية الخضراء مع تنعيم الحواف.', shader: 'chroma_key', colorA: '#00b140', colorB: '#0f172a', intensity: 1.0, extraA: 0.42, extraB: 0.35, extraC: 1.0, variant: 0 },
  { key: 'Chroma Key Blue', name: 'كروما زرقاء', desc: 'إزالة الخلفية الزرقاء بحافة ناعمة.', shader: 'chroma_key', colorA: '#0047ab', colorB: '#0f172a', intensity: 1.0, extraA: 0.42, extraB: 0.35, extraC: 1.0, variant: 1 },
  { key: 'Luma Key Dark', name: 'عزل السطوع الداكن', desc: 'إزالة الخلفيات السوداء العميقة بنظافة.', shader: 'chroma_key', colorA: '#000000', colorB: '#1e293b', intensity: 1.0, extraA: 0.22, extraB: 0.32, extraC: 1.0, variant: 2 },
  { key: 'Luma Key Bright', name: 'عزل السطوع الفاتح', desc: 'إزالة الخلفيات البيضاء أو السماء الساطعة.', shader: 'chroma_key', colorA: '#ffffff', colorB: '#0f172a', intensity: 1.0, extraA: 0.26, extraB: 0.32, extraC: 1.0, variant: 3 },
  { key: 'Green to Neon BG', name: 'خلفية خضراء إلى نيون', desc: 'استبدال الشاشة الخضراء بخلفية استوديو داكنة.', shader: 'chroma_key', colorA: '#15803d', colorB: '#1e1b4b', intensity: 1.0, extraA: 0.48, extraB: 0.3, extraC: 0.0, variant: 0 },
  { key: 'Sky Replace Tint', name: 'تلوين السماء', desc: 'تحويل مناطق السماء الساطعة إلى أزرق درامي.', shader: 'chroma_key', colorA: '#ffffff', colorB: '#0f172a', intensity: 1.0, extraA: 0.35, extraB: 0.45, extraC: 0.0, variant: 3 },
  { key: 'Circle Vignette Mask', name: 'قناع دائري متدرج', desc: 'تأطير إضاءة دائري ناعم الحواف.', shader: 'mask_key', colorB: '#000000', intensity: 0.9, size: 0.72, extraA: 0.65, extraB: 0.85, variant: 0 },
  { key: 'Tight Oval Mask', name: 'قناع بيضاوي ضيق', desc: 'تركيز درامي يعتم المنطقة المحيطة.', shader: 'mask_key', colorB: '#000000', intensity: 0.95, size: 0.38, extraA: 0.45, extraB: 0.95, variant: 0 },
  { key: 'Letterbox 2.39:1', name: 'أشرطة سينمائية 2.39:1', desc: 'أشرطة عريضة سينمائية أعلى وأسفل الإطار.', shader: 'mask_key', colorB: '#000000', intensity: 1.0, size: 0.55, variant: 1 },
  { key: 'Letterbox 2:1', name: 'أشرطة سينمائية 2:1', desc: 'أشرطة بث عريضة أنيقة.', shader: 'mask_key', colorB: '#000000', intensity: 1.0, size: 0.85, variant: 1 },
  { key: 'Narrow Scope Bars', name: 'أشرطة سكوب ضيقة', desc: 'قص سينمائي عريض للغاية بطابع درامي.', shader: 'mask_key', colorB: '#000000', intensity: 1.0, size: 0.25, variant: 1 },
  { key: 'Diamond Cutout', name: 'قص معيني', desc: 'إطار معيني هندسي حاد مع خيار الشفافية.', shader: 'mask_key', colorB: '#090a0d', intensity: 0.95, size: 0.78, extraA: 0.15, extraC: 0.0, variant: 2 },
  { key: 'Soft Diamond Alpha', name: 'قص معيني شفاف ناعم', desc: 'قناع معيني شفاف ومتدرج للتراكبات.', shader: 'mask_key', colorB: '#090a0d', intensity: 1.0, size: 0.85, extraA: 0.45, extraC: 1.0, variant: 2 },
  { key: 'Color Isolate Red', name: 'عزل اللون الأحمر', desc: 'الإبقاء على الأحمر وتحويل الباقي إلى رمادي.', shader: 'mask_key', colorA: '#ef4444', intensity: 1.0, size: 0.55, extraA: 0.35, extraB: 0.2, variant: 3 },
  { key: 'Color Isolate Green', name: 'عزل اللون الأخضر', desc: 'الإبقاء على خضرة الملعب كاملة بالألوان.', shader: 'mask_key', colorA: '#22c55e', intensity: 1.0, size: 0.65, extraA: 0.4, extraB: 0.25, variant: 3 },
  { key: 'Color Isolate Blue', name: 'عزل اللون الأزرق', desc: 'عزل الأزرق الكهربائي فوق خلفية رمادية.', shader: 'mask_key', colorA: '#3b82f6', intensity: 1.0, size: 0.62, extraA: 0.38, extraB: 0.25, variant: 3 },
  { key: 'Color Isolate Gold', name: 'عزل اللون الذهبي', desc: 'إبراز الأصفر والذهبي فوق أحادي داكن.', shader: 'mask_key', colorA: '#f59e0b', intensity: 1.0, size: 0.55, extraA: 0.38, extraB: 0.25, variant: 3 },
  { key: 'Linear Gradient Mask', name: 'قناع تدرج خطي', desc: 'تلاشي اتجاهي ناعم من الأعلى للأسفل.', shader: 'mask_key', colorB: '#000000', intensity: 0.92, size: 0.95, extraC: 0.0, variant: 4 },
  { key: 'Diagonal Matte Fade', name: 'تلاشي قطري', desc: 'تدرج قناع مائل وناعم عبر الزاوية.', shader: 'mask_key', colorB: '#000000', intensity: 0.92, size: 0.95, rotation: 38, extraC: 0.0, variant: 4 },
  { key: 'Alpha Horizon Mask', name: 'قناع أفق شفاف', desc: 'تلاشي شفاف متدرج من الأسفل للأعلى.', shader: 'mask_key', colorB: '#000000', intensity: 1.0, size: 0.85, extraC: 1.0, variant: 4 },
  { key: 'Spotlight Hard Matte', name: 'قناع بقعة ضوء حاد', desc: 'قص دائري حاد يخفي الحواف الخارجية.', shader: 'mask_key', colorB: '#000000', intensity: 1.0, size: 0.58, extraA: 0.04, extraB: 1.0, variant: 0 },
  { key: 'Color Isolate Cyan', name: 'عزل اللون السماوي', desc: 'عزل أضواء النيون السماوية فوق مشهد رمادي.', shader: 'mask_key', colorA: '#06b6d4', intensity: 1.0, size: 0.6, extraA: 0.35, extraB: 0.35, variant: 3 },
]);

// 11. تأثيرات كرة القدم (22 تأثير)
const FOOTBALL_EDITING = build('football-editing', [
  { key: 'Stadium Floodlights', name: 'كشافات الملعب', desc: 'شعاعان ليليان للملعب مع ضباب جوي ناعم.', shader: 'football_floodlight', colorA: '#e0f2fe', colorB: '#bae6fd', intensity: 0.88, size: 0.85, extraA: 0.72, extraB: 0.65 },
  { key: 'Goal Impact Shake', name: 'اهتزاز لحظة الهدف', desc: 'دفعة زوم قوية لحظة الهدف مع خطوط سرعة وRGB.', shader: 'football_impact', colorA: '#38bdf8', colorB: '#ffffff', intensity: 0.85, size: 0.8, extraA: 0.75, extraB: 0.7, extraC: 0.65 },
  { key: 'Player Spotlight', name: 'بقعة ضوء اللاعب', desc: 'شعاع علوي يعتم الجمهور حول المهاجم.', shader: 'football_spotlight', colorA: '#e0f2fe', colorB: '#38bdf8', intensity: 0.9, size: 0.78, extraA: 0.55, extraB: 0.78, extraC: 0.65 },
  { key: 'Pitch Glow Green', name: 'إشراقة عشب الملعب', desc: 'تعزيز انتقائي لخضرة العشب ووضوح الأرضية.', shader: 'football_pitch', colorA: '#86efac', colorB: '#064e3b', intensity: 0.88, extraA: 0.92, extraB: 0.62, extraC: 0.2 },
  { key: 'Champion Gold Flare', name: 'وهج البطولة الذهبي', desc: 'كشافات ذهبية دافئة بطابع مراسم التتويج.', shader: 'football_floodlight', colorA: '#fde68a', colorB: '#f59e0b', intensity: 0.9, size: 0.95, extraA: 0.85, extraB: 0.75 },
  { key: 'Night Derby Blue', name: 'أزرق ديربي الليل', desc: 'تباين ليلي مميز لمباريات البطولات الأوروبية.', shader: 'football_pitch', colorA: '#38bdf8', colorB: '#1e3a8a', intensity: 0.85, extraA: 0.7, extraB: 0.72, extraC: 0.65 },
  { key: 'Golden Boot Aura', name: 'هالة الحذاء الذهبي', desc: 'إضاءة دافئة على اللاعب مع حلقة ذهبية.', shader: 'football_spotlight', colorA: '#fde047', colorB: '#f59e0b', intensity: 0.92, size: 0.68, extraA: 0.45, extraB: 0.85, extraC: 0.95 },
  { key: 'Thunder Strike Shot', name: 'تسديدة الرعد', desc: 'موجة صدمة شعاعية وضربة RGB لحظة التسديد.', shader: 'football_impact', colorA: '#fbbf24', colorB: '#ef4444', intensity: 0.95, size: 0.95, speed: 1.5, extraA: 0.9, extraB: 0.9, extraC: 0.9 },
  { key: 'Match Broadcast Grade', name: 'تدرج بث المباراة', desc: 'ألوان بث تلفزيوني واضحة وحادة للأرضية.', shader: 'football_pitch', colorA: '#f8fafc', colorB: '#0f172a', intensity: 0.75, extraA: 0.58, extraB: 0.78, extraC: 0.15 },
  { key: 'Velocity Motion Flash', name: 'ومضة سرعة الهجمة', desc: 'تمويه حركة اتجاهي سريع للهجمات المرتدة.', shader: 'directional_blur', intensity: 0.72, size: 0.78, rotation: -8, extraA: 0.7 },
  { key: 'Crowd Bokeh Blur', name: 'عزل الجمهور بوكيه', desc: 'تمويه عدسة مقربة يعزل اللاعب عن المدرجات.', shader: 'tilt_shift', intensity: 0.82, size: 0.52, extraA: 0.55, extraB: 0.8, variant: 1 },
  { key: 'Striker Aura Red', name: 'هالة المهاجم الحمراء', desc: 'شعاع تركيز قرمزي قوي لمقاطع المهارات.', shader: 'football_spotlight', colorA: '#fca5a5', colorB: '#ef4444', intensity: 0.92, size: 0.72, extraA: 0.5, extraB: 0.82, extraC: 0.9 },
  { key: 'Tackle Shockwave', name: 'موجة التدخل القوي', desc: 'حلقة صدمة أرضية متمددة لحظة الافتكاك.', shader: 'shockwave', colorA: '#22c55e', colorB: '#ffffff', intensity: 0.88, size: 0.82, extraB: 0.8, extraC: 0.55 },
  { key: 'Corner Kick Whip', name: 'تمويه الركنية', desc: 'زوم حركة ديناميكي في التمريرات الطويلة.', shader: 'radial_blur', intensity: 0.72, size: 0.78, extraC: 0.55, variant: 0 },
  { key: 'Freeze Frame Glow', name: 'توهج تجميد اللقطة', desc: 'تحديد نيون ساطع حول اللاعب عند إيقاف المهارة.', shader: 'edge_neon', colorA: '#38bdf8', colorB: '#fde047', intensity: 0.86, size: 0.62, extraA: 0.25, extraB: 0.42 },
  { key: 'Rivalry Flare Mix', name: 'كشافات الديربي', desc: 'إضاءة مزدوجة بالأحمر والأزرق الملكي.', shader: 'football_floodlight', colorA: '#ef4444', colorB: '#3b82f6', intensity: 0.92, size: 0.88, extraA: 0.8, extraB: 0.62 },
  { key: 'Turf Contrast Pop', name: 'إبراز تباين العشب', desc: 'تعزيز جريء للون الملعب مع ظلال داكنة.', shader: 'football_pitch', colorA: '#4ade80', colorB: '#090a0d', intensity: 0.9, extraA: 1.0, extraB: 0.88, extraC: 0.28 },
  { key: 'Top-Bins Zoom', name: 'زوم الزاوية العليا', desc: 'زوم تسديدة سريع متزامن مع الإيقاع نحو الزاوية.', shader: 'football_impact', colorA: '#22d3ee', colorB: '#10b981', intensity: 0.88, size: 0.9, posX: 0.2, posY: 0.15, extraA: 0.6, extraB: 0.85, extraC: 0.7 },
  { key: 'Classic European Grade', name: 'تدرج أوروبي كلاسيكي', desc: 'مظهر ليلي نيلي وزمردي بطابع الكؤوس الأوروبية.', shader: 'football_pitch', colorA: '#93c5fd', colorB: '#172554', intensity: 0.88, extraA: 0.65, extraB: 0.76, extraC: 0.78 },
  { key: 'Slow-Mo Halo', name: 'هالة التصوير البطيء', desc: 'توهج حالم ناعم يبرز المطر وتفاصيل القميص.', shader: 'neon_glow', colorA: '#e0f2fe', colorB: '#38bdf8', intensity: 0.72, size: 1.05, extraA: 0.38, extraB: 0.55, variant: 1 },
  { key: 'Tunnel Walk Lights', name: 'أضواء نفق اللاعبين', desc: 'شعاعان علويان ساطعان يخترقان الضباب.', shader: 'football_floodlight', colorA: '#f8fafc', colorB: '#94a3b8', intensity: 0.86, size: 0.75, extraA: 0.9, extraB: 0.92 },
  { key: 'Trophy Rim Light', name: 'إضاءة حواف الكأس', desc: 'لمعة ذهبية تحيط بالقمصان وحدود اللاعبين.', shader: 'edge_neon', colorA: '#fde68a', colorB: '#f59e0b', intensity: 0.82, size: 0.58, extraA: 0.28, extraB: 0.25 },
]);

export const EFFECTS_LIBRARY: EffectDefinition[] = [
  ...NEON_GLOW,
  ...COSMIC_PLASMA,
  ...FIRE_ENERGY,
  ...RGB_GLITCH,
  ...THREE_D_EFFECTS,
  ...BLUR_MOTION,
  ...SHAKE_DISTORTION,
  ...COLOR_GRADING,
  ...TRANSITIONS,
  ...MASKING_BG,
  ...FOOTBALL_EDITING,
];

export const EFFECTS_MAP = new Map<string, EffectDefinition>(
  EFFECTS_LIBRARY.map((ef) => [ef.id, ef])
);

export const CATEGORY_MAP = new Map<EffectCategoryId, EffectCategoryMeta>(
  EFFECT_CATEGORIES.map((c) => [c.id, c])
);
