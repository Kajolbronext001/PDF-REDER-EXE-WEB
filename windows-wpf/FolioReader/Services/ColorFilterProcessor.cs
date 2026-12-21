using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using FolioReader.Models;

namespace FolioReader.Services;

/// <summary>
/// High-performance BGRA pixel processor implementing all 7 reading appearance modes.
/// Operates on EVERY pixel of the rendered PDF page (text, scans, photos, charts, diagrams)
/// without ever modifying the underlying PDF file.
/// </summary>
public static class ColorFilterProcessor
{
    public static WriteableBitmap CreateFilteredBitmap(
        byte[] sourceBgra,
        int width,
        int height,
        AppearanceSettings settings)
    {
        byte[] buffer = settings.Mode == PdfColorMode.Original
            ? sourceBgra
            : ApplyFilter(sourceBgra, width, height, settings);

        var bitmap = new WriteableBitmap(width, height, 96, 96, PixelFormats.Bgra32, null);
        bitmap.WritePixels(new Int32Rect(0, 0, width, height), buffer, width * 4, 0);
        bitmap.Freeze();
        return bitmap;
    }

    public static byte[] ApplyFilter(byte[] sourceBgra, int width, int height, AppearanceSettings s)
    {
        int totalBytes = width * height * 4;
        var output = new byte[totalBytes];
        double intensity = Math.Clamp(s.Intensity, 0.0, 1.0);

        var (bgR, bgG, bgB) = ParseHex(s.CustomBackgroundHex, 26, 29, 36);
        var (fgR, fgG, fgB) = ParseHex(s.CustomForegroundHex, 230, 233, 239);
        double brightness = Math.Clamp(s.Brightness, 0.5, 1.6);
        double contrast = Math.Clamp(s.Contrast, 0.5, 1.8);
        double saturation = Math.Clamp(s.Saturation, 0.0, 2.0);
        double warmth = Math.Clamp(s.Warmth, 0.0, 1.0);

        int totalPixels = width * height;

        Parallel.For(0, totalPixels, pixelIndex =>
        {
            int i = pixelIndex * 4;
            double origB = sourceBgra[i];
            double origG = sourceBgra[i + 1];
            double origR = sourceBgra[i + 2];
            byte a = sourceBgra[i + 3];

            double r = origR;
            double g = origG;
            double b = origB;

            switch (s.Mode)
            {
                case PdfColorMode.FullInversion:
                    // Genuine full-page pixel inversion (every text, photo, scan, chart pixel).
                    r = 255.0 - origR;
                    g = 255.0 - origG;
                    b = 255.0 - origB;
                    break;

                case PdfColorMode.Dark:
                    // High-contrast comfortable dark paper (#121418 background, soft #E4E7EC text).
                    // Invert luminance then gently preserve chroma while avoiding harsh pure black/white glare.
                    {
                        double ir = 255.0 - origR;
                        double ig = 255.0 - origG;
                        double ib = 255.0 - origB;
                        r = 18.0 + ir * 0.82;
                        g = 20.0 + ig * 0.83;
                        b = 24.0 + ib * 0.84;
                    }
                    break;

                case PdfColorMode.Sepia:
                    // Warm cream paper with crisp dark ink tones.
                    {
                        double lum = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255.0;
                        // Mix slightly with original color to keep diagrams legible.
                        double sr = Math.Min(255.0, origR * 0.393 + origG * 0.769 + origB * 0.189);
                        double sg = Math.Min(255.0, origR * 0.349 + origG * 0.686 + origB * 0.168);
                        double sb = Math.Min(255.0, origR * 0.272 + origG * 0.534 + origB * 0.131);
                        r = sr * 0.96 + (244.0 * lum + 28.0 * (1.0 - lum)) * 0.04;
                        g = sg * 0.92 + (232.0 * lum + 24.0 * (1.0 - lum)) * 0.08;
                        b = sb * 0.84 + (205.0 * lum + 18.0 * (1.0 - lum)) * 0.16;
                    }
                    break;

                case PdfColorMode.Grayscale:
                    {
                        double lum = 0.2126 * origR + 0.7152 * origG + 0.0722 * origB;
                        r = g = b = lum;
                    }
                    break;

                case PdfColorMode.EyeComfort:
                    // Adjustable warm color temperature reducing blue-light emission cleanly.
                    {
                        r = origR * (1.0 - 0.02 * warmth);
                        g = origG * (1.0 - 0.10 * warmth);
                        b = origB * (1.0 - 0.34 * warmth);
                        // Gentle warm paper tint on bright highlights.
                        double paperFactor = Math.Max(0.0, (origR + origG + origB) / 765.0 - 0.5) * 2.0 * warmth;
                        r = Math.Min(255.0, r + 4.0 * paperFactor);
                        g = Math.Max(0.0, g - 6.0 * paperFactor);
                        b = Math.Max(0.0, b - 18.0 * paperFactor);
                    }
                    break;

                case PdfColorMode.Custom:
                    {
                        double cr = s.CustomInvertFirst ? 255.0 - origR : origR;
                        double cg = s.CustomInvertFirst ? 255.0 - origG : origG;
                        double cb = s.CustomInvertFirst ? 255.0 - origB : origB;

                        // Brightness & contrast
                        cr = ((cr / 255.0 - 0.5) * contrast + 0.5) * brightness * 255.0;
                        cg = ((cg / 255.0 - 0.5) * contrast + 0.5) * brightness * 255.0;
                        cb = ((cb / 255.0 - 0.5) * contrast + 0.5) * brightness * 255.0;

                        // Saturation
                        double lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
                        cr = lum + (cr - lum) * saturation;
                        cg = lum + (cg - lum) * saturation;
                        cb = lum + (cb - lum) * saturation;

                        // Remap luminance smoothly between CustomForegroundHex (dark ink) and CustomBackgroundHex (paper)
                        double normLum = Math.Clamp((0.2126 * cr + 0.7152 * cg + 0.0722 * cb) / 255.0, 0.0, 1.0);
                        double mappedR = fgR + (bgR - fgR) * normLum;
                        double mappedG = fgG + (bgG - fgG) * normLum;
                        double mappedB = fgB + (bgB - fgB) * normLum;

                        // Blend 70% custom color mapping + 30% direct adjusted chroma so diagrams keep hue cues
                        r = mappedR * 0.70 + Math.Clamp(cr, 0, 255) * 0.30;
                        g = mappedG * 0.70 + Math.Clamp(cg, 0, 255) * 0.30;
                        b = mappedB * 0.70 + Math.Clamp(cb, 0, 255) * 0.30;
                    }
                    break;
            }

            // Blend with original pixel based on Intensity (0.0 -> original, 1.0 -> full filter)
            r = origR + (r - origR) * intensity;
            g = origG + (g - origG) * intensity;
            b = origB + (b - origB) * intensity;

            output[i] = ClampByte(b);
            output[i + 1] = ClampByte(g);
            output[i + 2] = ClampByte(r);
            output[i + 3] = a;
        });

        return output;
    }

    private static byte ClampByte(double value) => value <= 0 ? (byte)0 : value >= 255 ? (byte)255 : (byte)value;

    private static (double R, double G, double B) ParseHex(string hex, double defR, double defG, double defB)
    {
        if (string.IsNullOrWhiteSpace(hex))
            return (defR, defG, defB);
        string clean = hex.Trim().TrimStart('#');
        if (clean.Length == 6 &&
            byte.TryParse(clean[..2], System.Globalization.NumberStyles.HexNumber, null, out byte r) &&
            byte.TryParse(clean[2..4], System.Globalization.NumberStyles.HexNumber, null, out byte g) &&
            byte.TryParse(clean[4..6], System.Globalization.NumberStyles.HexNumber, null, out byte b))
        {
            return (r, g, b);
        }
        return (defR, defG, defB);
    }
}
