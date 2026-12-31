/**
 * ZiinK Studio — Honest Capability-Tiered PDF Matrix
 * -------------------------------------------------
 * Explicitly labels every PDF feature by its REAL execution reality in the
 * browser/Node stack. Never fakes PDF/A-X-UA certification, PKI/CA signing,
 * or server-side Office conversion where a native binary/worker is required.
 */

export type PdfExecutionTier =
  | 'native_client'
  | 'native_server'
  | 'client_approximation'
  | 'external_worker_required'
  | 'stub_hook';

export interface PdfCapabilityEntry {
  id: string;
  category:
    | 'Core & File'
    | 'Page Ops'
    | 'Text & Media'
    | 'Annotations & Stamps'
    | 'Signatures & Forms'
    | 'Search & Extract'
    | 'Conversions'
    | 'Optimize & Security'
    | 'View & History'
    | 'AI PDF Tools'
    | 'Standards & Enterprise';
  name: string;
  tier: PdfExecutionTier;
  notes: string;
}

export const PDF_EXECUTION_TIER_LABELS: Record<PdfExecutionTier, string> = {
  native_client: 'Native Client (pdf.js / pdf-lib)',
  native_server: 'Native Server (Express)',
  client_approximation: 'Client Approximation',
  external_worker_required: 'External Worker / Service Required',
  stub_hook: 'Schema / API Hook Only',
};

