import PptxGenJS from 'pptxgenjs';
import type { Book, Note, Page, Source } from '../types/domain';

export async function exportBookToPptx(params: {
  book: Book;
  notes: Note[];
  pages: Page[];
  sources: Source[];
}): Promise<number> {
  const { book, notes, pages, sources } = params;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = book.title;
  pptx.subject = book.description || 'ZiinK Studio Presentation';

  const accentHex = (book.accentColor || '#1F5673').replace('#', '');

  // Title Slide
  const cover = pptx.addSlide();
  cover.background = { color: 'FBF7F0' };
  cover.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: 5.625, fill: { color: accentHex } });
  cover.addText(book.title, {
    x: 0.7,
    y: 1.5,
    w: 8.6,
    h: 1.4,
    fontSize: 36,
    bold: true,
    color: '2A221B',
  });
  cover.addText(book.description || 'Generated from ZiinK Studio Notes & Grounded Sources', {
    x: 0.7,
    y: 3.0,
    w: 8.2,
    h: 0.9,
    fontSize: 16,
    color: '6B5D4E',
  });
  cover.addText(`${pages.length} Pages  ·  ${sources.filter((s) => s.selected).length} Active Sources  ·  ${new Date().toLocaleDateString()}`, {
    x: 0.7,
    y: 4.8,
    w: 8.2,
    h: 0.4,
    fontSize: 11,
    color: '6B5D4E',
  });

  let slideCount = 1;

  // Content slides from pages (capped at 20 slides for clean decks)
  for (const pg of pages.slice(0, 20)) {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.1, fill: { color: accentHex } });

    const noteTitle = notes.find((n) => n.id === pg.noteId)?.title;
    slide.addText(noteTitle ? `${noteTitle}  ›  ${pg.title}` : pg.title, {
      x: 0.55,
      y: 0.35,
      w: 8.9,
      h: 0.7,
      fontSize: 22,
      bold: true,
      color: '2A221B',
    });

    const lines = pg.blocks
      .filter((b) => b.content.trim().length > 0 && b.type !== 'divider')
      .slice(0, 9)
      .map((b) => {
        const prefix =
          b.type === 'h1' || b.type === 'h2' || b.type === 'h3' || b.type === 'h4'
            ? ''
            : b.type === 'todo'
            ? b.checked
              ? '☑ '
              : '☐ '
            : '• ';
        return `${prefix}${b.content.replace(/\s+/g, ' ').trim().slice(0, 180)}`;
      });

    slide.addText(
      lines.length > 0 ? lines.join('\n') : 'Visual canvas page — see ZiinK Studio workspace for full diagram.',
      {
        x: 0.55,
        y: 1.25,
        w: 8.9,
        h: 3.85,
        fontSize: 14,
        color: '374151',
        valign: 'top',
        lineSpacingMultiple: 1.35,
      }
    );

    slide.addText(`ZiinK Studio · ${book.title}`, {
      x: 0.55,
      y: 5.2,
      w: 8.9,
      h: 0.3,
      fontSize: 9,
      color: '9CA3AF',
    });

    slideCount += 1;
  }

  // Citations / Sources slide
  if (sources.length > 0) {
    const srcSlide = pptx.addSlide();
    srcSlide.background = { color: 'FBF7F0' };
    srcSlide.addText('Grounded Sources & References', {
      x: 0.55,
      y: 0.4,
      w: 8.9,
      h: 0.6,
      fontSize: 22,
      bold: true,
      color: '2A221B',
    });
    const srcLines = sources.slice(0, 14).map((s, idx) => `[${idx + 1}] ${s.title} (${s.kind.toUpperCase()})`);
    srcSlide.addText(srcLines.join('\n'), {
      x: 0.55,
      y: 1.2,
      w: 8.9,
      h: 4.0,
      fontSize: 13,
      color: '4B5563',
      lineSpacingMultiple: 1.3,
    });
    slideCount += 1;
  }

  const fileName = `${book.title.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 48) || 'ZiinK_Deck'}.pptx`;
  await pptx.writeFile({ fileName });
  return slideCount;
}
