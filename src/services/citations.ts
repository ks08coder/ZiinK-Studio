/**
 * Bibliographic Citations, YAML Frontmatter & User Pack I/O.
 * Pure client-side module (zero network calls, safe offline).
 */

export type CitationStyle = 'APA' | 'MLA' | 'IEEE' | 'Chicago';

export interface BibliographicRecord {
  id: string;
  title: string;
  authors: string[];
  year?: number | string;
  venue?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  accessedDate?: string;
  tags?: string[];
}

export interface ParsedFrontmatter {
  metadata: Record<string, string | string[]>;
  body: string;
}

export interface UserStudyPack {
  format: 'zink-user-pack-v1';
  exportedAt: string;
  title: string;
  description?: string;
  tags: string[];
  citations: BibliographicRecord[];
  notes: Array<{
    id: string;
    title: string;
    tags: string[];
    content: string;
    updatedAt?: string;
  }>;
}

function joinAuthorsApa(authors: string[]): string {
  const clean = authors.map((a) => a.trim()).filter(Boolean);
  if (clean.length === 0) return 'Anonymous';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} & ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, & ${clean[clean.length - 1]}`;
}

function joinAuthorsMla(authors: string[]): string {
  const clean = authors.map((a) => a.trim()).filter(Boolean);
  if (clean.length === 0) return 'Anonymous';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]}, and ${clean[1]}`;
  return `${clean[0]}, et al.`;
}

function joinAuthorsIeee(authors: string[]): string {
  const clean = authors.map((a) => a.trim()).filter(Boolean);
  if (clean.length === 0) return 'Anonymous';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  if (clean.length <= 6) return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
  return `${clean[0]} et al.`;
}

