/**
 * Expanded Multi-Domain Template Library (480+ Templates)
 * Categories: Students, Faculty/Teaching, Researchers, Programmers, Science & Math,
 * Medical & Nursing, Law, Business & Work, Writing & Creators, Engineering, Exam Prep, Personal.
 */
import type { CanvasPattern, NoteBlock } from '../types/domain';
import type { WorkspaceTemplate } from './templateGallery';

const COVERS = [
  'linear-gradient(120deg, #E8DCC4 0%, #D4BFA0 55%, #B89B74 100%)',
  'linear-gradient(120deg, #1F5673 0%, #3E7B98 52%, #C9B99B 100%)',
  'linear-gradient(120deg, #2F5D50 0%, #6A8E7F 55%, #DCE5D8 100%)',
  'linear-gradient(120deg, #8D4B3B 0%, #C47A5E 55%, #EAD3B7 100%)',
  'linear-gradient(120deg, #111827 0%, #334155 58%, #64748B 100%)',
  'linear-gradient(120deg, #4338CA 0%, #6366F1 55%, #C7D2FE 100%)',
];

type BaseCategory = 'study' | 'teaching' | 'research' | 'work' | 'science' | 'medical';

interface DomainPack {
  key: string;
  label: string;
  category: BaseCategory;
  icon: string;
  pattern?: CanvasPattern;
  topics: string[];
  formats: Array<{
    suffix: string;
    desc: string;
    build: (topic: string) => Array<Omit<NoteBlock, 'id'>>;
  }>;
}

