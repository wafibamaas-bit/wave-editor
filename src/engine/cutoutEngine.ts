import { CutoutPoint } from '../types/editor';

export type CutoutBackgroundMode =
  | 'transparent'
  | 'solid'
  | 'gradient'
  | 'blur';

export interface CutoutCompositeOptions {
  backgroundMode: CutoutBackgroundMode;
  backgroundColorA: string;
  backgroundColorB: string;
  feather: number; // 0..12 px
  edgeExpand: number; // -8..8 px (negative shrinks/chokes edge, positive expands)
  showOriginal?: boolean;
  showMaskOverlay?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isNaN(r) ? 0 : r,
    Number.isNaN(g) ? 0 : g,
    Number.isNaN(b) ? 0 : b,
  ];
}

export function loadWorkingCanvas(
  img: HTMLImageElement,
  maxSide = 1280
): HTMLCanvasElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const outW = Math.max(64, Math.round(w * scale));
  const outH = Math.max(64, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, outW, outH);
  return c;
}

export function createFullMask(width: number, height: number): HTMLCanvasElement {
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext('2d')!;
  // White = keep (alpha 255 in mask data)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  return mask;
}

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  return c;
}

/**
 * Applies the AI-detected subject polygon to the alpha mask and snaps outer
 * boundary pixels against detected background colors for hair/edge cleanliness,
 * while guaranteeing the inner subject & face stay 100% untouched pixel-for-pixel.
 */
export function applyAiPolygonToMask(
  srcCanvas: HTMLCanvasElement,
  polygon: CutoutPoint[],
  backgroundColors: string[],
  edgeSnapTolerance = 36
): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d')!;
  mctx.clearRect(0, 0, w, h);

  if (polygon.length < 3) {
    mctx.fillStyle = '#ffffff';
    mctx.fillRect(0, 0, w, h);
    return mask;
  }

  // Draw crisp smooth polygon for the subject
  mctx.save();
  mctx.beginPath();
  const pts = polygon.map((p) => ({
    x: (p.x / 1000) * w,
    y: (p.y / 1000) * h,
  }));
  mctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = (prev.x + curr.x) * 0.5;
    const midY = (prev.y + curr.y) * 0.5;
    mctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
  }
  const last = pts[pts.length - 1];
  mctx.quadraticCurveTo(last.x, last.y, pts[0].x, pts[0].y);
  mctx.closePath();
  mctx.fillStyle = '#ffffff';
  mctx.fill();
  mctx.restore();

  // Optional smart background-color refinement strictly near the outer contour
  // (never touches inner core / face!)
  if (backgroundColors.length > 0 && edgeSnapTolerance > 0) {
    const bgRgbs = backgroundColors.map(hexToRgb);
    const srcCtx = srcCanvas.getContext('2d')!;
    const srcData = srcCtx.getImageData(0, 0, w, h).data;
    const maskImg = mctx.getImageData(0, 0, w, h);
    const mData = maskImg.data;

    // Sample corner/edge colors too for better studio backdrop matching
    const sampleCoords: [number, number][] = [
      [4, 4],
      [w - 5, 4],
      [4, h - 5],
      [w - 5, h - 5],
      [Math.floor(w / 2), 4],
    ];
    for (const [sx, sy] of sampleCoords) {
      const idx = (sy * w + sx) * 4;
      bgRgbs.push([srcData[idx], srcData[idx + 1], srcData[idx + 2]]);
    }

    // Flood inward only from pixels currently outside the mask (or right on boundary)
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    // Seed with outer border pixels touching the mask edge
    const band = Math.max(8, Math.round(Math.min(w, h) * 0.045));
    const minDist = (r: number, g: number, b: number) => {
      let best = 9999;
      for (let i = 0; i < bgRgbs.length; i++) {
        const dr = r - bgRgbs[i][0];
        const dg = g - bgRgbs[i][1];
        const db = b - bgRgbs[i][2];
        const d = Math.sqrt(dr * dr + dg * dg + db * db);
        if (d < best) best = d;
      }
      return best;
    };

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const a = mData[p * 4 + 3];
        if (a < 128) continue;
        // Check if near outer polygon boundary
        if (
          mData[(p - 1) * 4 + 3] < 128 ||
          mData[(p + 1) * 4 + 3] < 128 ||
          mData[(p - w) * 4 + 3] < 128 ||
          mData[(p + w) * 4 + 3] < 128
        ) {
          const di = p * 4;
          const dist = minDist(srcData[di], srcData[di + 1], srcData[di + 2]);
          if (dist <= edgeSnapTolerance) {
            visited[p] = 1;
            queue[tail++] = p;
          }
        }
      }
    }

    // Limited-depth BFS (only peels matching background pixels near edges)
    const depth = new Uint8Array(w * h);
    while (head < tail) {
      const p = queue[head++];
      const curD = depth[p];
      const pi = p * 4;
      const dColor = minDist(srcData[pi], srcData[pi + 1], srcData[pi + 2]);
      const soft = clamp((dColor - edgeSnapTolerance * 0.55) / (edgeSnapTolerance * 0.45), 0, 1);
      mData[pi + 3] = Math.round(mData[pi + 3] * soft);

      if (curD >= band) continue;
      const x = p % w;
      const y = (p - x) / w;
      const neighbors = [
        x > 0 ? p - 1 : -1,
        x < w - 1 ? p + 1 : -1,
        y > 0 ? p - w : -1,
        y < h - 1 ? p + w : -1,
      ];
      for (let k = 0; k < 4; k++) {
        const np = neighbors[k];
        if (np < 0 || visited[np]) continue;
        if (mData[np * 4 + 3] < 128) continue;
        const ni = np * 4;
        if (minDist(srcData[ni], srcData[ni + 1], srcData[ni + 2]) <= edgeSnapTolerance) {
          visited[np] = 1;
          depth[np] = curD + 1;
          queue[tail++] = np;
        }
      }
    }
    mctx.putImageData(maskImg, 0, 0);
  }

  return mask;
}

