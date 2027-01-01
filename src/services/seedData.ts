import type { WorkspaceState } from '../types/domain';
import { createDocsBookBundle } from './docsBook';
import { createHandbookBundle } from './handbookBook';

const now = () => new Date().toISOString();

export function createInitialWorkspace(): WorkspaceState {
  const t = now();
  const userId = 'user_local_01';
  const handbook = createHandbookBundle(userId);
  const docs = createDocsBookBundle(userId);
  const initialPage = handbook.pages[1] || handbook.pages[0];

  return {
    version: 1,
    user: {
      id: userId,
      name: 'Guest',
      email: 'guest@ziink.studio',
      initials: 'G',
      isGuest: true,
      avatarColor: '#2563EB',
      createdAt: t,
    },
    handwritingProfile: {
      userId,
      fontFamily: 'kalam',
      slantDeg: -2,
      letterSpacingEm: 0.01,
      strokeWeight: 'regular',
      baselineWobble: 0.25,
      preferredInkColor: '#1E293B',
      styleSummary: 'Slightly tilted print-cursive hybrid with clean spacing and compact ascenders.',
      samples: [],
      corrections: [],
      updatedAt: t,
    },
    books: [handbook.book, docs.book],
    notebooks: [...handbook.notebooks, ...docs.notebooks],
    notes: [...handbook.notes, ...docs.notes],
    pages: [...handbook.pages, ...docs.pages],
    sources: [],
    artifacts: [],
    flashcardSets: [],
    quizzes: [],
    mindMaps: [],
    audioOverviews: [],
    chatMessages: [],
    activeBookId: handbook.book.id,
    activeNotebookId: initialPage.notebookId,
    activeNoteId: initialPage.noteId,
    activePageId: initialPage.id,
    openTabIds: [initialPage.id],
    pinnedTabIds: [],
    theme: 'light',
  };
}
