import type { CanvasPattern, NoteBlock } from '../types/domain';
import { uid } from './storage';
import { GENERATED_480_TEMPLATES } from './templateGalleryExpanded';

export type TemplateCategory = 'all' | 'study' | 'teaching' | 'research' | 'work' | 'science' | 'medical';

export interface WorkspaceTemplate {
  id: string;
  title: string;
  icon: string;
  category: Exclude<TemplateCategory, 'all'>;
  description: string;
  cover?: string;
  font?: 'sans' | 'serif' | 'mono';
  width?: 'normal' | 'wide';
  pattern?: CanvasPattern;
  blocks: Array<Omit<NoteBlock, 'id'>>;
}

export const TEMPLATE_CATEGORIES: Array<{ id: TemplateCategory; label: string }> = [
  { id: 'all', label: 'All Templates' },
  { id: 'study', label: 'Study & Revision' },
  { id: 'teaching', label: 'Teaching' },
  { id: 'research', label: 'Research' },
  { id: 'work', label: 'Projects & Work' },
  { id: 'science', label: 'Science & Math' },
  { id: 'medical', label: 'Medical & Clinical' },
];

export const WORKSPACE_TEMPLATES: WorkspaceTemplate[] = [
  {
    id: 'tpl_cornell',
    title: 'Cornell Study Notes',
    icon: '📐',
    category: 'study',
    description: 'Classic cue-column recall structure with summary, key questions, and self-test toggles.',
    cover: 'linear-gradient(120deg, #E8DCC4 0%, #D4BFA0 55%, #B89B74 100%)',
    pattern: 'cornell',
    blocks: [
      { type: 'h1', content: 'Topic Title — Lecture / Chapter' },
      {
        type: 'callout',
        content: 'Date: ____  ·  Course: ____  ·  Instructor: ____  ·  Core Question: What is the single biggest idea here?',
        meta: { calloutTone: 'definition' },
      },
      {
        type: 'columns',
        content: '',
        meta: {
          leftCol: 'CUES & QUESTIONS\n\n• Why does this mechanism happen?\n• What are the 3 key variables?\n• How does this contrast with Chapter 2?\n• Common exam trap:',
          rightCol: 'MAIN LECTURE NOTES\n\n• Concept 1: \n• Evidence / formula:\n• Worked example:\n• Diagram reference (draw on Canvas):',
        },
      },
      { type: 'h2', content: 'Active Recall Check' },
      {
        type: 'toggle',
        content: 'Explain the main concept in 2 sentences without looking',
        collapsed: true,
        meta: { toggleBody: 'Write your answer here, then switch to Revision Mode to hide/reveal.' },
      },
      { type: 'callout', content: 'Summary (3 lines max): Capture the essence in your own words.', meta: { calloutTone: 'tip' } },
      { type: 'progress', content: 'Topic Mastery', meta: { progress: 25 } },
    ],
  },
  {
    id: 'tpl_lesson_plan',
    title: 'Interactive Lesson Plan',
    icon: '🎓',
    category: 'teaching',
    description: 'Classroom-ready lesson blueprint with objectives, timed agenda, activities, and exit ticket.',
    cover: 'linear-gradient(120deg, #1F5673 0%, #3E7B98 52%, #C9B99B 100%)',
    width: 'wide',
    pattern: 'ruled',
    blocks: [
      { type: 'h1', content: 'Lesson Plan: [Topic Name]' },
      {
        type: 'kpi',
        content: '',
        meta: {
          kpis: [
            { label: 'Duration', value: '50 min', note: 'Single period' },
            { label: 'Audience', value: 'Grade 10', note: 'Or adjust level' },
            { label: 'Objectives', value: '3 Goals', note: 'Measurable' },
          ],
        },
      },
      { type: 'h2', content: 'Learning Objectives' },
      { type: 'todo', content: 'Students can define and illustrate the core principle', checked: false },
      { type: 'todo', content: 'Students can solve 2 guided practice problems independently', checked: false },
      { type: 'todo', content: 'Students can identify one real-world application', checked: false },
      { type: 'h2', content: 'Timed Teaching Sequence' },
      {
        type: 'table',
        content: '',
        rows: [
          ['Time', 'Phase', 'Teacher Action', 'Student Activity'],
          ['0–5 min', 'Hook / Warm-Up', 'Pose intriguing question or demo', 'Think-pair-share'],
          ['5–20 min', 'Direct Instruction', 'Walk through core concept on Canvas', 'Annotate & ask questions'],
          ['20–40 min', 'Guided Practice', 'Facilitate group problem-solving', 'Complete worksheet / board'],
          ['40–50 min', 'Exit Ticket', 'Check misconceptions & preview next', '3-question quick check'],
        ],
      },
      { type: 'callout', content: 'Differentiation & Support: Provide visual cheat sheet on Canvas + extension challenge.', meta: { calloutTone: 'tip' } },
      { type: 'toggle', content: 'Homework & Next Session Prep', collapsed: false, meta: { toggleBody: 'Assign practice set problems #1–5.' } },
    ],
  },
  {
    id: 'tpl_revision_sheet',
    title: 'Exam Revision Cheat Sheet',
    icon: '⚡',
    category: 'study',
    description: 'High-yield active recall sheet with formulas, flashcards cues, and common mistake alerts.',
    cover: 'linear-gradient(120deg, #8D4B3B 0%, #C47A5E 55%, #EAD3B7 100%)',
    pattern: 'grid',
    blocks: [
      { type: 'h1', content: 'High-Yield Revision Sheet' },
      { type: 'progress', content: 'Exam Readiness', meta: { progress: 40 } },
      { type: 'h2', content: 'Must-Know Equations' },
      { type: 'equation', content: 'F = m * a' },
      { type: 'callout', content: 'Common Exam Trap: Double-check units before plugging values into the formula!', meta: { calloutTone: 'warning' } },
      { type: 'h2', content: 'Quick Self-Test Toggles' },
      { type: 'toggle', content: 'Q1: Key definition to memorize verbatim?', collapsed: true, meta: { toggleBody: 'Insert crisp textbook definition here.' } },
      { type: 'toggle', content: 'Q2: Contrast Concept A vs. Concept B?', collapsed: true, meta: { toggleBody: 'A differs from B in scope, speed, and trigger.' } },
      { type: 'toggle', content: 'Q3: Worked example answer?', collapsed: true, meta: { toggleBody: 'Step 1 → Step 2 → Final units.' } },
      { type: 'h2', content: 'Last-Minute Checklist' },
      { type: 'todo', content: 'Review flagged flashcards in Studio → Learn', checked: false },
      { type: 'todo', content: 'Re-attempt weak quiz questions', checked: false },
      { type: 'todo', content: 'Redraw key diagram from memory on Canvas', checked: false },
    ],
  },
  {
    id: 'tpl_project_tracker',
    title: 'Project Hub & Kanban Tracker',
    icon: '🗂️',
    category: 'work',
    description: 'Full modular workspace hub with KPIs, progress bar, inline database, and milestones.',
    cover: 'linear-gradient(120deg, #111827 0%, #334155 58%, #64748B 100%)',
    width: 'wide',
    blocks: [
      { type: 'h1', content: 'Project Hub: [Name]' },
      {
        type: 'kpi',
        content: '',
        meta: {
          kpis: [
            { label: 'Health', value: 'On Track', note: 'Green' },
            { label: 'Tasks Done', value: '6 / 10', note: '60% complete' },
            { label: 'Target Launch', value: 'Q2', note: 'Draft milestone' },
          ],
        },
      },
      { type: 'progress', content: 'Overall Delivery Progress', meta: { progress: 60 } },
      { type: 'h2', content: 'Project Deliverables Table' },
      {
        type: 'table',
        content: '',
        rows: [
          ['Deliverable', 'Owner', 'Status', 'Priority', 'Due'],
          ['Research & Discovery', 'Me', 'Done', 'High', 'Week 1'],
          ['Architecture Draft', 'Me', 'In Progress', 'High', 'Week 2'],
          ['Final Review & Export', 'Team', 'Not Started', 'Medium', 'Week 4'],
        ],
      },
      { type: 'h2', content: 'Decisions Log & Links' },
      { type: 'bookmark', content: 'Reference Spec / Docs', meta: { url: 'https://example.com' } },
      { type: 'callout', content: 'Key Decision: Summarize why option A beat option B here.', meta: { calloutTone: 'info' } },
    ],
  },
  {
    id: 'tpl_lit_review',
    title: 'Literature Review Matrix',
    icon: '📚',
    category: 'research',
    description: 'Compare papers side by side by methodology, findings, limitations, and citation tags.',
    cover: 'linear-gradient(120deg, #2F5D50 0%, #6A8E7F 55%, #DCE5D8 100%)',
    width: 'wide',
    font: 'serif',
    blocks: [
      { type: 'h1', content: 'Literature Review & Synthesis Matrix' },
      { type: 'callout', content: 'Research Question: State your central thesis or gap being investigated.', meta: { calloutTone: 'definition' } },
      {
        type: 'table',
        content: '',
        rows: [
          ['Author & Year', 'Method / Sample', 'Key Findings', 'Limitations / Gaps', 'Relevance'],
          ['Smith et al. (2024)', 'Randomized trial (n=120)', 'Significant improvement (+18%)', 'Short follow-up window', 'High'],
          ['Patel (2025)', 'Meta-analysis (14 studies)', 'Confirms effect across domains', 'Heterogeneous metrics', 'Core'],
        ],
      },
      { type: 'h2', content: 'Cross-Paper Synthesis Themes' },
      { type: 'bullet', content: 'Points of strong agreement across attached sources:' },
      { type: 'bullet', content: 'Contradictions or open debates:' },
      { type: 'bullet', content: 'Next experiments / reading leads:' },
    ],
  },
  {
    id: 'tpl_lab_report',
    title: 'Scientific Lab Report',
    icon: '🔬',
    category: 'science',
    description: 'Structured hypothesis, apparatus, data table, error analysis, and live formula blocks.',
    pattern: 'grid',
    blocks: [
      { type: 'h1', content: 'Experiment Title — Lab Report' },
      { type: 'callout', content: 'Hypothesis: If [independent variable] increases, then [dependent variable] will...', meta: { calloutTone: 'definition' } },
      { type: 'h2', content: 'Apparatus & Materials' },
      { type: 'bullet', content: 'Instrument 1 (precision ± ___)' },
      { type: 'bullet', content: 'Reagent / sample specifications' },
      { type: 'h2', content: 'Observations & Data Table' },
      {
        type: 'table',
        content: '',
        rows: [
          ['Trial', 'Input (X)', 'Measured (Y)', 'Calculated Value', 'Error %'],
          ['1', '', '', '', ''],
          ['2', '', '', '', ''],
          ['3', '', '', '', ''],
        ],
      },
      { type: 'h2', content: 'Calculations' },
      { type: 'equation', content: '((9.81 * 2) / 1.5)' },
      { type: 'h2', content: 'Error Analysis & Conclusion' },
      { type: 'paragraph', content: 'Summarize systematic vs. random errors and whether data supported the hypothesis.' },
    ],
  },
  {
    id: 'tpl_soap_note',
    title: 'Clinical SOAP Note',
    icon: '🩺',
    category: 'medical',
    description: 'Concise Subjective, Objective, Assessment, and Plan clinical documentation structure.',
    blocks: [
      { type: 'h1', content: 'Clinical Note (SOAP)' },
      { type: 'callout', content: 'Subjective (S): Chief complaint, HPI (OLDCARTS), pertinent negatives, medications & allergies.', meta: { calloutTone: 'info' } },
      {
        type: 'table',
        content: '',
        rows: [
          ['Vital / Exam', 'Value', 'Reference', 'Notes'],
          ['BP', '120/80 mmHg', '< 120/80', ''],
          ['HR', '72 bpm', '60–100', ''],
          ['Temp', '36.8 °C', '36.5–37.5', ''],
          ['SpO2', '99%', '≥ 95%', ''],
        ],
      },
      { type: 'callout', content: 'Assessment (A): Primary diagnosis + ranked differential diagnosis with reasoning.', meta: { calloutTone: 'definition' } },
      { type: 'h2', content: 'Plan (P)' },
      { type: 'todo', content: 'Diagnostics / labs / imaging ordered', checked: false },
      { type: 'todo', content: 'Therapeutics / medications & dose', checked: false },
      { type: 'todo', content: 'Patient education & follow-up timeline', checked: false },
    ],
  },
  {
    id: 'tpl_rfc_spec',
    title: 'Engineering Spec / RFC',
    icon: '💻',
    category: 'work',
    description: 'Technical design document with goals, architecture diagram cue, code block, and risks.',
    font: 'mono',
    width: 'wide',
    pattern: 'blueprint',
    blocks: [
      { type: 'h1', content: 'RFC: [Feature or System Name]' },
      { type: 'callout', content: 'Status: Draft  ·  Author: ____  ·  Reviewers: ____', meta: { calloutTone: 'info' } },
      { type: 'h2', content: '1. Context & Goals' },
      {
        type: 'columns',
        content: '',
        meta: {
          leftCol: 'IN SCOPE\n• Goal 1\n• Goal 2\n• Measurable SLA / target',
          rightCol: 'NON-GOALS\n• Out of scope item 1\n• Future phase item 2',
        },
      },
      { type: 'h2', content: '2. Proposed API / Interface' },
      {
        type: 'code',
        content: '// Sketch contract or pseudocode\ninterface RequestPayload {\n  id: string;\n  mode: "fast" | "deep";\n}',
        meta: { codeLang: 'typescript' },
      },
      { type: 'h2', content: '3. Risks & Rollout Checklist' },
      { type: 'todo', content: 'Add architecture sketch on Canvas', checked: false },
      { type: 'todo', content: 'Benchmark latency & edge cases', checked: false },
      { type: 'todo', content: 'Plan rollback strategy', checked: false },
    ],
  },
  {
    id: 'tpl_meeting_notes',
    title: 'Meeting Notes & Actions',
    icon: '📝',
    category: 'work',
    description: 'Capture agenda, decisions, owners, and follow-up checkboxes cleanly.',
    blocks: [
      { type: 'h1', content: 'Meeting: [Title] — [Date]' },
      { type: 'callout', content: 'Attendees: ____  ·  Goal of this meeting: ____', meta: { calloutTone: 'info' } },
      { type: 'h2', content: 'Agenda & Discussion' },
      { type: 'bullet', content: 'Topic 1:' },
      { type: 'bullet', content: 'Topic 2:' },
      { type: 'h2', content: 'Decisions Made' },
      { type: 'quote', content: 'Record agreed-upon decisions verbatim so nothing gets lost.' },
      { type: 'h2', content: 'Action Items' },
      { type: 'todo', content: '@Owner — Follow-up deliverable (by Friday)', checked: false },
      { type: 'todo', content: '@Owner — Share summary doc with team', checked: false },
    ],
  },
  {
    id: 'tpl_book_summary',
    title: 'Book & Paper Deep Summary',
    icon: '📖',
    category: 'research',
    description: 'Capture core thesis, chapter takeaways, favorite quotes, and personal application.',
    font: 'serif',
    cover: 'linear-gradient(120deg, #E8DCC4 0%, #D4BFA0 55%, #B89B74 100%)',
    blocks: [
      { type: 'h1', content: 'Title — Author' },
      {
        type: 'kpi',
        content: '',
        meta: {
          kpis: [
            { label: 'Rating', value: '5 / 5', note: 'Personal' },
            { label: 'Status', value: 'Reading', note: 'In progress' },
            { label: 'Pages', value: '320', note: 'Non-fiction' },
          ],
        },
      },
      { type: 'h2', content: 'One-Sentence Core Thesis' },
      { type: 'quote', content: 'What single argument does the entire work hinge on?' },
      { type: 'h2', content: 'Key Mental Models & Quotes' },
      { type: 'toggle', content: 'Chapter 1–3 Takeaways', collapsed: false, meta: { toggleBody: 'Bullet the sharpest ideas here.' } },
      { type: 'toggle', content: 'Chapter 4–6 Takeaways', collapsed: true, meta: { toggleBody: 'Bullet the sharpest ideas here.' } },
      { type: 'h2', content: 'How I Will Apply This' },
      { type: 'todo', content: 'Turn top insight into an actionable habit or experiment', checked: false },
    ],
  },
  {
    id: 'tpl_weekly_planner',
    title: 'Weekly Study & Focus Planner',
    icon: '🗓️',
    category: 'study',
    description: 'Plan top 3 priorities, block study sessions, and reflect at week end.',
    blocks: [
      { type: 'h1', content: 'Weekly Focus Plan — Week of [Date]' },
      { type: 'progress', content: 'Weekly Study Target (hrs)', meta: { progress: 30 } },
      { type: 'h2', content: 'Top 3 Non-Negotiable Outcomes' },
      { type: 'todo', content: 'Priority 1:', checked: false },
      { type: 'todo', content: 'Priority 2:', checked: false },
      { type: 'todo', content: 'Priority 3:', checked: false },
      {
        type: 'table',
        content: '',
        rows: [
          ['Day', 'Morning Focus', 'Afternoon Session', 'Review / Recall'],
          ['Mon', '', '', ''],
          ['Tue', '', '', ''],
          ['Wed', '', '', ''],
          ['Thu', '', '', ''],
          ['Fri', '', '', ''],
        ],
      },
      { type: 'callout', content: 'End-of-Week Reflection: What worked best? What should I drop next week?', meta: { calloutTone: 'tip' } },
    ],
  },
  {
    id: 'tpl_math_proof',
    title: 'Math Proof & Worked Problem',
    icon: '∑',
    category: 'science',
    description: 'Organize Given, Goal, Lemmas, Step-by-Step Proof, and QED verification.',
    pattern: 'grid',
    blocks: [
      { type: 'h1', content: 'Theorem / Problem Statement' },
      { type: 'callout', content: 'Given: State all assumptions, domains, and boundary conditions.', meta: { calloutTone: 'definition' } },
      { type: 'h2', content: 'Goal to Prove' },
      { type: 'equation', content: 'a^2 + b^2 = c^2' },
      { type: 'h2', content: 'Proof Steps' },
      { type: 'numbered', content: 'Start from definitions / known lemma:' },
      { type: 'numbered', content: 'Apply algebraic transformation:' },
      { type: 'numbered', content: 'Conclude with desired equality/inequality. ∎' },
      { type: 'toggle', content: 'Alternative Method / Sanity Check', collapsed: true, meta: { toggleBody: 'Test edge cases (n=0, n=1, negative values).' } },
    ],
  },
  ...GENERATED_480_TEMPLATES,
];

export function instantiateTemplateBlocks(tpl: WorkspaceTemplate): NoteBlock[] {
  return tpl.blocks.map((b) => ({
    ...b,
    id: uid('blk'),
    rows: b.rows ? b.rows.map((r) => [...r]) : undefined,
    meta: b.meta
      ? {
          ...b.meta,
          kpis: b.meta.kpis ? b.meta.kpis.map((k) => ({ ...k })) : undefined,
        }
      : undefined,
  }));
}
