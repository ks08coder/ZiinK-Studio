/**
 * ZiinK Studio PDF — Client-Side Document Suite Engine
 * ----------------------------------------------------------------------------
 * Real local-first operations built strictly on installed browser libraries
 * (pdf-lib, jszip, docx, mammoth). No network uploads, no fake stubs.
 *
 * Honest Browser Limits (never faked):
 * - True AES-256 PDF encryption / password-protected decryption requires a
 *   WebCrypto/WASM PDF security worker (pdf-lib 1.17.1 does not implement it).
 * - Multi-language scanned PDF OCR requires a Tesseract WASM or Vision worker.
 * - Scannable QR matrix generation requires a dedicated QR encoder package.
 */

import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { Document, Packer, Paragraph, PageBreak, TextRun, HeadingLevel } from 'docx';
import mammoth from 'mammoth';
import { parseSplitGroups } from './pdfOperations';

// ── 1. Organize Operations ─────────────────────────────────────────────────

export async function reversePdfPages(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const reversed = [...src.getPageIndices()].reverse();
  const copied = await out.copyPages(src, reversed);
  for (const p of copied) out.addPage(p);
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function buildNUpExtended(
  bytes: Uint8Array,
  perSheet: 2 | 4 | 6 | 9 | 16 = 4
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const indices = src.getPageIndices();
  const layout: Record<2 | 4 | 6 | 9 | 16, { cols: number; rows: number; w: number; h: number }> = {
    2: { cols: 2, rows: 1, w: 792, h: 612 },
    4: { cols: 2, rows: 2, w: 612, h: 792 },
    6: { cols: 3, rows: 2, w: 792, h: 612 },
    9: { cols: 3, rows: 3, w: 612, h: 792 },
    16: { cols: 4, rows: 4, w: 612, h: 792 },
  };
  const cfg = layout[perSheet];
  const pad = 14;
  const cellW = (cfg.w - pad * (cfg.cols + 1)) / cfg.cols;
  const cellH = (cfg.h - pad * (cfg.rows + 1)) / cfg.rows;

  for (let i = 0; i < indices.length; i += perSheet) {
    const sheet = out.addPage([cfg.w, cfg.h]);
    for (let j = 0; j < perSheet && i + j < indices.length; j++) {
      const srcPage = src.getPage(indices[i + j]);
      if (!srcPage.node.Contents()) continue; // Blank page safe
      const embedded = await out.embedPage(srcPage);
      const scale = Math.min(cellW / embedded.width, cellH / embedded.height);
      const dw = embedded.width * scale;
      const dh = embedded.height * scale;
      const c = j % cfg.cols;
      const r = Math.floor(j / cfg.cols);
      const x = pad + c * (cellW + pad) + (cellW - dw) / 2;
      const y = cfg.h - pad - (r + 1) * cellH - r * pad + (cellH - dh) / 2;
      sheet.drawPage(embedded, { x, y, width: dw, height: dh });
    }
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

/**
 * Saddle-stitch fold-and-staple booklet imposition.
 * Pads page count up to a multiple of 4 and pairs outer-to-inner spreads on landscape sheets.
 */
export async function buildBookletImpositionPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const n = src.getPageCount();
  const paddedCount = Math.max(4, Math.ceil(n / 4) * 4);
  const out = await PDFDocument.create();
  const sheetW = 792;
  const sheetH = 612;
  const pad = 12;
  const halfW = (sheetW - pad * 3) / 2;
  const cellH = sheetH - pad * 2;

  const drawSlot = async (sheet: ReturnType<PDFDocument['addPage']>, pageIdx: number, slot: 0 | 1) => {
    if (pageIdx < 0 || pageIdx >= n) return;
    const srcPage = src.getPage(pageIdx);
    if (!srcPage.node.Contents()) return;
    const embedded = await out.embedPage(srcPage);
    const scale = Math.min(halfW / embedded.width, cellH / embedded.height);
    const dw = embedded.width * scale;
    const dh = embedded.height * scale;
    const x = pad + slot * (halfW + pad) + (halfW - dw) / 2;
    const y = pad + (cellH - dh) / 2;
    sheet.drawPage(embedded, { x, y, width: dw, height: dh });
  };

  let lo = 0;
  let hi = paddedCount - 1;
  let front = true;
  while (lo < hi) {
    const sheet = out.addPage([sheetW, sheetH]);
    if (front) {
      await drawSlot(sheet, hi, 0);
      await drawSlot(sheet, lo, 1);
    } else {
      await drawSlot(sheet, lo, 0);
      await drawSlot(sheet, hi, 1);
    }
    lo += 1;
    hi -= 1;
    front = !front;
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function splitPdfToZipByCount(
  bytes: Uint8Array,
  pagesPerChunk: number,
  baseName = 'document'
): Promise<{ zipBytes: Uint8Array; fileCount: number }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const step = Math.max(1, Math.min(total, Math.floor(pagesPerChunk)));
  const zip = new JSZip();
  let fileCount = 0;
  for (let start = 0; start < total; start += step) {
    const end = Math.min(total, start + step);
    const chunk = await PDFDocument.create();
    const idxs = Array.from({ length: end - start }, (_, k) => start + k);
    const copied = await chunk.copyPages(src, idxs);
    for (const p of copied) chunk.addPage(p);
    const saved = await chunk.save({ useObjectStreams: true });
    fileCount += 1;
    zip.file(`${baseName}_part${String(fileCount).padStart(2, '0')}_p${start + 1}-${end}.pdf`, saved);
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return { zipBytes, fileCount };
}

export async function splitPdfToZipByRanges(
  bytes: Uint8Array,
  expr: string,
  baseName = 'document'
): Promise<{ zipBytes: Uint8Array; fileCount: number }> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const groups = parseSplitGroups(expr, src.getPageCount());
  const zip = new JSZip();
  let fileCount = 0;
  for (const grp of groups) {
    const chunk = await PDFDocument.create();
    const copied = await chunk.copyPages(src, grp);
    for (const p of copied) chunk.addPage(p);
    const saved = await chunk.save({ useObjectStreams: true });
    fileCount += 1;
    zip.file(`${baseName}_part${String(fileCount).padStart(2, '0')}_p${grp[0] + 1}-${grp[grp.length - 1] + 1}.pdf`, saved);
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return { zipBytes, fileCount };
}

export async function resizeAllPdfPages(
  bytes: Uint8Array,
  preset: 'a4' | 'a5' | 'a3' | 'letter' | 'legal'
): Promise<Uint8Array> {
  const dims: Record<typeof preset, [number, number]> = {
    a3: [841.89, 1190.55],
    a4: [595.28, 841.89],
    a5: [419.53, 595.28],
    letter: [612, 792],
    legal: [612, 1008],
  };
  const [tw, th] = dims[preset];
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  for (const idx of src.getPageIndices()) {
    const srcPage = src.getPage(idx);
    const page = out.addPage([tw, th]);
    if (!srcPage.node.Contents()) continue;
    const embedded = await out.embedPage(srcPage);
    const scale = Math.min(tw / embedded.width, th / embedded.height);
    const dw = embedded.width * scale;
    const dh = embedded.height * scale;
    page.drawPage(embedded, {
      x: (tw - dw) / 2,
      y: (th - dh) / 2,
      width: dw,
      height: dh,
    });
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

// ── 2. Convert Operations (PDF <-> DOCX, TXT/MD/HTML -> PDF) ──────────────

function wrapPlainLine(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    if (cur.length + 1 + words[i].length <= maxChars) {
      cur += ` ${words[i]}`;
    } else {
      lines.push(cur);
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines;
}

export async function buildPdfFromTextOrMarkdown(
  content: string,
  title: string,
  kind: 'txt' | 'md' | 'html'
): Promise<Uint8Array> {
  let plain = content;
  if (kind === 'html') {
    plain = content
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<\/?(p|div|br|h[1-6]|li|tr)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
  }
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const fReg = await pdf.embedFont(StandardFonts.Helvetica);
  const fBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pw = 612;
  const ph = 792;
  const margin = 52;
  const usableW = pw - margin * 2;
  let page = pdf.addPage([pw, ph]);
  let y = ph - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([pw, ph]);
      y = ph - margin;
    }
  };

  for (const rawLine of plain.replace(/\r\n/g, '\n').split('\n')) {
    const clean = rawLine.replace(/[^\x20-\x7E]/g, ' ');
    const mdHeading = kind === 'md' ? /^(#{1,3})\s+(.*)$/.exec(clean) : null;
    if (mdHeading) {
      const level = mdHeading[1].length;
      const fs = level === 1 ? 18 : level === 2 ? 14 : 12;
      ensureSpace(fs * 2.1);
      y -= fs * 0.4;
      page.drawText(mdHeading[2].trim(), { x: margin, y, size: fs, font: fBold, color: rgb(0.08, 0.14, 0.2) });
      y -= fs * 1.45;
      continue;
    }
    const maxChars = Math.max(40, Math.floor(usableW / 5.9));
    for (const wrapped of wrapPlainLine(clean, maxChars)) {
      ensureSpace(15);
      if (wrapped) {
        page.drawText(wrapped, { x: margin, y, size: 10.5, font: fReg, color: rgb(0.14, 0.16, 0.2) });
      }
      y -= 14.5;
    }
  }
  return new Uint8Array(await pdf.save({ useObjectStreams: true }));
}

export async function extractDocxToPdfBytes(docxBytes: Uint8Array, title = 'Document'): Promise<Uint8Array> {
  const arrBuf = docxBytes.buffer.slice(docxBytes.byteOffset, docxBytes.byteOffset + docxBytes.byteLength) as ArrayBuffer;
  const res = await mammoth.extractRawText({ arrayBuffer: arrBuf });
  return buildPdfFromTextOrMarkdown(res.value || title, title, 'txt');
}

export async function buildDocxFromPdfTexts(pageTexts: string[], title = 'Document'): Promise<Uint8Array> {
  const children: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
    }),
  ];
  pageTexts.forEach((raw, idx) => {
    if (idx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    children.push(
      new Paragraph({
        text: `Page ${idx + 1}`,
        heading: HeadingLevel.HEADING_2,
        spacing: { after: 120 },
      })
    );
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      children.push(new Paragraph({ children: [new TextRun({ text: '(No selectable text on this page)', italics: true })] }));
    } else {
      for (const line of lines) {
        children.push(new Paragraph({ children: [new TextRun(line)], spacing: { after: 100 } }));
      }
    }
  });
  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

// ── 3. Security Operations (Real Sanitize, Flatten, Unlock Read-Only Forms) ──

export async function sanitizePdfBytes(bytes: Uint8Array): Promise<{ bytes: Uint8Array; removedItems: string[] }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const removedItems: string[] = [];

  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('ZiinK Studio PDF');
  removedItems.push('Metadata fields');

  const catalog = doc.catalog;
  for (const keyName of ['OpenAction', 'AA', 'JavaScript', 'JS'] as const) {
    const key = PDFName.of(keyName);
    if (catalog.has(key)) {
      catalog.delete(key);
      removedItems.push(`/${keyName}`);
    }
  }
  const names = catalog.get(PDFName.of('Names')) as unknown as {
    delete?: (k: PDFName) => void;
    has?: (k: PDFName) => boolean;
  } | undefined;
  if (names && typeof names.has === 'function' && typeof names.delete === 'function') {
    for (const nk of ['JavaScript', 'EmbeddedFiles'] as const) {
      if (names.has(PDFName.of(nk))) {
        names.delete(PDFName.of(nk));
        removedItems.push(`/Names/${nk}`);
      }
    }
  }

  // Also strip page-level Additional Actions (/AA)
  let pageAaCount = 0;
  for (const p of doc.getPages()) {
    const aaKey = PDFName.of('AA');
    if (p.node.has(aaKey)) {
      p.node.delete(aaKey);
      pageAaCount += 1;
    }
  }
  if (pageAaCount > 0) removedItems.push(`${pageAaCount} page /AA trigger(s)`);

  return { bytes: new Uint8Array(await doc.save({ useObjectStreams: true })), removedItems };
}

export async function flattenAcroFormsBytes(bytes: Uint8Array): Promise<{ bytes: Uint8Array; fieldCount: number }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const fieldCount = form.getFields().length;
  if (fieldCount > 0) {
    form.flatten();
  }
  return { bytes: new Uint8Array(await doc.save({ useObjectStreams: true })), fieldCount };
}

export async function unlockReadOnlyAcroForms(bytes: Uint8Array): Promise<{ bytes: Uint8Array; unlockedCount: number }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  let unlockedCount = 0;
  for (const field of form.getFields()) {
    if (field.isReadOnly()) {
      field.enableReadOnly(); // ensure method exists
      field.disableReadOnly();
      unlockedCount += 1;
    }
  }
  return { bytes: new Uint8Array(await doc.save({ useObjectStreams: true })), unlockedCount };
}

// ── 4. Extras (Bates, Overlay/Underlay, Blank Detection, Image Watermark) ──

export interface BatesOptions {
  prefix: string;
  suffix: string;
  startNumber: number;
  padding: number;
  position: 'bottom_right' | 'bottom_left' | 'top_right' | 'top_left';
}

export async function stampBatesNumbersOnPdf(bytes: Uint8Array, opts: BatesOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.CourierBold);
  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    const { width, height } = p.getSize();
    const num = String(Math.max(0, opts.startNumber) + idx).padStart(Math.max(1, Math.min(10, opts.padding)), '0');
    const stamp = `${opts.prefix}${num}${opts.suffix}`;
    const fs = 10;
    const tw = font.widthOfTextAtSize(stamp, fs);
    const x = opts.position.includes('right') ? width - tw - 24 : 24;
    const y = opts.position.includes('top') ? height - 26 : 18;
    p.drawText(stamp, { x, y, size: fs, font, color: rgb(0.1, 0.2, 0.35) });
  });
  return new Uint8Array(await doc.save({ useObjectStreams: true }));
}

