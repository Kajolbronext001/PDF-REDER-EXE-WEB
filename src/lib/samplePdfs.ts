/**
 * Pure client-side valid PDF 1.4 builder that generates real multi-page study PDFs
 * with selectable Helvetica text AND embedded high-resolution JPEG textbook plates
 * so users can immediately experience full-page pixel inversion on both text and graphics.
 */

const OPTICS_IMAGE_URL = '/src/assets/images/sample_optics_diagram_1797828878524.jpg';
const ARCH_IMAGE_URL = '/src/assets/images/sample_architecture_plate_1797828877182.jpg';

const cache = new Map<string, ArrayBuffer>();

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars) {
      if (line) lines.push(line.trim());
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

interface TextPageSpec {
  kicker?: string;
  title: string;
  subtitle?: string;
  paragraphs: string[];
  calloutTitle?: string;
  calloutLines?: string[];
  imageBytes?: Uint8Array;
  imageWidth?: number;
  imageHeight?: number;
  imageCaption?: string;
}

async function fetchJpegInfo(url: string): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const arr = new Uint8Array(await blob.arrayBuffer());

    // Ensure JPEG baseline via canvas re-encode to guarantee PDF DCTDecode compatibility
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { bytes: arr, width: bmp.width, height: bmp.height };
    ctx.drawImage(bmp, 0, 0);
    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!jpegBlob) return { bytes: arr, width: bmp.width, height: bmp.height };
    return {
      bytes: new Uint8Array(await jpegBlob.arrayBuffer()),
      width: bmp.width,
      height: bmp.height,
    };
  } catch {
    return null;
  }
}

