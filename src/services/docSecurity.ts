/**
 * Pure, zero-dependency document archive & XML security validators.
 * Shared by browser document importers and Node.js verification scripts.
 */

export const MAX_ARCHIVE_ENTRIES = 600;
export const MAX_XML_ENTRY_BYTES = 8 * 1024 * 1024;
export const MAX_RAW_DOC_BYTES = 40 * 1024 * 1024;

export function isSafeArchivePath(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return false;
  if (normalized.includes('\0')) return false;
  const parts = normalized.split('/');
  return !parts.some((p) => p === '..');
}

export function detectDangerousXmlPayload(xml: string): string | null {
  if (/<!DOCTYPE\s+/i.test(xml) || /<!ENTITY\s+/i.test(xml)) {
    return 'Blocked XML containing DOCTYPE/ENTITY declarations (XXE/entity-expansion guard).';
  }
  if (/<\s*script[\s>]/i.test(xml) || /javascript:/i.test(xml) || /\bon[a-z]+\s*=/i.test(xml)) {
    return 'Blocked document containing embedded script or inline event handler.';
  }
  return null;
}

export function detectMacroOrExecutableEntry(entryPath: string): boolean {
  return /(vbaProject\.bin|macros\/|\.vbs$|\.js$|\.exe$|\.ps1$|\.bat$)/i.test(entryPath);
}

export function sanitizeXmlPlainText(raw: string): string {
  return raw
    .replace(/<\s*script[\s\S]*?<\/\s*script\s*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeContentFingerprint(input: string | Uint8Array): string {
  let h = 2166136261 >>> 0;
  if (typeof input === 'string') {
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
  } else {
    for (let i = 0; i < input.length; i++) {
      h ^= input[i];
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return `zkdoc-${h.toString(16).padStart(8, '0')}`;
}

export function validateArchiveSecurity(fileNames: string[], totalBytes: number): void {
  if (totalBytes > MAX_RAW_DOC_BYTES) {
    throw new Error(`Document exceeds ${Math.round(MAX_RAW_DOC_BYTES / (1024 * 1024))}MB safety cap.`);
  }
  if (fileNames.length > MAX_ARCHIVE_ENTRIES) {
    throw new Error(`Archive contains too many entries (${fileNames.length} > ${MAX_ARCHIVE_ENTRIES}).`);
  }
  for (const name of fileNames) {
    if (!isSafeArchivePath(name)) {
      throw new Error(`Blocked unsafe archive path traversal entry: ${name}`);
    }
    if (detectMacroOrExecutableEntry(name)) {
      throw new Error(`Blocked macro or executable payload inside document: ${name}`);
    }
  }
}
