import type { AppearanceSettings, PdfColorMode } from '../types/reader';

export const COLOR_MODE_META: Array<{
  id: PdfColorMode;
  label: string;
  shortDesc: string;
}> = [
  { id: 'original', label: 'Original', shortDesc: 'True PDF colors and white paper' },
  { id: 'dark', label: 'Dark Mode', shortDesc: 'Low-glare charcoal paper, crisp light text' },
  { id: 'fullInversion', label: 'Full PDF Color Inversion', shortDesc: 'Inverts every pixel: text, scans, photos & diagrams' },
  { id: 'sepia', label: 'Sepia', shortDesc: 'Warm cream paper with soft dark ink' },
  { id: 'grayscale', label: 'Grayscale', shortDesc: 'Pure neutral monochrome rendering' },
  { id: 'eyeComfort', label: 'Eye Comfort', shortDesc: 'Adjustable warm blue-light reduction' },
  { id: 'custom', label: 'Custom Reading Mode', shortDesc: 'Custom background, text tint, brightness & contrast' },
];

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  mode: 'original',
  intensity: 1,
  warmth: 0.55,
  brightness: 1,
  contrast: 1,
  saturation: 1,
  customBackgroundHex: '#181C24',
  customForegroundHex: '#E5E9F0',
  customInvertFirst: false,
};

function parseHex(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v;
}

/**
 * Pixel-level RGBA color processor mirroring Windows WPF ColorFilterProcessor.cs.
 * Transforms every pixel on the rendered PDF page canvas (text, images, scans,
 * screenshots, charts, diagrams) without ever modifying the source PDF file.
 */
export function applyPageColorFilter(
  sourceData: Uint8ClampedArray,
  targetData: Uint8ClampedArray,
  settings: AppearanceSettings
): void {
  if (settings.mode === 'original') {
    targetData.set(sourceData);
    return;
  }

  const intensity = Math.max(0, Math.min(1, settings.intensity));
  const warmth = Math.max(0, Math.min(1, settings.warmth));
  const brightness = Math.max(0.5, Math.min(1.6, settings.brightness));
  const contrast = Math.max(0.5, Math.min(1.8, settings.contrast));
  const saturation = Math.max(0, Math.min(2, settings.saturation));
  const [bgR, bgG, bgB] = parseHex(settings.customBackgroundHex, [24, 28, 36]);
  const [fgR, fgG, fgB] = parseHex(settings.customForegroundHex, [229, 233, 240]);

  const len = sourceData.length;
  for (let i = 0; i < len; i += 4) {
    const origR = sourceData[i];
    const origG = sourceData[i + 1];
    const origB = sourceData[i + 2];
    const origA = sourceData[i + 3];

    let r = origR;
    let g = origG;
    let b = origB;

    switch (settings.mode) {
      case 'fullInversion': {
        r = 255 - origR;
        g = 255 - origG;
        b = 255 - origB;
        break;
      }

      case 'dark': {
        const ir = 255 - origR;
        const ig = 255 - origG;
        const ib = 255 - origB;
        r = 18 + ir * 0.82;
        g = 20 + ig * 0.83;
        b = 24 + ib * 0.84;
        break;
      }

      case 'sepia': {
        const lum = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255;
        const sr = Math.min(255, origR * 0.393 + origG * 0.769 + origB * 0.189);
        const sg = Math.min(255, origR * 0.349 + origG * 0.686 + origB * 0.168);
        const sb = Math.min(255, origR * 0.272 + origG * 0.534 + origB * 0.131);
        r = sr * 0.96 + (244 * lum + 28 * (1 - lum)) * 0.04;
        g = sg * 0.92 + (232 * lum + 24 * (1 - lum)) * 0.08;
        b = sb * 0.84 + (205 * lum + 18 * (1 - lum)) * 0.16;
        break;
      }

      case 'grayscale': {
        const lum = 0.2126 * origR + 0.7152 * origG + 0.0722 * origB;
        r = g = b = lum;
        break;
      }

      case 'eyeComfort': {
        r = origR * (1 - 0.02 * warmth);
        g = origG * (1 - 0.1 * warmth);
        b = origB * (1 - 0.34 * warmth);
        const paperFactor = Math.max(0, (origR + origG + origB) / 765 - 0.5) * 2 * warmth;
        r = Math.min(255, r + 4 * paperFactor);
        g = Math.max(0, g - 6 * paperFactor);
        b = Math.max(0, b - 18 * paperFactor);
        break;
      }

      case 'custom': {
        let cr = settings.customInvertFirst ? 255 - origR : origR;
        let cg = settings.customInvertFirst ? 255 - origG : origG;
        let cb = settings.customInvertFirst ? 255 - origB : origB;

        cr = ((cr / 255 - 0.5) * contrast + 0.5) * brightness * 255;
        cg = ((cg / 255 - 0.5) * contrast + 0.5) * brightness * 255;
        cb = ((cb / 255 - 0.5) * contrast + 0.5) * brightness * 255;

        const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
        cr = lum + (cr - lum) * saturation;
        cg = lum + (cg - lum) * saturation;
        cb = lum + (cb - lum) * saturation;

        const normLum = Math.max(0, Math.min(1, (0.2126 * cr + 0.7152 * cg + 0.0722 * cb) / 255));
        const mappedR = fgR + (bgR - fgR) * normLum;
        const mappedG = fgG + (bgG - fgG) * normLum;
        const mappedB = fgB + (bgB - fgB) * normLum;

        r = mappedR * 0.7 + clampByte(cr) * 0.3;
        g = mappedG * 0.7 + clampByte(cg) * 0.3;
        b = mappedB * 0.7 + clampByte(cb) * 0.3;
        break;
      }
    }

    targetData[i] = clampByte(origR + (r - origR) * intensity);
    targetData[i + 1] = clampByte(origG + (g - origG) * intensity);
    targetData[i + 2] = clampByte(origB + (b - origB) * intensity);
    targetData[i + 3] = origA;
  }
}

export function getPaperBackdropHex(settings: AppearanceSettings): string {
  switch (settings.mode) {
    case 'dark':
      return '#121418';
    case 'fullInversion':
      return '#000000';
    case 'sepia':
      return '#F2E7D0';
    case 'eyeComfort':
      return '#FAF1DF';
    case 'custom':
      return settings.customBackgroundHex;
    default:
      return '#FFFFFF';
  }
}