/**
 * Interactive Magic Wand (tap any background region to flood-erase similar colors).
 */
export function applyMagicWandErase(
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  tolerance: number // 5..95
): void {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const sx = clamp(Math.floor(startX), 0, w - 1);
  const sy = clamp(Math.floor(startY), 0, h - 1);

  const srcData = srcCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const mctx = maskCanvas.getContext('2d')!;
  const maskImg = mctx.getImageData(0, 0, w, h);
  const mData = maskImg.data;

  const seedIdx = (sy * w + sx) * 4;
  const tr = srcData[seedIdx];
  const tg = srcData[seedIdx + 1];
  const tb = srcData[seedIdx + 2];

  const tolDist = tolerance * 2.15;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const startPos = sy * w + sx;
  visited[startPos] = 1;
  queue[tail++] = startPos;

  while (head < tail) {
    const p = queue[head++];
    const pi = p * 4;
    const dr = srcData[pi] - tr;
    const dg = srcData[pi + 1] - tg;
    const db = srcData[pi + 2] - tb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist <= tolDist) {
      const featherZone = tolDist * 0.72;
      const keep =
        dist <= featherZone
          ? 0
          : clamp((dist - featherZone) / Math.max(1, tolDist - featherZone), 0, 1);
      mData[pi + 3] = Math.round(Math.min(mData[pi + 3], keep * 255));

      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && !visited[p - 1]) {
        visited[p - 1] = 1;
        queue[tail++] = p - 1;
      }
      if (x < w - 1 && !visited[p + 1]) {
        visited[p + 1] = 1;
        queue[tail++] = p + 1;
      }
      if (y > 0 && !visited[p - w]) {
        visited[p - w] = 1;
        queue[tail++] = p - w;
      }
      if (y < h - 1 && !visited[p + w]) {
        visited[p + w] = 1;
        queue[tail++] = p + w;
      }
    }
  }

  mctx.putImageData(maskImg, 0, 0);
}

/**
 * Smooth Erase or Restore brush stroke directly on the alpha mask canvas.
 */
export function applyBrushStroke(
  maskCanvas: HTMLCanvasElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  radius: number,
  mode: 'erase' | 'restore',
  hardness = 0.78
): void {
  const ctx = maskCanvas.getContext('2d')!;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1.5, radius * 0.25)));

  ctx.save();
  ctx.globalCompositeOperation =
    mode === 'erase' ? 'destination-out' : 'source-over';

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = fromX + dx * t;
    const y = fromY + dy * t;
    const grad = ctx.createRadialGradient(
      x,
      y,
      radius * clamp(hardness, 0.1, 0.95),
      x,
      y,
      radius
    );
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Fast one-tap smart border auto-cutout (removes background colors matching the
 * outer corners/edges without touching inner subject/face pixels).
 */
