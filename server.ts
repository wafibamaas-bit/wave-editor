import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 14_000_000; // ~10 MB image cap

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '15mb' }));

  // Real AI Subject Segmentation Route (returns precise polygon & bounding box
  // so the client masks the EXACT original image without altering facial features!)
  app.post('/api/ai/cutout', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || typeof mimeType !== 'string') {
        res.status(400).json({ error: 'Invalid image payload.' });
        return;
      }

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Unsupported image format. Please use JPG, PNG, or WebP.',
        });
        return;
      }

      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      if (cleanedBase64.length === 0 || cleanedBase64.length > MAX_BASE64_LENGTH) {
        res.status(400).json({
          error: 'Image size must be under 10 MB.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'AI service key is not configured. Configure GEMINI_API_KEY in Settings > Secrets, or use the Smart Magic Wand & Manual Brush tools right away.',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a precision computer vision segmentation assistant. Carefully trace the main foreground subject (person, athlete, face, hair, clothing, arms, legs, or primary object) using normalized 0-1000 coordinates where x=0 is left, x=1000 is right, y=0 is top, y=1000 is bottom. Include the full head, hair, limbs, and accessories without clipping. Return only accurate JSON matching the schema.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanedBase64,
          },
          {
            type: 'text',
            text: 'Trace a tight, detailed polygon (24 to 48 ordered vertices going clockwise) around the main foreground subject so we can remove the background while preserving every facial feature untouched. Also provide its tight bounding box [ymin, xmin, ymax, xmax] in 0-1000 coordinates, 3-5 representative background hex colors sampled around the edges, and a short label for the subject.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              box: {
                type: 'array',
                items: { type: 'number' },
              },
              polygon: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    x: { type: 'number' },
                    y: { type: 'number' },
                  },
                  required: ['x', 'y'],
                },
              },
              backgroundColors: {
                type: 'array',
                items: { type: 'string' },
              },
              confidence: { type: 'number' },
            },
            required: ['label', 'box', 'polygon', 'backgroundColors'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({
          error: 'AI returned an empty segmentation response. Please try again.',
        });
        return;
      }

      const parsed = JSON.parse(raw) as {
        label?: string;
        box?: number[];
        polygon?: { x: number; y: number }[];
        backgroundColors?: string[];
        confidence?: number;
      };

      const polygon = Array.isArray(parsed.polygon)
        ? parsed.polygon
            .filter(
              (pt) =>
                pt &&
                typeof pt.x === 'number' &&
                typeof pt.y === 'number' &&
                Number.isFinite(pt.x) &&
                Number.isFinite(pt.y)
            )
            .map((pt) => ({
              x: Math.max(0, Math.min(1000, pt.x)),
              y: Math.max(0, Math.min(1000, pt.y)),
            }))
        : [];

      if (polygon.length < 3) {
        res.status(502).json({
          error: 'AI could not detect a clear subject contour. Try the Smart Wand or Manual Brush.',
        });
        return;
      }

      const bgColors = Array.isArray(parsed.backgroundColors)
        ? parsed.backgroundColors.filter(
            (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)
          )
        : [];

      res.json({
        label: typeof parsed.label === 'string' ? parsed.label.slice(0, 64) : 'Subject',
        box:
          Array.isArray(parsed.box) && parsed.box.length === 4
            ? parsed.box.map((n) => Math.max(0, Math.min(1000, Number(n) || 0)))
            : [0, 0, 1000, 1000],
        polygon,
        backgroundColors: bgColors,
        confidence:
          typeof parsed.confidence === 'number'
            ? Math.max(0, Math.min(1, parsed.confidence))
            : 0.9,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected AI segmentation error.';
      console.error('[/api/ai/cutout] error:', message);
      const isQuota = /429|RESOURCE_EXHAUSTED|quota/i.test(message);
      const isAuth = /401|403|API_KEY_INVALID|PERMISSION_DENIED/i.test(message);
      res.status(isQuota ? 429 : isAuth ? 403 : 500).json({
        error: isAuth
          ? 'Please verify GEMINI_API_KEY in Settings > Secrets.'
          : isQuota
          ? 'AI quota reached. You can retry shortly or use the Magic Wand & Manual Brush.'
          : message,
      });
    }
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WAVE EDITOR server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