export function formatCitation(record: BibliographicRecord, style: CitationStyle, index = 1): string {
  const year = record.year ? String(record.year).trim() : 'n.d.';
  const title = (record.title || 'Untitled').trim().replace(/\.$/, '');
  const venue = record.venue?.trim();
  const publisher = record.publisher?.trim();
  const doi = record.doi?.trim() ? (record.doi.trim().startsWith('http') ? record.doi.trim() : `https://doi.org/${record.doi.trim()}`) : '';
  const url = record.url?.trim() || '';
  const locator = doi || url;

  if (style === 'APA') {
    const authors = joinAuthorsApa(record.authors);
    const volIssue = record.volume ? (record.issue ? `${record.volume}(${record.issue})` : record.volume) : '';
    const pages = record.pages ? `, ${record.pages}` : '';
    const venuePart = venue ? ` ${venue}${volIssue ? `, ${volIssue}` : ''}${pages}.` : publisher ? ` ${publisher}.` : '';
    return `${authors} (${year}). ${title}.${venuePart}${locator ? ` ${locator}` : ''}`.trim();
  }

  if (style === 'MLA') {
    const authors = joinAuthorsMla(record.authors);
    const vol = record.volume ? `vol. ${record.volume}, ` : '';
    const num = record.issue ? `no. ${record.issue}, ` : '';
    const pages = record.pages ? `pp. ${record.pages}, ` : '';
    const container = venue ? `${venue}, ` : publisher ? `${publisher}, ` : '';
    return `${authors}. "${title}." ${container}${vol}${num}${year}, ${pages}${locator ? `${locator}.` : ''}`
      .replace(/,\s*$/, '.')
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (style === 'IEEE') {
    const authors = joinAuthorsIeee(record.authors);
    const venuePart = venue ? `${venue}, ` : publisher ? `${publisher}, ` : '';
    const vol = record.volume ? `vol. ${record.volume}, ` : '';
    const num = record.issue ? `no. ${record.issue}, ` : '';
    const pages = record.pages ? `pp. ${record.pages}, ` : '';
    const refLink = doi ? ` doi: ${record.doi!.replace(/^https?:\/\/doi\.org\//i, '')}.` : url ? ` [Online]. Available: ${url}` : '';
    return `[${index}] ${authors}, "${title}," ${venuePart}${vol}${num}${pages}${year}.${refLink}`
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Chicago (Notes & Bibliography style)
  const authors = joinAuthorsMla(record.authors);
  const volIssue = record.volume ? ` ${record.volume}${record.issue ? `, no. ${record.issue}` : ''}` : '';
  const pages = record.pages ? `: ${record.pages}` : '';
  const venuePart = venue ? ` ${venue}${volIssue} (${year})${pages}.` : ` ${publisher ? `${publisher}, ` : ''}${year}.`;
  return `${authors}. "${title}."${venuePart}${locator ? ` ${locator}.` : ''}`.replace(/\s+/g, ' ').trim();
}

export function formatBibliography(records: BibliographicRecord[], style: CitationStyle): string {
  return records.map((r, i) => formatCitation(r, style, i + 1)).join('\n\n');
}

/**
 * Serializes simple flat key/value and string-array metadata to YAML frontmatter.
 */
export function stringifyYamlFrontmatter(meta: Record<string, string | string[] | number | boolean | undefined>, body: string): string {
  const lines: string[] = ['---'];
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue;
    const safeKey = k.replace(/[^a-zA-Z0-9_-]/g, '_');
    if (Array.isArray(v)) {
      const cleaned = v.map((item) => `"${String(item).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
      lines.push(`${safeKey}: [${cleaned.join(', ')}]`);
    } else if (typeof v === 'boolean' || typeof v === 'number') {
      lines.push(`${safeKey}: ${String(v)}`);
    } else {
      lines.push(`${safeKey}: "${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`);
    }
  }
  lines.push('---', '');
  return `${lines.join('\n')}${body}`;
}

/**
 * Safe zero-eval YAML frontmatter parser (handles quoted strings and inline arrays).
 */
export function parseYamlFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { metadata: {}, body: markdown };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  const altEnd = endIdx === -1 && normalized.endsWith('\n---') ? normalized.length - 4 : endIdx;
  if (altEnd === -1) {
    return { metadata: {}, body: markdown };
  }
  const rawYaml = normalized.slice(4, altEnd);
  const body = normalized.slice(altEnd + 5).replace(/^\n/, '');
  const metadata: Record<string, string | string[]> = {};

  for (const line of rawYaml.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const key = trimmed.slice(0, colon).trim();
    let val = trimmed.slice(colon + 1).trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      metadata[key] = inner
        ? inner
            .split(',')
            .map((p) => p.trim().replace(/^['"]|['"]$/g, '').replace(/\\"/g, '"'))
            .filter(Boolean)
        : [];
    } else {
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
      metadata[key] = val;
    }
  }
  return { metadata, body };
}

export function exportUserPackJson(pack: Omit<UserStudyPack, 'format' | 'exportedAt'>): string {
  const full: UserStudyPack = {
    format: 'zink-user-pack-v1',
    exportedAt: new Date().toISOString(),
    title: pack.title.trim() || 'ZiinK Study Pack',
    description: pack.description,
    tags: Array.from(new Set(pack.tags || [])),
    citations: pack.citations || [],
    notes: pack.notes || [],
  };
  return JSON.stringify(full, null, 2);
}

export function importUserPackJson(raw: string): UserStudyPack {
  const parsed = JSON.parse(raw) as Partial<UserStudyPack>;
  if (!parsed || parsed.format !== 'zink-user-pack-v1' || !Array.isArray(parsed.notes)) {
    throw new Error('Invalid ZiinK User Pack format (expected format: "zink-user-pack-v1").');
  }
  return {
    format: 'zink-user-pack-v1',
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    title: typeof parsed.title === 'string' ? parsed.title.slice(0, 140) : 'Imported Study Pack',
    description: typeof parsed.description === 'string' ? parsed.description.slice(0, 600) : undefined,
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 40) : [],
    citations: Array.isArray(parsed.citations) ? parsed.citations : [],
    notes: parsed.notes.slice(0, 500).map((n, idx) => ({
      id: typeof n?.id === 'string' && n.id ? n.id : `imp_${idx}`,
      title: typeof n?.title === 'string' ? n.title.slice(0, 160) : `Note ${idx + 1}`,
      tags: Array.isArray(n?.tags) ? n.tags.map(String).slice(0, 20) : [],
      content: typeof n?.content === 'string' ? n.content : '',
      updatedAt: typeof n?.updatedAt === 'string' ? n.updatedAt : undefined,
    })),
  };
}

export function exportUserPackMarkdown(pack: Omit<UserStudyPack, 'format' | 'exportedAt'>): string {
  const sections = pack.notes.map((n) => `## ${n.title}\n\n${n.content.trim()}`).join('\n\n---\n\n');
  const bib = pack.citations.length > 0 ? `\n\n---\n\n## References (APA)\n\n${formatBibliography(pack.citations, 'APA')}` : '';
  return stringifyYamlFrontmatter(
    {
      title: pack.title,
      tags: pack.tags,
      format: 'zink-user-pack-v1',
      note_count: pack.notes.length,
      exported_at: new Date().toISOString(),
    },
    `${sections}${bib}\n`
  );
}