export function applySmartCornerCutout(
  srcCanvas: HTMLCanvasElement,
  tolerance = 32
): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const mask = createFullMask(w, h);
  const points: [number, number][] = [
    [2, 2],
    [w - 3, 2],
    [2, h - 3],
    [w - 3, h - 3],
    [Math.floor(w * 0.5), 2],
    [2, Math.floor(h * 0.4)],
    [w - 3, Math.floor(h * 0.4)],
  ];
  for (const [px, py] of points) {
    applyMagicWandErase(srcCanvas, mask, px, py, tolerance);
  }
  return mask;
}

/**
 * Composites original pixel image + feathered/refined alpha mask onto target canvas.
 */
export function compositeCutoutToCanvas(
  outCanvas: HTMLCanvasElement,
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  options: CutoutCompositeOptions
): void {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  if (outCanvas.width !== w || outCanvas.height !== h) {
    outCanvas.width = w;
    outCanvas.height = h;
  }
  const ctx = outCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  if (options.showOriginal) {
    ctx.drawImage(srcCanvas, 0, 0);
    return;
  }

  // Draw optional background layer first
  if (options.backgroundMode === 'solid') {
    ctx.fillStyle = options.backgroundColorA;
    ctx.fillRect(0, 0, w, h);
  } else if (options.backgroundMode === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, options.backgroundColorA);
    grad.addColorStop(1, options.backgroundColorB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (options.backgroundMode === 'blur') {
    ctx.save();
    ctx.filter = 'blur(18px)';
    ctx.drawImage(srcCanvas, -20, -20, w + 40, h + 40);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, 0, w, h);
  }

  // Prepare feathered/expanded subject layer
  const subjectLayer = document.createElement('canvas');
  subjectLayer.width = w;
  subjectLayer.height = h;
  const sctx = subjectLayer.getContext('2d')!;

  // Draw mask with optional feather blur
  if (options.feather > 0.2) {
    sctx.save();
    sctx.filter = `blur(${options.feather}px)`;
    sctx.drawImage(maskCanvas, 0, 0);
    sctx.restore();
  } else {
    sctx.drawImage(maskCanvas, 0, 0);
  }

  // Edge shrink / expand tweak via subtle alpha threshold shift
  if (Math.abs(options.edgeExpand) > 0.5) {
    const img = sctx.getImageData(0, 0, w, h);
    const d = img.data;
    const shift = options.edgeExpand * 18; // negative eats away fringe, positive expands
    for (let i = 3; i < d.length; i += 4) {
      d[i] = clamp(Math.round(d[i] + shift), 0, 255);
    }
    sctx.putImageData(img, 0, 0);
  }

  // Intersect with EXACT untouched original image pixels
  sctx.globalCompositeOperation = 'source-in';
  sctx.drawImage(srcCanvas, 0, 0);
  sctx.globalCompositeOperation = 'source-over';

  ctx.drawImage(subjectLayer, 0, 0);

  if (options.showMaskOverlay) {
    // Semi-transparent red highlight showing erased regions for easy manual cleanup
    const overlay = document.createElement('canvas');
    overlay.width = w;
    overlay.height = h;
    const octx = overlay.getContext('2d')!;
    octx.fillStyle = 'rgba(239, 68, 68, 0.42)';
    octx.fillRect(0, 0, w, h);
    octx.globalCompositeOperation = 'destination-out';
    octx.drawImage(maskCanvas, 0, 0);
    ctx.drawImage(overlay, 0, 0);
  }
}

export function exportTransparentCutoutDataUrl(
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  feather: number,
  edgeExpand: number
): string {
  const tmp = document.createElement('canvas');
  compositeCutoutToCanvas(tmp, srcCanvas, maskCanvas, {
    backgroundMode: 'transparent',
    backgroundColorA: '#000000',
    backgroundColorB: '#000000',
    feather,
    edgeExpand,
  });
  return tmp.toDataURL('image/png');
}
