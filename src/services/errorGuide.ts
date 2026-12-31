/**
 * Plain-language, actionable error formatter for ZiinK Studio.
 * Always produces: What happened, Why it happened, Exact next fix, and a copyable diagnostic code.
 * Never dumps raw stack traces into the solo end-user UI.
 */

export interface FriendlyError {
  title: string;
  whatHappened: string;
  why: string;
  nextFix: string;
  diagnosticCode: string;
}

export function formatFriendlyError(
  raw: unknown,
  context: 'ai' | 'import' | 'export' | 'sync' | 'storage' | 'pdf' | 'docx' | 'auth' | 'network' | 'general' = 'general'
): FriendlyError {
  const msg = raw instanceof Error ? raw.message : String(raw || 'Unknown error');
  const lower = msg.toLowerCase();

  if (lower.includes('macro') || lower.includes('vbaproject') || lower.includes('.docm') || lower.includes('.pptm')) {
    return {
      title: 'Macro-enabled file blocked for safety',
      whatHappened: 'ZiinK Studio stopped opening this document before extracting its content.',
      why: 'Files containing macros or executable scripts (such as .docm, .pptm, or vbaProject.bin) can run unsafe code.',
      nextFix: 'Save a clean macro-free copy (.docx or .pptx) in your office app and import that file instead.',
      diagnosticCode: 'ZK-SEC-MACRO-01',
    };
  }
  if (lower.includes('doctype') || lower.includes('entity') || lower.includes('xxe')) {
    return {
      title: 'Unsafe XML declaration blocked',
      whatHappened: 'This document was rejected during local security scanning.',
      why: 'The file contains XML DOCTYPE or ENTITY declarations that are blocked to prevent entity-expansion attacks.',
      nextFix: 'Re-export the file as a standard .docx, .pdf, or plain Markdown file and try importing again.',
      diagnosticCode: 'ZK-SEC-XML-02',
    };
  }
  if (lower.includes('traversal') || lower.includes('unsafe archive path')) {
    return {
      title: 'Unsafe archive path blocked',
      whatHappened: 'The uploaded archive contained a path outside the document folder.',
      why: 'Relative path traversal entries (../) are blocked to protect your local workspace.',
      nextFix: 'Re-save the document from a trusted editor and upload the newly exported copy.',
      diagnosticCode: 'ZK-SEC-ZIP-03',
    };
  }
  if (lower.includes('quota') || lower.includes('storage')) {
    return {
      title: 'Local browser storage is nearly full',
      whatHappened: 'Heavy embedded media hit the browser storage limit. Your typed notes save first and are never auto-deleted or locked.',
      why: 'Browser storage quota was reached due to large embedded PDFs, images, or generated WAV audio.',
      nextFix: 'Open Backup & Storage Health to export a full JSON backup, enable durable storage, reclaim unused cache, or remove specific heavy media you no longer need.',
      diagnosticCode: 'ZK-STG-QUOTA-04',
    };
  }
  if (lower.includes('air-gapped') || lower.includes('airgapped') || lower.includes('offline') || lower.includes('network') || lower.includes('failed to fetch')) {
    return {
      title: 'Working in local offline mode',
      whatHappened: 'A cloud or external network request was not completed.',
      why: 'You are either offline, in Client-Only Local / Air-Gapped mode, or the optional backend is not reachable.',
      nextFix: 'Keep writing safely — your Personal Vault works 100% locally. Enable cloud escalation in Settings only when you want online features.',
      diagnosticCode: context === 'sync' ? 'ZK-NET-SYNC-05' : 'ZK-NET-LOCAL-05',
    };
  }
  if (lower.includes('zk-pro-lock') || lower.includes('individual pro') || lower.includes('power user')) {
    return {
      title: 'Power User add-on is locked (Coming Soon)',
      whatHappened: 'This optional Power User feature is not live yet.',
      why: 'Only heavy cloud compute, external PDF workers, and encrypted cloud backup add-ons are reserved for Power Users when they launch. There is no billing or checkout active.',
      nextFix: 'Continue using every regular ZiinK Studio feature for free offline, or click Notify me to save local interest on this device.',
      diagnosticCode: 'ZK-PRO-LOCK-23',
    };
  }
  if (lower.includes('csrf') || lower.includes('401') || lower.includes('403') || lower.includes('unauthorized') || lower.includes('forbidden')) {
    return {
      title: 'Permission or session check failed',
      whatHappened: 'The protected admin action was rejected.',
      why: 'Your session expired, your CSRF token was missing, or this account does not have admin permission.',
      nextFix: 'Refresh the /dev console, sign in again with your configured credentials, and retry the action.',
      diagnosticCode: 'ZK-AUTH-PERM-06',
    };
  }

  const codeMap: Record<typeof context, string> = {
    ai: 'ZK-AI-GEN-10',
    import: 'ZK-IMP-FMT-11',
    export: 'ZK-EXP-OUT-12',
    sync: 'ZK-SYN-OPS-13',
    storage: 'ZK-STG-IO-14',
    pdf: 'ZK-PDF-EDT-15',
    docx: 'ZK-DOC-EDT-16',
    auth: 'ZK-AUTH-GEN-17',
    network: 'ZK-NET-GEN-18',
    general: 'ZK-APP-GEN-99',
  };

  return {
    title: 'Action could not be completed',
    whatHappened: msg.slice(0, 180) || 'An unexpected issue interrupted this step.',
    why:
      context === 'docx' || context === 'pdf' || context === 'import'
        ? 'The file may be encrypted, corrupted, or formatted in an unsupported structure.'
        : 'A local configuration or temporary browser state prevented the action from finishing.',
    nextFix: 'Retry once. If the issue persists, open /?safe=1 to reset transient panels without losing your notes.',
    diagnosticCode: codeMap[context],
  };
}

export function formatFriendlyErrorLine(raw: unknown, context: Parameters<typeof formatFriendlyError>[1] = 'general'): string {
  const f = formatFriendlyError(raw, context);
  return `${f.title}: ${f.whatHappened} Next: ${f.nextFix} [${f.diagnosticCode}]`;
}