export async function overlayOrUnderlayPdf(
  baseBytes: Uint8Array,
  layerBytes: Uint8Array,
  mode: 'overlay' | 'underlay',
  opacity = 0.75
): Promise<Uint8Array> {
  const base = await PDFDocument.load(baseBytes, { ignoreEncryption: true });
  const layer = await PDFDocument.load(layerBytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const baseCount = base.getPageCount();
  const layerCount = Math.max(1, layer.getPageCount());

  for (let i = 0; i < baseCount; i++) {
    const basePage = base.getPage(i);
    const { width, height } = basePage.getSize();
    const target = out.addPage([width, height]);
    const layerIdx = Math.min(i, layerCount - 1);
    const layerPage = layer.getPage(layerIdx);

    const drawEmbedded = async (srcP: typeof basePage, op: number) => {
      if (!srcP.node.Contents()) return;
      const emb = await out.embedPage(srcP);
      const sc = Math.min(width / emb.width, height / emb.height);
      target.drawPage(emb, {
        x: (width - emb.width * sc) / 2,
        y: (height - emb.height * sc) / 2,
        width: emb.width * sc,
        height: emb.height * sc,
        opacity: op,
      });
    };

    if (mode === 'underlay') {
      await drawEmbedded(layerPage, opacity);
      await drawEmbedded(basePage, 1);
    } else {
      await drawEmbedded(basePage, 1);
      await drawEmbedded(layerPage, opacity);
    }
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function stampImageWatermarkOnPdf(
  bytes: Uint8Array,
  imgBytes: Uint8Array,
  mime: string,
  opacity = 0.25,
  rotationDeg = 0
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const img = mime.includes('png') ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
  for (const p of doc.getPages()) {
    const { width, height } = p.getSize();
    const targetW = Math.min(width * 0.45, img.width);
    const targetH = targetW * (img.height / Math.max(1, img.width));
    p.drawImage(img, {
      x: (width - targetW) / 2,
      y: (height - targetH) / 2,
      width: targetW,
      height: targetH,
      opacity: Math.max(0.05, Math.min(1, opacity)),
      rotate: degrees(rotationDeg),
    });
  }
  return new Uint8Array(await doc.save({ useObjectStreams: true }));
}

// ── 5. Inspector (Diagnostics JSON, Text Compare, Pipeline & Batch ZIP) ────

export interface PdfDiagnosticsReport {
  fileName: string;
  byteSize: number;
  pageCount: number;
  formFieldCount: number;
  title: string;
  author: string;
  subject: string;
  creator: string;
  producer: string;
  pages: Array<{ index: number; widthPt: number; heightPt: number; rotationDeg: number; hasContents: boolean }>;
  detectedFonts: string[];
  generatedAt: string;
}

export async function inspectPdfDiagnostics(
  bytes: Uint8Array,
  fileName: string,
  detectedFonts: string[] = []
): Promise<PdfDiagnosticsReport> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const form = doc.getForm();
  return {
    fileName,
    byteSize: bytes.byteLength,
    pageCount: doc.getPageCount(),
    formFieldCount: form.getFields().length,
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pages: doc.getPages().map((p, idx) => {
      const s = p.getSize();
      return {
        index: idx + 1,
        widthPt: Number(s.width.toFixed(1)),
        heightPt: Number(s.height.toFixed(1)),
        rotationDeg: p.getRotation().angle,
        hasContents: Boolean(p.node.Contents()),
      };
    }),
    detectedFonts,
    generatedAt: new Date().toISOString(),
  };
}

export interface PdfCompareResult {
  nameA: string;
  nameB: string;
  pagesA: number;
  pagesB: number;
  identicalCount: number;
  changedPages: Array<{ page: number; addedLines: string[]; removedLines: string[] }>;
}

export function comparePdfTexts(
  textsA: string[],
  textsB: string[],
  nameA: string,
  nameB: string
): PdfCompareResult {
  const maxPages = Math.max(textsA.length, textsB.length);
  let identicalCount = 0;
  const changedPages: PdfCompareResult['changedPages'] = [];

  for (let i = 0; i < maxPages; i++) {
    const aLines = (textsA[i] || '').split(/\r?\n|\.\s+/).map((l) => l.trim().replace(/\.$/, '')).filter(Boolean);
    const bLines = (textsB[i] || '').split(/\r?\n|\.\s+/).map((l) => l.trim().replace(/\.$/, '')).filter(Boolean);
    const setA = new Set(aLines);
    const setB = new Set(bLines);
    const addedLines = bLines.filter((l) => !setA.has(l)).slice(0, 12);
    const removedLines = aLines.filter((l) => !setB.has(l)).slice(0, 12);
    if (addedLines.length === 0 && removedLines.length === 0) {
      identicalCount += 1;
    } else {
      changedPages.push({ page: i + 1, addedLines, removedLines });
    }
  }
  return { nameA, nameB, pagesA: textsA.length, pagesB: textsB.length, identicalCount, changedPages };
}

export type PipelineStepId = 'reverse' | 'bates' | 'sanitize' | 'flatten' | 'compress';

export interface PipelinePreset {
  id: string;
  name: string;
  steps: PipelineStepId[];
  batesPrefix?: string;
}

export async function runPdfPipeline(
  inputBytes: Uint8Array,
  steps: PipelineStepId[],
  opts?: { batesPrefix?: string; batesStart?: number }
): Promise<{ bytes: Uint8Array; log: string[] }> {
  let cur = inputBytes;
  const log: string[] = [];
  for (const step of steps) {
    if (step === 'reverse') {
      cur = await reversePdfPages(cur);
      log.push('Reversed page order');
    } else if (step === 'bates') {
      cur = await stampBatesNumbersOnPdf(cur, {
        prefix: opts?.batesPrefix || 'ZK-',
        suffix: '',
        startNumber: opts?.batesStart || 1,
        padding: 4,
        position: 'bottom_right',
      });
      log.push(`Stamped Bates (${opts?.batesPrefix || 'ZK-'}0001…)`);
    } else if (step === 'sanitize') {
      const r = await sanitizePdfBytes(cur);
      cur = r.bytes;
      log.push(`Sanitized (${r.removedItems.join(', ')})`);
    } else if (step === 'flatten') {
      const r = await flattenAcroFormsBytes(cur);
      cur = r.bytes;
      log.push(`Flattened forms (${r.fieldCount} fields)`);
    } else if (step === 'compress') {
      const doc = await PDFDocument.load(cur, { ignoreEncryption: true });
      cur = new Uint8Array(await doc.save({ useObjectStreams: true }));
      log.push('Compressed object streams');
    }
  }
  return { bytes: cur, log };
}

export async function runBatchPdfToZip(
  files: Array<{ name: string; bytes: Uint8Array }>,
  steps: PipelineStepId[],
  batesPrefix = 'ZK-'
): Promise<{ zipBytes: Uint8Array; processed: number }> {
  const zip = new JSZip();
  let processed = 0;
  for (const f of files) {
    const out = await runPdfPipeline(f.bytes, steps, { batesPrefix });
    const base = f.name.replace(/\.pdf$/i, '');
    zip.file(`${base}_processed.pdf`, out.bytes);
    processed += 1;
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return { zipBytes, processed };
}

export function isCanvasPageBlank(rgba: Uint8ClampedArray, whiteThreshold = 246, inkRatioLimit = 0.004): boolean {
  const totalPixels = rgba.length / 4;
  if (totalPixels === 0) return true;
  let nonWhite = 0;
  // Stride by 4 pixels for fast scanning without freezing main thread
  const step = 16;
  let sampled = 0;
  for (let i = 0; i < rgba.length; i += step) {
    sampled += 1;
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    if (lum < whiteThreshold) nonWhite += 1;
  }
  return nonWhite / Math.max(1, sampled) <= inkRatioLimit;
}