function buildPdfDocument(pages: TextPageSpec[], docTitle: string): ArrayBuffer {
  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN = 56;
  const enc = new TextEncoder();

  const objects: Uint8Array[] = [];
  const pushObj = (body: Uint8Array | string): number => {
    const num = objects.length + 1;
    const head = enc.encode(`${num} 0 obj\n`);
    const tail = enc.encode('\nendobj\n');
    const mid = typeof body === 'string' ? enc.encode(body) : body;
    const combined = new Uint8Array(head.length + mid.length + tail.length);
    combined.set(head, 0);
    combined.set(mid, head.length);
    combined.set(tail, head.length + mid.length);
    objects.push(combined);
    return num;
  };

  // Reserve 1=Catalog, 2=Pages, 3=FontRegular, 4=FontBold
  objects.push(new Uint8Array(0));
  objects.push(new Uint8Array(0));
  const fontReg = 3;
  const fontBold = 4;
  objects[fontReg - 1] = enc.encode('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects[fontBold - 1] = enc.encode('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  const pageObjIds: number[] = [];

  pages.forEach((spec, idx) => {
    let imageObjId: number | null = null;
    if (spec.imageBytes && spec.imageWidth && spec.imageHeight) {
      const header = enc.encode(
        `<< /Type /XObject /Subtype /Image /Width ${spec.imageWidth} /Height ${spec.imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${spec.imageBytes.length} >>\nstream\n`
      );
      const footer = enc.encode('\nendstream');
      const imgBody = new Uint8Array(header.length + spec.imageBytes.length + footer.length);
      imgBody.set(header, 0);
      imgBody.set(spec.imageBytes, header.length);
      imgBody.set(footer, header.length + spec.imageBytes.length);
      imageObjId = pushObj(imgBody);
    }

    const cmds: string[] = [];
    // Crisp white page background so inversion works across full sheet
    cmds.push('1 1 1 rg');
    cmds.push(`0 0 ${PAGE_W} ${PAGE_H} re f`);

    // Subtle top rule
    cmds.push('0.85 0.88 0.92 RG 0.75 w');
    cmds.push(`${MARGIN} ${PAGE_H - 42} m ${PAGE_W - MARGIN} ${PAGE_H - 42} l S`);

    let y = PAGE_H - 72;

    if (spec.kicker) {
      cmds.push('0.11 0.31 0.85 rg');
      cmds.push(`BT /F2 9 Tf ${MARGIN} ${y} Td (${escapePdfText(spec.kicker)}) Tj ET`);
      y -= 24;
    }

    cmds.push('0.07 0.09 0.15 rg');
    for (const line of wrapLines(spec.title, 42)) {
      cmds.push(`BT /F2 20 Tf ${MARGIN} ${y} Td (${escapePdfText(line)}) Tj ET`);
      y -= 26;
    }

    if (spec.subtitle) {
      cmds.push('0.35 0.40 0.48 rg');
      for (const line of wrapLines(spec.subtitle, 76)) {
        cmds.push(`BT /F1 11 Tf ${MARGIN} ${y} Td (${escapePdfText(line)}) Tj ET`);
        y -= 16;
      }
      y -= 8;
    }

    y -= 6;
    cmds.push('0.82 0.86 0.90 RG 0.6 w');
    cmds.push(`${MARGIN} ${y} m ${PAGE_W - MARGIN} ${y} l S`);
    y -= 24;

    if (imageObjId && spec.imageWidth && spec.imageHeight) {
      const maxImgW = PAGE_W - MARGIN * 2;
      const maxImgH = 310;
      const ratio = Math.min(maxImgW / spec.imageWidth, maxImgH / spec.imageHeight);
      const drawW = spec.imageWidth * ratio;
      const drawH = spec.imageHeight * ratio;
      const drawX = MARGIN + (maxImgW - drawW) / 2;
      const drawY = y - drawH;

      cmds.push(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm /Im1 Do Q`);
      y = drawY - 16;

      if (spec.imageCaption) {
        cmds.push('0.32 0.36 0.44 rg');
        for (const line of wrapLines(spec.imageCaption, 84)) {
          cmds.push(`BT /F1 9.5 Tf ${MARGIN} ${y} Td (${escapePdfText(line)}) Tj ET`);
          y -= 14;
        }
        y -= 10;
      }
    }

    cmds.push('0.12 0.14 0.18 rg');
    for (const para of spec.paragraphs) {
      for (const line of wrapLines(para, 82)) {
        if (y < 90) break;
        cmds.push(`BT /F1 11 Tf ${MARGIN} ${y} Td (${escapePdfText(line)}) Tj ET`);
        y -= 16.5;
      }
      y -= 10;
    }

    if (spec.calloutTitle && spec.calloutLines && y > 130) {
      const boxH = 28 + spec.calloutLines.length * 16;
      const boxY = y - boxH;
      cmds.push('0.94 0.96 0.99 rg');
      cmds.push(`${MARGIN} ${boxY} ${PAGE_W - MARGIN * 2} ${boxH} re f`);
      cmds.push('0.80 0.85 0.93 RG 0.75 w');
      cmds.push(`${MARGIN} ${boxY} ${PAGE_W - MARGIN * 2} ${boxH} re S`);

      let cy = y - 20;
      cmds.push('0.11 0.31 0.85 rg');
      cmds.push(`BT /F2 10.5 Tf ${MARGIN + 14} ${cy} Td (${escapePdfText(spec.calloutTitle)}) Tj ET`);
      cy -= 17;
      cmds.push('0.15 0.18 0.24 rg');
      for (const cl of spec.calloutLines) {
        cmds.push(`BT /F1 10 Tf ${MARGIN + 14} ${cy} Td (${escapePdfText(cl)}) Tj ET`);
        cy -= 15.5;
      }
    }

    // Footer
    cmds.push('0.85 0.88 0.92 RG 0.6 w');
    cmds.push(`${MARGIN} 46 m ${PAGE_W - MARGIN} 46 l S`);
    cmds.push('0.42 0.46 0.54 rg');
    cmds.push(`BT /F1 9 Tf ${MARGIN} 30 Td (${escapePdfText(docTitle)}) Tj ET`);
    cmds.push(`BT /F1 9 Tf ${PAGE_W - MARGIN - 48} 30 Td (Page ${idx + 1} of ${pages.length}) Tj ET`);

    const streamStr = cmds.join('\n');
    const streamBytes = enc.encode(streamStr);
    const contentHeader = enc.encode(`<< /Length ${streamBytes.length} >>\nstream\n`);
    const contentFooter = enc.encode('\nendstream');
    const contentBody = new Uint8Array(contentHeader.length + streamBytes.length + contentFooter.length);
    contentBody.set(contentHeader, 0);
    contentBody.set(streamBytes, contentHeader.length);
    contentBody.set(contentFooter, contentHeader.length + streamBytes.length);
    const contentObjId = pushObj(contentBody);

    const xObjPart = imageObjId ? ` /XObject << /Im1 ${imageObjId} 0 R >>` : '';
    const pageObjId = pushObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontReg} 0 R /F2 ${fontBold} 0 R >>${xObjPart} >> /Contents ${contentObjId} 0 R >>`
    );
    pageObjIds.push(pageObjId);
  });

  objects[0] = enc.encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects[1] = enc.encode(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`
  );

  // Assemble PDF with exact byte offsets for xref table
  const header = enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets: number[] = [0];
  let cursor = header.length;

  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefLines = ['xref', `0 ${objects.length + 1}`, '0000000000 65535 f '];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  }
  const trailer = enc.encode(
    `${xrefLines.join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF`
  );

  const totalLen = cursor + trailer.length;
  const pdf = new Uint8Array(totalLen);
  pdf.set(header, 0);
  let pos = header.length;
  for (const obj of objects) {
    pdf.set(obj, pos);
    pos += obj.length;
  }
  pdf.set(trailer, pos);
  return pdf.buffer;
}

export async function getSamplePdfBytes(key: 'optics' | 'architecture'): Promise<ArrayBuffer> {
  const existing = cache.get(key);
  if (existing) return existing.slice(0);

  let buf: ArrayBuffer;
  if (key === 'optics') {
    const img = await fetchJpegInfo(OPTICS_IMAGE_URL);
    buf = buildPdfDocument(
      [
        {
          kicker: 'Chapter 1  /  Geometric Optics',
          title: 'Optics & Light Refraction Study Guide',
          subtitle: 'Core principles of Snell law, dispersion through glass prisms, and optical density.',
          paragraphs: [
            'When a collimated beam of light crosses an interface between two transparent media of different refractive indices, its phase velocity changes and its propagation path bends toward or away from the surface normal.',
            'This sample textbook PDF contains real selectable text alongside an embedded color diagram plate on Page 2. Switch to Full PDF Color Inversion or press Ctrl+D to verify that every text character, background region, diagram line, and spectral color transforms smoothly.',
            'In dispersive materials such as crown glass, the refractive index varies slightly with wavelength. Shorter blue wavelengths refract more strongly than longer red wavelengths, producing a continuous visible spectrum.',
          ],
          calloutTitle: 'Key Formula — Snell Law',
          calloutLines: [
            'n1 * sin(theta1) = n2 * sin(theta2)',
            'Refractive index definition:  n = c / v',
            'Critical angle for total internal reflection:  sin(theta_c) = n2 / n1',
          ],
        },
        {
          kicker: 'Plate 1.1  /  Spectral Dispersion',
          title: 'Prism Refraction & Angle of Deviation',
          imageBytes: img?.bytes,
          imageWidth: img?.width,
          imageHeight: img?.height,
          imageCaption: 'Figure 1.1: Incident white light refracting through a triangular glass prism with minimum deviation angle annotated. Try Full PDF Color Inversion to inspect how embedded diagrams invert cleanly.',
          paragraphs: [
            'The minimum angle of deviation occurs when light traverses the prism symmetrically, so the angle of incidence equals the angle of emergence. Measuring the prism apex angle and minimum deviation yields an accurate value for the refractive index of the glass.',
          ],
        },
        {
          kicker: 'Chapter 2  /  Wavefront Behavior',
          title: 'Refractive Index Reference & Practice Notes',
          paragraphs: [
            'Understanding relative optical density explains everyday phenomena such as mirages over warm asphalt, the apparent shallowness of swimming pools, and signal confinement inside fiber-optic cables.',
            'Vacuum has an exact refractive index of 1.000, air at standard temperature and pressure is approximately 1.0003, pure water is 1.333, crown glass is roughly 1.52, and diamond measures 2.42.',
            'When searching inside this document, try keywords like prism, refraction, dispersion, wavelength, or Snell law to verify real phrase highlighting across pages.',
          ],
          calloutTitle: 'Study Review Checklist',
          calloutLines: [
            '1. Sketch the normal line before measuring incidence or refraction angles.',
            '2. Identify whether light slows down (bends toward normal) or speeds up.',
            '3. Check for total internal reflection whenever n1 > n2.',
          ],
        },
        {
          kicker: 'Chapter 3  /  Optical Reading Comfort',
          title: 'Exam Summary & Reading Tips',
          paragraphs: [
            'Long evening study sessions benefit from reducing high-contrast glare on white textbook pages. Eye Comfort mode warms the spectrum gradually while preserving original hues for laboratory diagrams.',
            'Full PDF Color Inversion flips every pixel luminance channel so scanned monochrome problem sets and photographed lecture notes become effortless to review in low-light rooms.',
            'All reading appearance adjustments remain strictly non-destructive: your original PDF file bytes are never altered, overwritten, or re-saved.',
          ],
        },
      ],
      'Optics & Light Refraction — Study Guide'
    );
  } else {
    const img = await fetchJpegInfo(ARCH_IMAGE_URL);
    buf = buildPdfDocument(
      [
        {
          kicker: 'Monograph  /  Spatial Studies',
          title: 'Classical Library Architecture',
          subtitle: 'Proportional geometry, natural daylighting, and vaulted reading room acoustics.',
          paragraphs: [
            'Historic civic and university reading rooms were engineered around two enduring goals: bringing steady diffuse daylight to wooden study tables and shaping acoustic silence without mechanical absorption panels.',
            'Tall clerestory windows and central skylights minimize sharp shadows across printed pages while perimeter bookcases naturally scatter mid-frequency reverberation across thousands of cloth-bound spines.',
          ],
          calloutTitle: 'Architectural Elements Examined',
          calloutLines: [
            'Coffered barrel vaulting for balanced structural loads and sound diffusion',
            'Double-height perimeter galleries maximizing shelving per floor area',
            'Central skylight oculus supplying glare-free zenithal daylight',
          ],
        },
        {
          kicker: 'Plate 2.1  /  Cross-Section Engraving',
          title: 'Transverse Section of the Main Reading Hall',
          imageBytes: img?.bytes,
          imageWidth: img?.width,
          imageHeight: img?.height,
          imageCaption: 'Figure 2.1: Detailed transverse cross-section engraving illustrating the coffered dome, upper gallery balcony, reading tables, and basement archival vault.',
          paragraphs: [
            'Notice how Sepia, Grayscale, and Dark modes render delicate line engravings with crisp tonal separation. Use the intensity slider to fine-tune contrast for your ambient room lighting.',
          ],
        },
        {
          kicker: 'Section 3  /  Archival Preservation',
          title: 'Daylight Control & Reader Ergonomics',
          paragraphs: [
            'Paper collections require stable relative humidity and controlled ultraviolet exposure. Reading desks were commonly oriented perpendicular to window bays so scholars never faced direct glare while keeping page margins evenly illuminated.',
            'Digital reading tools borrow directly from these physical lessons: balanced contrast, warm paper temperatures during dusk hours, and quiet distraction-free margins support sustained comprehension.',
          ],
        },
      ],
      'Classical Library Architecture — Monograph'
    );
  }

  cache.set(key, buf);
  return buf.slice(0);
}