const DOMAIN_PACKS: DomainPack[] = [
  {
    key: 'stu',
    label: 'Student',
    category: 'study',
    icon: '🎓',
    pattern: 'cornell',
    topics: ['Calculus', 'Organic Chemistry', 'World History', 'Macroeconomics', 'Psychology', 'Physics Mechanics', 'Genetics', 'Linear Algebra', 'English Lit', 'Statistics'],
    formats: [
      {
        suffix: 'Cornell Recall Sheet',
        desc: 'Cue-column questions, lecture summary, and active recall toggle check.',
        build: (t) => [
          { type: 'h1', content: `${t} — Cornell Notes` },
          { type: 'callout', content: 'Course: ____ · Date: ____ · Core Question:', meta: { calloutTone: 'definition' } },
          { type: 'columns', content: '', meta: { leftCol: `CUES (${t})\n• Key formula or rule?\n• Common exam trap?`, rightCol: 'MAIN NOTES\n• Key ideas:\n• Worked example:' } },
          { type: 'toggle', content: 'Self-test without looking', collapsed: true, meta: { toggleBody: 'Summarize the core idea in 2 sentences.' } },
          { type: 'progress', content: `${t} Mastery`, meta: { progress: 25 } },
        ],
      },
      {
        suffix: 'Exam Mistake Log',
        desc: 'Track missed questions, root cause, fix rule, and confidence rating.',
        build: (t) => [
          { type: 'h1', content: `${t} — Error & Mistake Log` },
          { type: 'table', content: '', rows: [['Problem / Q#', 'My Mistake', 'Correct Rule', 'Retry Status'], ['#1', '', '', 'Pending'], ['#2', '', '', 'Pending']] },
          { type: 'callout', content: 'Pattern check: Am I missing concepts, units, or rushing reading?', meta: { calloutTone: 'warning' } },
        ],
      },
      {
        suffix: 'Active Recall Flash Sheet',
        desc: 'Toggleable Q&A prompts built for rapid pre-quiz review.',
        build: (t) => [
          { type: 'h1', content: `${t} — Active Recall Deck Sheet` },
          { type: 'toggle', content: `Q1: Define the core principle of ${t}`, collapsed: true, meta: { toggleBody: 'Write the crisp answer here.' } },
          { type: 'toggle', content: `Q2: Walk through one classic ${t} example`, collapsed: true, meta: { toggleBody: 'Step 1 → Step 2 → Final check.' } },
          { type: 'toggle', content: 'Q3: Common misconception to avoid?', collapsed: true, meta: { toggleBody: 'Highlight the key contrast.' } },
          { type: 'todo', content: 'Convert weak items into Studio flashcards', checked: false },
        ],
      },
      {
        suffix: 'Weekly Study Sprint',
        desc: 'Plan focused sessions, practice sets, and spaced-review checkpoints.',
        build: (t) => [
          { type: 'h1', content: `${t} — Weekly Sprint Plan` },
          { type: 'kpi', content: '', meta: { kpis: [{ label: 'Target Hours', value: '5h', note: 'This week' }, { label: 'Practice Qs', value: '30', note: 'Timed' }, { label: 'Readiness', value: '60%', note: 'Estimate' }] } },
          { type: 'table', content: '', rows: [['Day', 'Focus Topic', 'Practice Set', 'Done'], ['Mon', '', '', '☐'], ['Wed', '', '', '☐'], ['Fri', '', '', '☐']] },
        ],
      },
    ],
  },
  {
    key: 'fac',
    label: 'Faculty',
    category: 'teaching',
    icon: '🏫',
    pattern: 'ruled',
    topics: ['Intro Seminar', 'Undergraduate Lab', 'Honors Colloquium', 'Graduate Workshop', 'Capstone Studio', 'Midterm Review', 'Bootcamp Cohort', 'Online MOOC', 'Recitation Section', 'Faculty Symposium'],
    formats: [
      {
        suffix: 'Lesson Plan Blueprint',
        desc: 'Objectives, timed agenda table, board prompts, and exit ticket.',
        build: (t) => [
          { type: 'h1', content: `${t} — Lesson Plan` },
          { type: 'callout', content: 'Learning Objective: Students will analyze, apply, and verify…', meta: { calloutTone: 'info' } },
          { type: 'table', content: '', rows: [['Time', 'Segment', 'Faculty Action', 'Student Check'], ['0–10m', 'Warm-Up', 'Pose anchor problem', 'Pair discussion'], ['10–35m', 'Mini-Lecture', 'Teach on Whiteboard', 'Live Q&A'], ['35–50m', 'Practice', 'Circulate & coach', 'Exit ticket']] },
          { type: 'todo', content: 'Prepare slide deck & handouts', checked: false },
        ],
      },
      {
        suffix: 'Grading Rubric Matrix',
        desc: 'Clear 4-tier criteria rubric for transparent, consistent evaluation.',
        build: (t) => [
          { type: 'h1', content: `${t} — Assessment Rubric` },
          { type: 'table', content: '', rows: [['Criterion', 'Exemplary (4)', 'Proficient (3)', 'Developing (2)', 'Needs Work (1)'], ['Accuracy', 'Flawless logic', 'Minor slips', 'Partial gaps', 'Major errors'], ['Clarity', 'Crisp & structured', 'Mostly clear', 'Uneven flow', 'Unclear']] },
          { type: 'callout', content: 'Feedback note template: 2 strengths + 1 concrete next step.', meta: { calloutTone: 'tip' } },
        ],
      },
      {
        suffix: 'Syllabus & Week Map',
        desc: 'Course policy callouts, grading weights, and milestone calendar.',
        build: (t) => [
          { type: 'h1', content: `${t} — Syllabus Outline` },
          { type: 'kpi', content: '', meta: { kpis: [{ label: 'Exams', value: '40%', note: '2 tests' }, { label: 'Projects', value: '35%', note: 'Applied' }, { label: 'Participation', value: '25%', note: 'Weekly' }] } },
          { type: 'table', content: '', rows: [['Week', 'Topic', 'Reading', 'Deliverable'], ['1', '', '', ''], ['2', '', '', '']] },
        ],
      },
      {
        suffix: 'Office Hours & Q&A Log',
        desc: 'Capture recurring student misconceptions and follow-up clarifications.',
        build: (t) => [
          { type: 'h1', content: `${t} — Office Hours Log` },
          { type: 'table', content: '', rows: [['Topic Asked', 'Misconception Spotted', 'Clarification Given', 'Re-teach?'], ['', '', '', 'Yes / No']] },
          { type: 'todo', content: 'Post FAQ summary to class board', checked: false },
        ],
      },
    ],
  },
  {
    key: 'res',
    label: 'Researcher',
    category: 'research',
    icon: '🔬',
    pattern: 'dot',
    topics: ['Systematic Review', 'Qualitative Study', 'Randomized Trial', 'Survey Analysis', 'Archival Inquiry', 'ML Benchmark', 'Field Ethnography', 'Meta-Analysis', 'Grant Proposal', 'Thesis Chapter'],
    formats: [
      {
        suffix: 'Paper Synthesis Card',
        desc: 'Citation metadata, core claim, methods, limitations, and follow-ups.',
        build: (t) => [
          { type: 'h1', content: `${t} — Paper Synthesis` },
          { type: 'callout', content: 'Citation: Author (Year) · Venue · DOI/URL:', meta: { calloutTone: 'definition' } },
          { type: 'columns', content: '', meta: { leftCol: 'METHODS & DATA\n• Sample:\n• Variables:', rightCol: 'KEY FINDINGS\n• Main effect:\n• Limitations:' } },
          { type: 'bullet', content: 'Connection to my thesis: [[Linked Note]]' },
        ],
      },
      {
        suffix: 'Hypotheses & Variables Matrix',
        desc: 'Track null/alternative hypotheses, controls, metrics, and outcomes.',
        build: (t) => [
          { type: 'h1', content: `${t} — Hypotheses Tracker` },
          { type: 'table', content: '', rows: [['ID', 'Hypothesis', 'Metric', 'Result', 'Supported?'], ['H1', '', '', '', 'Pending'], ['H2', '', '', '', 'Pending']] },
        ],
      },
      {
        suffix: 'Peer-Review Response Sheet',
        desc: 'Point-by-point reviewer rebuttal tracker with manuscript line diffs.',
        build: (t) => [
          { type: 'h1', content: `${t} — Reviewer Response` },
          { type: 'table', content: '', rows: [['Reviewer Comment', 'Our Revision', 'Location (Line/Sec)', 'Status'], ['R1.1', '', '', 'Open'], ['R2.1', '', '', 'Open']] },
          { type: 'callout', content: 'Keep tone appreciative, concise, and backed by data.', meta: { calloutTone: 'tip' } },
        ],
      },
      {
        suffix: 'Dataset & Ethics Checklist',
        desc: 'Document provenance, licensing, privacy checks, and reproducibility.',
        build: (t) => [
          { type: 'h1', content: `${t} — Reproducibility Checklist` },
          { type: 'todo', content: 'Document raw data source & version hash', checked: false },
          { type: 'todo', content: 'Verify IRB / consent / anonymization', checked: false },
          { type: 'todo', content: 'Archive code, seeds & environment lockfile', checked: false },
        ],
      },
    ],
  },
  {
    key: 'dev',
    label: 'Programmer',
    category: 'work',
    icon: '💻',
    pattern: 'grid',
    topics: ['REST API', 'Frontend Feature', 'Database Schema', 'Auth & Security', 'CI/CD Pipeline', 'Performance Audit', 'AI/RAG Pipeline', 'Mobile Release', 'Refactoring Plan', 'System Design'],
    formats: [
      {
        suffix: 'Technical RFC / Spec',
        desc: 'Problem statement, design options, trade-offs, security, and rollout.',
        build: (t) => [
          { type: 'h1', content: `RFC: ${t}` },
          { type: 'callout', content: 'Status: Draft · Owner: ____ · Reviewers: ____', meta: { calloutTone: 'info' } },
          { type: 'h2', content: 'Architecture & Code Sketch' },
          { type: 'code', content: `// ${t} interface draft\nexport interface SpecConfig {\n  enabled: boolean;\n}`, meta: { codeLang: 'typescript' } },
          { type: 'table', content: '', rows: [['Option', 'Pros', 'Cons', 'Decision'], ['A', '', '', 'Chosen'], ['B', '', '', 'Rejected']] },
        ],
      },
      {
        suffix: 'Bug Postmortem & RCA',
        desc: 'Timeline, root cause, impact metrics, and preventive action items.',
        build: (t) => [
          { type: 'h1', content: `Postmortem: ${t}` },
          { type: 'callout', content: 'Impact Summary: Affected users, duration, and severity level.', meta: { calloutTone: 'warning' } },
          { type: 'h2', content: 'Timeline (UTC)' },
          { type: 'bullet', content: 'HH:MM — Issue detected' },
          { type: 'bullet', content: 'HH:MM — Root cause isolated & rolled back' },
          { type: 'todo', content: 'Add regression test to prevent recurrence', checked: false },
        ],
      },
      {
        suffix: 'Code Review Checklist',
        desc: 'Systematic PR review covering correctness, edge cases, perf & security.',
        build: (t) => [
          { type: 'h1', content: `${t} — PR Review Checklist` },
          { type: 'todo', content: 'Inputs validated & no injection risks', checked: false },
          { type: 'todo', content: 'Error states handled gracefully with clear logs', checked: false },
          { type: 'todo', content: 'No unnecessary re-renders or O(n²) loops', checked: false },
          { type: 'todo', content: 'Unit / integration checks updated', checked: false },
        ],
      },
      {
        suffix: 'Architecture Decision Record',
        desc: 'Lightweight ADR logging context, chosen decision, and consequences.',
        build: (t) => [
          { type: 'h1', content: `ADR: ${t}` },
          { type: 'h2', content: 'Context' },
          { type: 'paragraph', content: 'Describe constraints, scale targets, and business drivers.' },
          { type: 'h2', content: 'Decision & Consequences' },
          { type: 'bullet', content: 'Chosen approach and why:' },
          { type: 'bullet', content: 'Known trade-offs accepted:' },
        ],
      },
    ],
  },
  {
    key: 'sci',
    label: 'Science & Math',
    category: 'science',
    icon: '∑',
    pattern: 'grid',
    topics: ['Thermodynamics', 'Electromagnetism', 'Quantum States', 'Fluid Dynamics', 'Organic Synthesis', 'Biochemistry', 'Stoichiometry', 'Differential Equations', 'Probability Models', 'Optics & Waves'],
    formats: [
      {
        suffix: 'Lab Protocol & Data Sheet',
        desc: 'Hypothesis, apparatus, measurements table, and error calculation.',
        build: (t) => [
          { type: 'h1', content: `${t} — Lab Report` },
          { type: 'callout', content: 'Hypothesis & expected trend:', meta: { calloutTone: 'definition' } },
          { type: 'table', content: '', rows: [['Trial', 'Input', 'Measured', 'Unit', 'Error %'], ['1', '', '', '', ''], ['2', '', '', '', '']] },
          { type: 'equation', content: 'error_pct = abs(measured - expected) / expected * 100' },
        ],
      },
      {
        suffix: 'Theorem & Proof Workbook',
        desc: 'Given conditions, target statement, proof steps, and edge-case test.',
        build: (t) => [
          { type: 'h1', content: `${t} — Proof Sheet` },
          { type: 'callout', content: 'Given assumptions & domain:', meta: { calloutTone: 'info' } },
          { type: 'numbered', content: 'State core definition or lemma' },
          { type: 'numbered', content: 'Perform derivation step by step' },
          { type: 'numbered', content: 'Verify boundary conditions & conclude ∎' },
        ],
      },
      {
        suffix: 'Formula & Units Cheat Sheet',
        desc: 'Quick-lookup reference table of constants, equations, and SI units.',
        build: (t) => [
          { type: 'h1', content: `${t} — Formula Reference` },
          { type: 'table', content: '', rows: [['Name', 'Equation', 'SI Units', 'When to Use'], ['Core Law', '', '', '']] },
        ],
      },
      {
        suffix: 'Worked Problem Walkthrough',
        desc: 'Knowns, diagram cue, step-by-step algebra, and sanity check.',
        build: (t) => [
          { type: 'h1', content: `${t} — Worked Problem` },
          { type: 'columns', content: '', meta: { leftCol: 'GIVENS & UNITS\n• ', rightCol: 'TARGET UNKNOWN\n• ' } },
          { type: 'equation', content: 'x = (b^2 - 4*a*c)' },
          { type: 'callout', content: 'Sanity Check: Does magnitude & sign make physical sense?', meta: { calloutTone: 'tip' } },
        ],
      },
    ],
  },
  {
    key: 'med',
    label: 'Medical & Clinical',
    category: 'medical',
    icon: '🩺',
    pattern: 'ruled',
    topics: ['Cardiology', 'Pulmonology', 'Neurology', 'Endocrinology', 'Infectious Disease', 'Pediatrics', 'Pharmacology', 'Surgery Rounds', 'Psychiatry', 'Emergency Care'],
    formats: [
      {
        suffix: 'SOAP Progress Note',
        desc: 'Structured Subjective, Objective, Assessment, and Plan chart.',
        build: (t) => [
          { type: 'h1', content: `${t} — SOAP Note` },
          { type: 'callout', content: 'S: Chief complaint, HPI (OLDCARTS), meds, allergies.', meta: { calloutTone: 'info' } },
          { type: 'table', content: '', rows: [['Vital / Finding', 'Value', 'Normal Range'], ['BP', '', '<120/80'], ['HR', '', '60–100'], ['SpO2', '', '≥95%']] },
          { type: 'callout', content: 'A: Working diagnosis + ranked differential.', meta: { calloutTone: 'definition' } },
          { type: 'todo', content: 'P: Diagnostics, treatment, patient counseling & follow-up', checked: false },
        ],
      },
      {
        suffix: 'Differential Diagnosis Grid',
        desc: 'Compare likely causes, red flags, confirmatory tests, and management.',
        build: (t) => [
          { type: 'h1', content: `${t} — Differential Matrix` },
          { type: 'table', content: '', rows: [['Diagnosis', 'Key Clues', 'Red Flags', 'First-Line Test'], ['', '', '', '']] },
        ],
      },
      {
        suffix: 'Drug & Mechanism Card',
        desc: 'Class, MOA, dosing pearl, adverse effects, and contraindications.',
        build: (t) => [
          { type: 'h1', content: `${t} — Pharmacology Sheet` },
          { type: 'table', content: '', rows: [['Drug / Class', 'Mechanism', 'Key Side Effects', 'Contraindication'], ['', '', '', '']] },
          { type: 'callout', content: 'Clinical pearl: Monitor labs & renal/hepatic dose adjustments.', meta: { calloutTone: 'warning' } },
        ],
      },
      {
        suffix: 'OSCE Case Practice',
        desc: 'Timed station checklist covering history, physical exam, and counseling.',
        build: (t) => [
          { type: 'h1', content: `${t} — OSCE Checklist` },
          { type: 'todo', content: 'Introduced self, verified patient ID & consent', checked: false },
          { type: 'todo', content: 'Asked targeted HPI + red-flag screening', checked: false },
          { type: 'todo', content: 'Focused exam + explained plan in plain language', checked: false },
        ],
      },
    ],
  },
  {
    key: 'exam',
    label: 'Exam Prep',
    category: 'study',
    icon: '🎯',
    pattern: 'dot',
    topics: ['PSAT Reading', 'PSAT Math', 'SAT Writing', 'AP Biology', 'AP Calculus', 'AP Chemistry', 'GRE Quant', 'MCAT Biochem', 'LSAT Logic', 'IELTS Essay'],
    formats: [
      {
        suffix: 'Timed Drill Tracker',
        desc: 'Track pacing, accuracy % per section, and weakest question types.',
        build: (t) => [
          { type: 'h1', content: `${t} — Timed Drill Sheet` },
          { type: 'kpi', content: '', meta: { kpis: [{ label: 'Time Limit', value: '35 min', note: 'Strict' }, { label: 'Score', value: '-- / --', note: 'Target 85%+' }, { label: 'Skipped', value: '0', note: 'Review' }] } },
          { type: 'table', content: '', rows: [['Q#', 'Skill Tag', 'Guessed?', 'Correct?', 'Takeaway'], ['1', '', 'N', '', '']] },
        ],
      },
      {
        suffix: 'High-Yield Strategy Card',
        desc: 'Pacing rules, elimination heuristics, and last-minute reminders.',
        build: (t) => [
          { type: 'h1', content: `${t} — Strategy Playbook` },
          { type: 'callout', content: 'Golden Rule: Eliminate 2 wrong choices fast, flag hard items, protect pacing.', meta: { calloutTone: 'tip' } },
          { type: 'bullet', content: 'Top 3 traps I fall for:' },
          { type: 'bullet', content: 'Go-to shortcut for checking my answer:' },
        ],
      },
      {
        suffix: 'Score Reflection & Next Drill',
        desc: 'Post-mock debrief turning score gaps into weekly action items.',
        build: (t) => [
          { type: 'h1', content: `${t} — Practice Test Debrief` },
          { type: 'progress', content: 'Target Score Progress', meta: { progress: 65 } },
          { type: 'todo', content: 'Drill top 2 weak skills for 25 min tomorrow', checked: false },
          { type: 'todo', content: 'Re-solve every skipped question untimed', checked: false },
        ],
      },
      {
        suffix: 'Concept Cheat Sheet',
        desc: 'Condensed rules, examples, and toggleable quick-quiz questions.',
        build: (t) => [
          { type: 'h1', content: `${t} — Cheat Sheet` },
          { type: 'bullet', content: 'Core rule #1:' },
          { type: 'bullet', content: 'Core rule #2:' },
          { type: 'toggle', content: 'Quick Check Question', collapsed: true, meta: { toggleBody: 'Reveal worked answer here.' } },
        ],
      },
    ],
  },
  {
    key: 'law',
    label: 'Law & Policy',
    category: 'research',
    icon: '⚖️',
    pattern: 'ruled',
    topics: ['Contract Law', 'Torts', 'Constitutional Law', 'Criminal Procedure', 'IP & Copyright', 'Privacy Policy', 'Admin Law', 'Property Law', 'Evidence Rules', 'Policy Brief'],
    formats: [
      {
        suffix: 'Case Brief (IRAC)',
        desc: 'Issue, Rule, Application, Holding, and Dissent summary.',
        build: (t) => [
          { type: 'h1', content: `${t} — Case Brief` },
          { type: 'callout', content: 'Issue: What legal question is the court resolving?', meta: { calloutTone: 'definition' } },
          { type: 'h2', content: 'Rule & Application' },
          { type: 'paragraph', content: 'State controlling precedent, key facts, and court reasoning.' },
          { type: 'callout', content: 'Holding & Takeaway:', meta: { calloutTone: 'info' } },
        ],
      },
      {
        suffix: 'Policy Memo Outline',
        desc: 'Executive summary, options matrix, stakeholder risks, recommendation.',
        build: (t) => [
          { type: 'h1', content: `Policy Memo: ${t}` },
          { type: 'table', content: '', rows: [['Option', 'Cost', 'Equity Impact', 'Feasibility'], ['Status Quo', '', '', ''], ['Proposal A', '', '', '']] },
        ],
      },
      {
        suffix: 'Compliance Checklist',
        desc: 'Verify obligations, notices, retention rules, and audit sign-off.',
        build: (t) => [
          { type: 'h1', content: `${t} — Compliance Review` },
          { type: 'todo', content: 'Confirm scope & jurisdiction', checked: false },
          { type: 'todo', content: 'Check required disclosures & consent records', checked: false },
          { type: 'todo', content: 'Schedule next review date', checked: false },
        ],
      },
      {
        suffix: 'Argument vs Counterargument',
        desc: 'Side-by-side steelmanning table for debates, briefs, or exams.',
        build: (t) => [
          { type: 'h1', content: `${t} — Argument Map` },
          { type: 'columns', content: '', meta: { leftCol: 'PRIMARY ARGUMENT\n• Claim:\n• Authority:', rightCol: 'COUNTERARGUMENT\n• Objection:\n• Rebuttal:' } },
        ],
      },
    ],
  },
  {
    key: 'biz',
    label: 'Work & Business',
    category: 'work',
    icon: '📊',
    pattern: 'blank',
    topics: ['Product Launch', 'Quarterly OKRs', 'Weekly Team Sync', 'Client Proposal', 'Budget Forecast', 'Market Research', 'Hiring Loop', 'Content Calendar', 'SOP Playbook', 'Board Update'],
    formats: [
      {
        suffix: 'Executive Brief',
        desc: 'One-page summary with KPIs, key risks, and decisions required.',
        build: (t) => [
          { type: 'h1', content: `${t} — Executive Brief` },
          { type: 'kpi', content: '', meta: { kpis: [{ label: 'Status', value: 'On Track', note: 'Weekly' }, { label: 'Owner', value: 'Team', note: 'Lead' }, { label: 'Deadline', value: 'TBD', note: 'Target' }] } },
          { type: 'callout', content: 'Decision needed this week:', meta: { calloutTone: 'warning' } },
        ],
      },
      {
        suffix: 'Meeting Notes & Actions',
        desc: 'Attendees, agenda, decisions made, and owner-assigned next steps.',
        build: (t) => [
          { type: 'h1', content: `${t} — Meeting Notes` },
          { type: 'bullet', content: 'Date & Attendees:' },
          { type: 'h2', content: 'Key Decisions' },
          { type: 'bullet', content: 'Decision 1:' },
          { type: 'h2', content: 'Action Items' },
          { type: 'todo', content: '@Owner — Task description (Due: )', checked: false },
        ],
      },
      {
        suffix: 'Project Roadmap Table',
        desc: 'Track milestones, owners, dependencies, status, and launch dates.',
        build: (t) => [
          { type: 'h1', content: `${t} — Roadmap` },
          { type: 'table', content: '', rows: [['Milestone', 'Owner', 'Status', 'Due'], ['Phase 1', '', 'In Progress', ''], ['Phase 2', '', 'Planned', '']] },
        ],
      },
      {
        suffix: 'SWOT & Strategy Canvas',
        desc: 'Structured strengths, weaknesses, opportunities, and threats sheet.',
        build: (t) => [
          { type: 'h1', content: `${t} — SWOT Analysis` },
          { type: 'columns', content: '', meta: { leftCol: 'STRENGTHS\n• \n\nOPPORTUNITIES\n• ', rightCol: 'WEAKNESSES\n• \n\nTHREATS\n• ' } },
        ],
      },
    ],
  },
  {
    key: 'wrt',
    label: 'Writing & Creators',
    category: 'study',
    icon: '✍️',
    pattern: 'blank',
    topics: ['Blog Article', 'YouTube Script', 'Newsletter Issue', 'Persuasive Essay', 'Short Story', 'Podcast Outline', 'Book Summary', 'Case Study', 'Keynote Talk', 'Personal Journal'],
    formats: [
      {
        suffix: 'Draft & Hook Outline',
        desc: 'Craft opening hook, core thesis, beats, and memorable closing.',
        build: (t) => [
          { type: 'h1', content: `${t} — Draft Outline` },
          { type: 'callout', content: 'Hook (First 2 lines): Why should the reader care right now?', meta: { calloutTone: 'tip' } },
          { type: 'h2', content: 'Main Beats' },
          { type: 'numbered', content: 'Setup / Problem' },
          { type: 'numbered', content: 'Key insight or story' },
          { type: 'numbered', content: 'Takeaway & call to action' },
        ],
      },
      {
        suffix: 'Editing & Polish Checklist',
        desc: 'Tighten clarity, cut filler words, verify facts, and read aloud.',
        build: (t) => [
          { type: 'h1', content: `${t} — Revision Pass` },
          { type: 'todo', content: 'Cut weak adverbs & repeated phrasing', checked: false },
          { type: 'todo', content: 'Verify every stat, link & quote', checked: false },
          { type: 'todo', content: 'Read aloud using Read-Aloud Reader bar', checked: false },
        ],
      },
      {
        suffix: 'Research & Quotes Bank',
        desc: 'Collect raw quotes, anecdotes, and source links before drafting.',
        build: (t) => [
          { type: 'h1', content: `${t} — Ideas & Quotes Bank` },
          { type: 'quote', content: 'Paste memorable quote or observation here.' },
          { type: 'bullet', content: 'Supporting link / source:' },
        ],
      },
      {
        suffix: 'Storyboard & Shot Table',
        desc: 'Pair spoken narration, visual cues, and timing notes cleanly.',
        build: (t) => [
          { type: 'h1', content: `${t} — Storyboard` },
          { type: 'table', content: '', rows: [['Time', 'Visual / Slide', 'Spoken Script', 'Cue'], ['0:00', 'Title', '', 'Hook']] },
        ],
      },
    ],
  },
  {
    key: 'eng',
    label: 'Engineering',
    category: 'science',
    icon: '⚙️',
    pattern: 'isometric',
    topics: ['Circuit Design', 'CAD Assembly', 'Control Systems', 'Thermal Model', 'Structural Load', 'Embedded Firmware', 'Robotics Lab', 'Signal Processing', 'Power Budget', 'QA Test Plan'],
    formats: [
      {
        suffix: 'Design Specification',
        desc: 'Requirements, tolerances, interfaces, and verification criteria.',
        build: (t) => [
          { type: 'h1', content: `${t} — Design Spec` },
          { type: 'table', content: '', rows: [['Requirement', 'Target', 'Tolerance', 'Verified?'], ['Performance', '', '', '☐']] },
        ],
      },
      {
        suffix: 'Test & Validation Matrix',
        desc: 'Unit, bench, stress, and environmental verification log.',
        build: (t) => [
          { type: 'h1', content: `${t} — Test Matrix` },
          { type: 'table', content: '', rows: [['Test ID', 'Condition', 'Expected', 'Measured', 'Pass/Fail'], ['T1', '', '', '', '']] },
        ],
      },
      {
        suffix: 'Bill of Materials (BOM)',
        desc: 'Parts, quantities, vendor links, unit cost, and lead times.',
        build: (t) => [
          { type: 'h1', content: `${t} — Bill of Materials` },
          { type: 'table', content: '', rows: [['Part', 'Spec', 'Qty', 'Unit $', 'Source'], ['', '', '1', '', '']] },
        ],
      },
      {
        suffix: 'Failure Modes (FMEA)',
        desc: 'Identify failure risks, severity, likelihood, and mitigations.',
        build: (t) => [
          { type: 'h1', content: `${t} — FMEA Risk Table` },
          { type: 'table', content: '', rows: [['Failure Mode', 'Impact', 'Severity', 'Mitigation'], ['', '', 'Med', '']] },
        ],
      },
    ],
  },
  {
    key: 'per',
    label: 'Personal & Life',
    category: 'work',
    icon: '🌿',
    pattern: 'dot',
    topics: ['Daily Journal', 'Weekly Reset', 'Habit Tracker', 'Reading Log', 'Travel Plan', 'Budget Sheet', 'Fitness Plan', 'Meal Prep', 'Goal Setting', 'Gratitude Log'],
    formats: [
      {
        suffix: 'Planner & Focus Sheet',
        desc: 'Top 3 priorities, time blocks, energy check, and evening recap.',
        build: (t) => [
          { type: 'h1', content: `${t} — Focus Plan` },
          { type: 'todo', content: 'Priority #1 (Most important)', checked: false },
          { type: 'todo', content: 'Priority #2', checked: false },
          { type: 'todo', content: 'Priority #3', checked: false },
          { type: 'callout', content: 'Evening reflection: One win + one tweak for tomorrow.', meta: { calloutTone: 'tip' } },
        ],
      },
      {
        suffix: 'Tracking Table',
        desc: 'Log entries, progress status, notes, and quick numeric checks.',
        build: (t) => [
          { type: 'h1', content: `${t} — Log & Tracker` },
          { type: 'table', content: '', rows: [['Date', 'Item', 'Progress', 'Notes'], ['', '', '', '']] },
        ],
      },
      {
        suffix: 'Checklist & Prep',
        desc: 'Repeatable checklist so nothing gets forgotten.',
        build: (t) => [
          { type: 'h1', content: `${t} — Checklist` },
          { type: 'todo', content: 'Essential step 1', checked: false },
          { type: 'todo', content: 'Essential step 2', checked: false },
          { type: 'todo', content: 'Essential step 3', checked: false },
        ],
      },
      {
        suffix: 'Reflection & Notes',
        desc: 'Open prompts for clarity, lessons learned, and next steps.',
        build: (t) => [
          { type: 'h1', content: `${t} — Reflection` },
          { type: 'bullet', content: 'What went well?' },
          { type: 'bullet', content: 'What surprised me?' },
          { type: 'bullet', content: 'What will I adjust next time?' },
        ],
      },
    ],
  },
];

/** 12 packs × 10 topics × 4 formats = 480 rich, distinct templates! */
export const GENERATED_480_TEMPLATES: WorkspaceTemplate[] = DOMAIN_PACKS.flatMap((pack, pIdx) =>
  pack.topics.flatMap((topic, tIdx) =>
    pack.formats.map((fmt, fIdx) => ({
      id: `tpl_${pack.key}_${tIdx}_${fIdx}`,
      title: `${topic}: ${fmt.suffix}`,
      icon: pack.icon,
      category: pack.category,
      description: `${pack.label} template — ${fmt.desc}`,
      cover: COVERS[(pIdx + tIdx + fIdx) % COVERS.length],
      pattern: pack.pattern,
      blocks: fmt.build(topic),
    }))
  )
);