export const PDF_CAPABILITY_MATRIX: PdfCapabilityEntry[] = [
  // Core & File
  { id: 'open_view', category: 'Core & File', name: 'Open, View, Zoom, Fit, Single/Two-Page/Continuous', tier: 'native_client', notes: 'Rendered locally with pdfjs-dist.' },
  { id: 'create_save', category: 'Core & File', name: 'Create, Edit, Save, Save As, Export, Import', tier: 'native_client', notes: 'Built with pdf-lib; preserves Original fingerprint copy.' },
  { id: 'drag_drop_recent', category: 'Core & File', name: 'Drag-and-Drop, Templates, Recents, Favorites, Page Sizes', tier: 'native_client', notes: 'Local IndexedDB workspace persistence.' },

  // Page Ops
  { id: 'merge_split', category: 'Page Ops', name: 'Merge, Split, Combine', tier: 'native_client', notes: 'Real pdf-lib PDFDocument page copying.' },
  { id: 'page_ops', category: 'Page Ops', name: 'Extract (p.N), Delete, Reorder, Duplicate, Rotate, Crop, Resize, Insert, Replace, Move', tier: 'native_client', notes: 'Single-page Extract p.N & page transformations run locally.' },

  // Text & Media
  { id: 'text_overlay', category: 'Text & Media', name: 'Add/Edit/Delete/Format Text (font, size, color, bold/italic/underline/strike, align, highlight)', tier: 'native_client', notes: 'New overlay text & highlights are native; editing pre-baked glyph streams is a client approximation.' },
  { id: 'text_stream_reflow', category: 'Text & Media', name: 'Arbitrary Existing-Glyph Stream Reflow', tier: 'client_approximation', notes: 'Overlays whiteout/replacement box on existing rasterized or encoded text.' },
  { id: 'images', category: 'Text & Media', name: 'Images (add, edit, replace, resize, crop, rotate, move, delete)', tier: 'native_client', notes: 'Embeds PNG/JPG directly via pdf-lib.' },

  // Annotations & Stamps
  { id: 'shapes_freehand', category: 'Annotations & Stamps', name: 'Shapes, Lines, Arrows, Rectangles, Circles, Freehand Ink', tier: 'native_client', notes: 'Coalesced strokes & vector shapes burned cleanly on export.' },
  { id: 'notes_stamps', category: 'Annotations & Stamps', name: 'Sticky Notes, Comments, Annotations, Stamps', tier: 'native_client', notes: 'Stored as workspace annotations & flattened on export.' },
  { id: 'watermarks_headers', category: 'Annotations & Stamps', name: 'Watermarks, Page Numbers, Headers/Footers, Bates Numbers', tier: 'native_client', notes: 'Batch stamped via pdf-lib drawText.' },
  { id: 'links_bookmarks_toc', category: 'Annotations & Stamps', name: 'Hyperlinks, Bookmarks, Table of Contents', tier: 'client_approximation', notes: 'Interactive outline & links in viewer; full PDF outline tree export is limited.' },

  // Signatures & Forms
  { id: 'e_signatures', category: 'Signatures & Forms', name: 'Electronic Signatures (draw, type, upload, initials)', tier: 'native_client', notes: 'Embedded as crisp vector/PNG signature appearance.' },
  { id: 'pki_ca_signing', category: 'Signatures & Forms', name: 'Cryptographic PKI / CA Digital Signatures & Verification', tier: 'external_worker_required', notes: 'Requires HSM/PKI certificate authority backend; hook stub only.' },
  { id: 'forms', category: 'Signatures & Forms', name: 'Forms (fill, create, edit fields, reset, import/export JSON)', tier: 'native_client', notes: 'Reads/writes AcroForm fields via pdf-lib.' },

  // Search & Extract
  { id: 'search_extract', category: 'Search & Extract', name: 'Search, Find/Replace, Select, Copy, Extract Text/Links/Metadata', tier: 'native_client', notes: 'Real pdf.js textLayer + metadata extraction.' },
  { id: 'extract_tables_ocr', category: 'Search & Extract', name: 'Scanned Image OCR & Complex Table Reconstruction', tier: 'client_approximation', notes: 'Heuristic text extraction offline; high-accuracy OCR requires optional cloud/worker.' },

  // Conversions
  { id: 'conv_images_txt_html_md', category: 'Conversions', name: 'Convert to/from PNG, JPG, TXT, HTML, CSV, Markdown', tier: 'native_client', notes: 'Runs locally via canvas rendering and text serialization.' },
  { id: 'conv_office', category: 'Conversions', name: 'Convert to/from Word (.docx), Excel (.xlsx), PowerPoint (.pptx), TIFF', tier: 'client_approximation', notes: 'Uses mammoth/docx/pptxgenjs for structural fidelity; pixel-exact Office conversion needs LibreOffice worker.' },

  // Optimize & Security
  { id: 'flatten_metadata', category: 'Optimize & Security', name: 'Flatten, Metadata Edit, Basic Redaction Overlay, Sanitize', tier: 'native_client', notes: 'Flattens forms/annotations and writes sanitized metadata.' },
  { id: 'compress_repair', category: 'Optimize & Security', name: 'Deep Stream Compression, PDF Repair & Unflatten', tier: 'external_worker_required', notes: 'Requires Ghostscript / qpdf worker for binary repair & recompression.' },
  { id: 'encrypt_permissions', category: 'Optimize & Security', name: 'AES-256 Encryption, Decrypt, Password & Print/Copy/Edit Permissions', tier: 'external_worker_required', notes: 'Browser pdf-lib does not natively emit AES-256 encrypted trailers without qpdf/server worker.' },
  { id: 'true_binary_redaction', category: 'Optimize & Security', name: 'True Binary Content-Stream Redaction Purge', tier: 'client_approximation', notes: 'Rasterized page-box redaction recommended; verify output before sharing sensitive records.' },

  // View & History
  { id: 'compare_history', category: 'View & History', name: 'Compare/Diff, Undo/Redo, Auto-Save, Version History/Restore, Fullscreen, Presentation, Dark/Light, Thumbnails, Print, Share, Upload/Download, Batch Ops', tier: 'native_client', notes: 'All run natively in the workspace shell.' },

  // AI PDF Tools
  { id: 'ai_pdf_tools', category: 'AI PDF Tools', name: 'AI Assistant, Summarize, QA, Chat, Rewrite, Extract, Classify, Search, Insights', tier: 'native_client', notes: 'Runs locally offline via @zink/core-ai; heavy multi-doc/OCR/cloud escalation gated by /dev Individual Pro lock.' },
  { id: 'ai_translate_grammar', category: 'AI PDF Tools', name: 'Neural Translation & Deep Grammar Rewrite', tier: 'native_server', notes: 'Optional cloud escalation when opted in and entitled; local extractive fallback offline.' },

  // Standards & Enterprise
  { id: 'pdf_a_x_ua', category: 'Standards & Enterprise', name: 'PDF/A, PDF/X, PDF/UA Compliance Certification & Tagging', tier: 'external_worker_required', notes: 'Schema hooks only — formal compliance validation requires veraPDF or equivalent server validator.' },
  { id: 'enterprise_hooks', category: 'Standards & Enterprise', name: 'i18n, Keyboard Shortcuts, Audit Logs, RBAC, Offline PWA, API/Webhook Hooks, Mobile/Tablet/Desktop', tier: 'stub_hook', notes: 'Shortcuts, offline PWA, RBAC, and audit logs active locally; external webhooks are opt-in integration hooks.' },
];

export function summarizePdfCapabilityMatrix() {
  const counts: Record<PdfExecutionTier, number> = {
    native_client: 0,
    native_server: 0,
    client_approximation: 0,
    external_worker_required: 0,
    stub_hook: 0,
  };
  for (const item of PDF_CAPABILITY_MATRIX) counts[item.tier] += 1;
  return { total: PDF_CAPABILITY_MATRIX.length, counts };
}
