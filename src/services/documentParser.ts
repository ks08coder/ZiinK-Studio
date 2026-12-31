import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import type { SourceChunk } from '../types/domain';
import { uid } from './storage';

// Configure PDF.js worker using Vite asset URL so it works offline & in production
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface ParsedPdfHandle {
  fileName: string;
  pageCount: number;
  doc: pdfjsLib.PDFDocumentProxy;
}

export interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
  text: string;
}

export function parsePageRangeExpression(expr: string, maxPages: number): number[] {
  const clean = expr.trim();
  if (!clean) {
    return Array.from({ length: maxPages }, (_, i) => i + 1);
  }
  const set = new Set<number>();
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      let start = Number(rangeMatch[1]);
      let end = Number(rangeMatch[2]);
      if (start > end) [start, end] = [end, start];
      for (let i = Math.max(1, start); i <= Math.min(maxPages, end); i++) {
        set.add(i);
      }
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= maxPages) set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export async function openPdfFile(file: File): Promise<ParsedPdfHandle> {
  const arrayBuffer = await file.arrayBuffer();
  try {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const doc = await loadingTask.promise;
    return {
      fileName: file.name,
      pageCount: doc.numPages,
      doc,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('password')) {
      throw new Error('This PDF is password-protected or encrypted and cannot be read.');
    }
    throw new Error(`Could not open PDF (${msg}). Make sure the file is valid and uncorrupted.`);
  }
}

export async function renderPdfThumbnail(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 180
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = targetWidth / vp1.width;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas.toDataURL('image/jpeg', 0.72);
}

export async function extractPdfPages(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNumbers: number[],
  renderImages: boolean,
  maxWidth = 960
): Promise<{ pages: RenderedPdfPage[]; chunks: SourceChunk[]; rawText: string }> {
  const pages: RenderedPdfPage[] = [];
  const chunks: SourceChunk[] = [];

  for (const num of pageNumbers) {
    const page = await doc.getPage(num);
    const textContent = await page.getTextContent();
    const text = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    let dataUrl = '';
    let width = 612;
    let height = 792;

    if (renderImages) {
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.min(1.8, maxWidth / vp1.width);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      }
      width = Math.round(viewport.width);
      height = Math.round(viewport.height);
    }

    pages.push({ pageNumber: num, dataUrl, width, height, text });
    chunks.push({
      id: uid('pdfpg'),
      label: `Page ${num}`,
      text: text || `[Scanned or image-only PDF page ${num} — no embedded text layer detected]`,
    });
  }

  const rawText = chunks.map((c) => `${c.label}: ${c.text}`).join('\n\n');
  return { pages, chunks, rawText };
}

import {
  MAX_ARCHIVE_ENTRIES,
  MAX_RAW_DOC_BYTES,
  MAX_XML_ENTRY_BYTES,
  computeContentFingerprint,
  detectDangerousXmlPayload,
  detectMacroOrExecutableEntry,
  isSafeArchivePath,
  sanitizeXmlPlainText,
  validateArchiveSecurity,
} from './docSecurity';

export {
  MAX_ARCHIVE_ENTRIES,
  MAX_RAW_DOC_BYTES,
  MAX_XML_ENTRY_BYTES,
  computeContentFingerprint,
  detectDangerousXmlPayload,
  detectMacroOrExecutableEntry,
  isSafeArchivePath,
  sanitizeXmlPlainText,
  validateArchiveSecurity,
};

export async function parseDocxFile(
  file: File
): Promise<{ chunks: SourceChunk[]; rawText: string; originalHash?: string; editableHash?: string }> {
  if (/\.docm$/i.test(file.name)) {
    throw new Error('Macro-enabled Word documents (.docm) are blocked for security. Convert to .docx first.');
  }
  const arrayBuffer = await file.arrayBuffer();
  validateArchiveSecurity([], arrayBuffer.byteLength);
  const originalHash = computeContentFingerprint(new Uint8Array(arrayBuffer));

  // Pre-scan zip entries for path traversal, macros, and XXE before handing to mammoth
  const zip = await JSZip.loadAsync(arrayBuffer);
  const entries = Object.keys(zip.files);
  validateArchiveSecurity(entries, arrayBuffer.byteLength);
  for (const entryName of entries) {
    if (/\.xml$/i.test(entryName) && !zip.files[entryName].dir) {
      const xml = await zip.files[entryName].async('string');
      if (xml.length > MAX_XML_ENTRY_BYTES) {
        throw new Error(`XML entry ${entryName} exceeds size safety limit.`);
      }
      const threat = detectDangerousXmlPayload(xml);
      if (threat) throw new Error(threat);
    }
  }

  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = (result.value || '').trim();
  if (!text) {
    throw new Error('This DOCX file contains no readable text.');
  }
  const parsed = chunkTextBySize(text, 'Section', 2400);
  return { ...parsed, originalHash, editableHash: computeContentFingerprint(parsed.rawText) };
}

export async function parsePptxFile(
  file: File
): Promise<{ chunks: SourceChunk[]; rawText: string; originalHash?: string; editableHash?: string }> {
  if (/\.pptm$/i.test(file.name)) {
    throw new Error('Macro-enabled PowerPoint files (.pptm) are blocked for security. Convert to .pptx first.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const originalHash = computeContentFingerprint(new Uint8Array(arrayBuffer));
  const zip = await JSZip.loadAsync(arrayBuffer);
  const allEntries = Object.keys(zip.files);
  validateArchiveSecurity(allEntries, arrayBuffer.byteLength);

  const slideFiles = allEntries
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  if (slideFiles.length === 0) {
    throw new Error('No slides found in this PPTX file.');
  }

  const chunks: SourceChunk[] = [];
  for (const name of slideFiles) {
    const xml = await zip.files[name].async('string');
    if (xml.length > MAX_XML_ENTRY_BYTES) {
      throw new Error(`Slide ${name} exceeds size safety limit.`);
    }
    const threat = detectDangerousXmlPayload(xml);
    if (threat) throw new Error(threat);
    const slideNum = name.match(/slide(\d+)\.xml/i)?.[1] || '?';
    const matches = xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [];
    const text = sanitizeXmlPlainText(matches.join(' '));
    if (text) {
      chunks.push({
        id: uid('slide'),
        label: `Slide ${slideNum}`,
        text,
      });
    }
  }

  if (chunks.length === 0) {
    throw new Error('No readable text found inside the slides.');
  }
  const rawText = chunks.map((c) => `${c.label}: ${c.text}`).join('\n\n');
  return { chunks, rawText, originalHash, editableHash: computeContentFingerprint(rawText) };
}

export function chunkTextBySize(
  text: string,
  prefix = 'Section',
  chunkSize = 2400
): { chunks: SourceChunk[]; rawText: string } {
  const clean = text.trim();
  const chunks: SourceChunk[] = [];
  if (!clean) return { chunks: [], rawText: '' };
  for (let i = 0; i < clean.length; i += chunkSize) {
    chunks.push({
      id: uid('sec'),
      label: `${prefix} ${Math.floor(i / chunkSize) + 1}`,
      text: clean.slice(i, i + chunkSize),
    });
  }
  return { chunks, rawText: clean };
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
