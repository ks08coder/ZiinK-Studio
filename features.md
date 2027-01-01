# ZiinK Studio — Every Single Feature Explained Simply (Frame-by-Frame Field Manual)

> **What this document is:**
> This guide explains **every single screen, button, tab, toggle, slider, tool, menu, shortcut, safety lock, and backend trick** in **ZiinK Studio**.
> It is written in plain, blunt, "caveman-simple" words — even the most obvious buttons (like clicking **X** to close, dragging a handle to move, or pressing **Play** to start a timer) are spelled out step by step. Nothing skipped.

> **The One Big Golden Rule of ZiinK Studio:**
> Your personal notes live **on your own device** inside your browser's built-in filing cabinet (**IndexedDB**).
> That personal space (**Personal Vault**) is **free forever**, works with **zero internet**, needs **zero login**, and **no boss or organization can ever lock you out of it**.
> Cloud login, live study rooms, and organization tools are **optional extras**.

---

## Quick Map: Where Everything Lives on Screen

When you open ZiinK Studio, the screen splits into simple boxes:

```text
+-------------------------------------------------------------------------+
| [TOP BAR] Menu | Breadcrumb | Pinned Tools | Search | AI | Studio | You |
+-------------------------------------------------------------------------+
| [TAB BAR] Open Page Tabs | + | Save Dot | Compare | Canvas/Notes/Split  |
+--------------+------------------------------------------+---------------+
| [LEFT]       | [MIDDLE — MAIN WORKSPACE]                | [RIGHT]       |
| Library      | Where you type notes, draw on infinite   | Research      |
| Sidebar:     | canvas, or read & edit pages.            | Studio        |
| Books        | (Can show Canvas, Notes, or Both Split!) | (Closed first |
| > Notebooks  |                                          | so screen is  |
|   > Notes    |   [FLOATING THINGS can sit on top:]      | calm & clean) |
|     > Pages  |   • Study Hub Timer & Music Dock         |               |
|              |   • Floating Calculator                  |               |
|              |   • Quick Scratchpad                     |               |
|              |   • ZiinK AI Chat window                 |               |
+--------------+------------------------------------------+---------------+
```

**Good to know right away:**
- If a box pops up on top of everything, it is a **modal** (a popup window).
- Almost every popup closes when you press **`Esc`** on your keyboard, click the **`X`** button in its top-right corner, or click the dark area outside the box.
- **Exception (smart on purpose):** If your **Study Hub** timer, ambient music, or floating YouTube player is running, closing or pressing `Esc` does **not** kill your sound or timer — it shrinks it into a tiny floating dock instead so you keep studying!

---

## Frame 1 — Left Library Sidebar (Your Filing Cabinet)

Think of this like physical shelves in a room. There are **4 layers**, from biggest to smallest:

```text
Book  (biggest box — like a whole school subject, e.g., "Biology 101")
  └── Notebook  (folder inside the book — e.g., "Week 1 Lectures")
        └── Note  (one topic — e.g., "Cell Structure")
              └── Page  (one sheet of paper inside the note — can be Canvas, Notes, or Split)
```

### Every button inside the Left Sidebar:
1. **Collapse Sidebar button** (top of sidebar): Click it to fold the left shelf away so your writing area gets wider. Shortcut: **`Ctrl+\`** (Windows) or **`Cmd+\`** (Mac). Click again to bring it back.
2. **New Book button (`+`)**: Makes a brand-new biggest box. You type a name (like `"Neurobiology 301"`) and an optional short description (what this subject is about).
3. **3 Filter Tabs at the top:**
   - **`All`** — Shows every Book, Notebook, Note, and Page you have.
   - **`Saved`** (Favorites) — Shows only the items you starred/saved as favorites so you find important stuff fast.
   - **`Recent`** — Shows the last **10 notes** you opened, newest first.
4. **Collapse All / Expand All button**: One click folds every single Book, Notebook, and Note shut. Click again to pop every single one open.
5. **Little Arrow (Chevron) next to each item**: Click it to open or close **just that one** Book, Notebook, or Note.
6. **Color Strip / Book Accent Color**: Each Book has its own color dot/bar so your eyes can tell subjects apart fast.
7. **Mode Icon next to each Page**: Tiny picture telling you if that page is in **Canvas**, **Notes**, or **Split** mode.
8. **Three-Dot Menu (or Right-Click) on any Book, Notebook, Note, or Page:**
   - **`New notebook`** (on a Book) — Makes a folder inside that Book.
   - **`New note`** (on a Notebook) — Makes a new topic inside that Notebook.
   - **`New page`** (on a Note) — Adds a fresh sheet of paper inside that Note.
   - **`Rename / describe`** — Lets you change the name and description text.
   - **Change Book Color** — Picks a new color for the Book.
   - **Favorite / Unfavorite** — Pins or unpins the item into the `Saved` tab.
   - **`Duplicate`** — Makes an exact copy right next to the original.
   - **Delete** — Asks you **right inside the app** ("Are you sure?") before deleting. Never uses ugly browser popup boxes.
9. **Active Book Source Count Badge**: Small number showing how many PDFs/files/links are attached to the Book you are currently in. Click it to jump straight to the **Sources** panel on the right.
10. **Quick Jump to Handwriting Profile**: Opens your personal pen/handwriting font settings.

---

## Frame 2 — Global Top Bar (The Control Strip Across the Very Top)

Going left to right across the top edge of the app:

1. **Sidebar Toggle button**: Hides or shows the Left Library Sidebar (`Ctrl/Cmd+\`).
2. **Brand Name & Breadcrumb (`ZiinK Studio` / current Book)**: Shows which app and Book you are currently looking at.
3. **User-Pinnable Shortcut Buttons** (you pick which ones sit right here in Customization):
   - **`Study`** — Opens Study Hub (Focus Timer, Ambient Music, YouTube, Logs).
   - **`Σ`** — Opens Formula Toolkit (equations, constants, symbols).
   - **`Teach`** — Opens Faculty Whiteboard (classroom slides & drawing board).
   - **`Templates`** — Opens Template Gallery (ready-made page layouts).
   - **`Voice`** — Opens Voice Lecture Mode (speak or paste messy lecture text).
   - **`Graph`** — Opens Knowledge Graph (visual spiderweb of linked notes).
   - **`Exam`** — Opens Exam Simulator (timed mock tests).
   - **`Share`** — Opens Share & Classroom (share codes and exports).
4. **Search button (`Ctrl/Cmd+K`)**: Opens the global search box / Command Palette to jump to any note, page, PDF, handwriting text, or tool.
5. **ZiinK AI button (`Ctrl/Cmd+J`)**: Opens or closes the floating ZiinK AI Chat window.
6. **Research Studio Toggle (`Ctrl/Cmd+Shift+\`)**: Opens or hides the right-hand Research Studio panel. Starts **closed** the first time you open the app so the screen feels calm.
7. **Tool Deck Dropdown** (organized into **5 tidy groups** so you never hunt through a giant wall of buttons):
   - **Write & Capture:** Blank Note, Quick Scratchpad, Quick-Capture Inbox, Templates, Voice Lecture Mode, Formula Toolkit (`Σ`), Handwriting Profile.
   - **Documents & Media:** PDF & Image Studio, Word (`.docx`) Editor, Faculty Whiteboard (Teach), Web & YouTube Browser.
   - **Study & Practice:** Study Hub (Timer & Music), Study Calendar & Queue, Study Analytics & Drills, Exam Simulator, Knowledge Graph, Cross-Book Synthesis.
   - **Collaborate & Org:** Study Rooms (Live), Share & Classroom LMS, Plans & Organizations.
   - **Workspace & System:** Customize Theme & Prefs, Version History, Backup & Export, Help & Shortcuts, Developer Portal.
8. **Install App Button (PWA)**: Lets you install ZiinK Studio onto your phone, tablet, or computer like a real app so it opens in its own window and works offline. (Lives in both the top bar and the menu.)
9. **Sun / Moon Theme Toggle**: One click flips between **Light Mode** (bright paper) and **Dark Mode** (easy on eyes at night).
10. **Profile Avatar Circle** (far right): Shows your initials and color. Click it to switch local profiles, edit your display name, sign in with **Google** or **Email & Password**, or sync your summary to the cloud.

---

## Frame 3 — Workspace Tab Bar (Just Under the Top Bar)

Works like web browser tabs, except each tab is one Page inside your workspace.

1. **Left / Right Scroll Arrows (`<` / `>`)**: When you open lots of tabs, click these to slide left or right along the tab strip.
2. **Each Open Tab:**
   - Hover over it to see the full path: `Book › Note › Page`.
   - Click it to jump to that page.
   - **Pin button** (thumbtack icon): Pins the tab so it stays put and won't get closed by "Close all unpinned tabs".
   - **Close button (`X`)**: Closes just that tab. (Your page is NOT deleted — it stays safe in your sidebar!)
   - **Right-click on a tab:**
     - `Rename tab (F2)` — Type a new name right there on the tab.
     - `Copy link to block / page` — Copies a jump link to your clipboard.
     - `New page in active note` — Adds a fresh page tab.
     - `Close tab` — Closes that tab.
     - `Close all unpinned tabs` — Cleans up every tab that is not pinned.
3. **New Page button (`+`)**: Creates a brand-new blank page inside the current Note and opens it in a tab.
4. **Open Another Page in Tab button**: Lets you pick any existing Note or Page from your library and open it as a new tab.
5. **Save Status Dot** (tiny indicator):
   - Shows **Saving…** while writing to IndexedDB.
   - Shows **All changes saved** when your work is safely on disk.
   - Shows **Save error** if your browser storage ran out of room or hit a snag.
6. **Compare Notes Side-by-Side button**: Opens a second note next to your current note so you can read both at once without flipping back and forth.
7. **3-Way View Mode Switcher** (for the active page):
   - **`Canvas`** — Full infinite drawing board.
   - **`Notes`** — Full text editor (Block Notes or Flow Markdown).
   - **`Split`** — Both side by side! Canvas on one side, typed Notes on the other.

---

## Frame 4 — Writing Notes: Block Notes Editor

This editor builds a page out of **blocks** (stackable pieces, like Lego bricks — one paragraph, one heading, one checklist, one table, etc.).

### How to type & use it:
- Click anywhere and start typing.
- Press **`Enter`** to start a new block below.
- Press **`Shift+Enter`** to make a line break **inside** the same block.
- Type **`/`** (forward slash) to open the **Slash Block Menu** and pick what kind of brick you want:
  - Plain **Paragraph**
  - **Heading 1** (big title), **Heading 2** (medium), **Heading 3** (small), **Heading 4** (tiny label)
  - Bullet list, numbered list, todo checklist
  - **Callout boxes:** `Note`, `Tip`, `Caution`, `Definition` (colored highlight boxes!)
  - **Tables**, **Equations**, **Code blocks**, dividers, and quotes
- **Block Colors & Card Backgrounds:**
  - Block tint swatches: `Default`, `Warm`, `Sage`, `Ink`, `Rose`, `Plum`.
  - Text/accent swatches: `Default`, `Teal`, `Forest`, `Amber`, `Crimson`, `Violet`.
  - Header banner gradients: `None`, `Parchment`, `Fjord`, `Sage`, `Clay`, `Slate`.
- **Handwriting Fonts available inside notes:**
  - `Kalam` (compact print-cursive), `Caveat` (fluid cursive), `Architects` (block print), `Patrick` (warm classroom), `Indie` (airy relaxed), `Gel Pen` (Shadows Into Light).
- **Offline Spell Check:** Underlines typos directly inside paragraphs using your device dictionary (can be turned on/off in Customization).
- **Smart Inline Autocomplete (Ghost Text):**
  - While you type, faded gray words may appear ahead of your cursor (everyday phrases, essay transitions, macros like `;email` or `;hi`, math, or unit conversions).
  - Press **`Tab`** to accept it. Keep typing to ignore it.
  - **Anti-echo hygiene:** It strips `/ask`, `??`, `# headings`, and `[1]` citations from its brain so it doesn't awkwardly repeat your title back to you!
- **Inline Math (`= expr`):** Type `= (9.81 * 5^2) / 2` or `500 ml to l` and get the exact answer calculated locally with zero internet.
- **Inline Question Routing (`/ask` or `??`):** If you type a question like `?? what is osmosis?` and hit continue, ZiinK **knows it's a question** and routes it to the answer engine instead of spitting out fake continuation text.
- **12 One-Click AI Block Actions** (organized in 4 groups):
  - *Draft:* `Continue writing`, `Expand from sources`, `Make longer`
  - *Edit:* `Make shorter`, `Tighten clarity`, `Fix spelling & grammar`
  - *Synthesize:* `Summarize below`, `Extract action items`, `Verify & cite sources`
  - *Study:* `Explain simply`, `Generate quiz questions`, `Translate (Spanish)`
- **Instant AI Shortcuts:** **`Ctrl/Cmd+Enter`** or **`Ctrl/Cmd+Space`** triggers instant AI Continue right at your cursor.
- **Per-Page Undo / Redo & Always-Visible Toolbar:** Top bar includes **Undo** (`Ctrl/Cmd+Z`), **Redo** (`Ctrl/Cmd+Shift+Z` / `Ctrl+Y`), **Bold** (`Ctrl/Cmd+B`), **Italic** (`Ctrl/Cmd+I`), **Strikethrough**, **Inline Code**, **Highlight**, **Link** (`Ctrl/Cmd+K`), **Clear Formatting**, and **Copy Markdown**.
- **Race-Condition Shield:** If you switch notes or keep typing fast while an AI answer is still cooking, the old slow answer is **silently thrown in the trash** so it never scribbles over the wrong note!

---

## Frame 5 — Writing Notes: Flow Markdown Editor

For people who want a quiet, paper-smooth writing page instead of separate Lego blocks.

- Write straight Markdown (`#` headings, `**bold**`, `*italic*`, `- [ ]` tasks, code fences, links).
- **Inline AI Continue** with **`Ctrl/Cmd+Enter`** or **`Ctrl/Cmd+Space`**.
- **Inline Ghost Text** accepted with **`Tab`**.
- **Citation Insertion & Formatting** in 4 real academic styles: **`APA`**, **`MLA`**, **`IEEE`**, **`Chicago`**.
- **Transform shortcut:** Type **`-> ai`** or **`::`** to tighten or rewrite the active sentence or selected text.
- **YAML Frontmatter round-trip:** Clean metadata header preserved when exporting or importing `.md` files.

---

## Frame 6 — Infinite Canvas (Giant Endless Drawing & Thinking Board)

A sheet of paper that never runs out of space in any direction.

### Drawing & Object Tools (Keyboard shortcuts in parentheses):
- **Select (`V`)**: Click items to move, resize, rotate, or pick them.
- **Pan (`H` or hold `Space` + Drag)**: Grab the whole board and slide it around.
- **Pen (`P`)**: Smooth freehand ink. Turns shaky mouse/stylus lines into smooth curved lines (cubic Bézier fitting).
- **Highlighter (`M`)**: Wide see-through marker for highlighting text or sketches.
- **Eraser (`E`)**: Rubs out ink.
- **Rectangle (`R`)**, **Ellipse / Circle (`O`)**, **Arrow (`A`)**, **Line**: Draw clean shapes.
- **Text Box (`T`)**: Click to place a movable box of typed words.
- **Sticky Note (`S`)**: Click to drop a movable colored sticky note.
- **Study Tape**: Cover part of your notes/diagram with a peelable tape strip! Click **Reveal all / Hide all Study Tapes** to quiz yourself (active recall).
- **Pinned PDF Pages & Edited Images**: You can pin any PDF page or edited photo directly onto the canvas and draw all over it!

### Smart Canvas Helpers (Top/Bottom Canvas Toolbar):
- **Undo / Redo** (`Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`) — also restores raw hand-drawn ink if Smart Ink snapped it into a shape you didn't want!
- **Canvas Background Pattern switcher**: Change between blank, grid, dots, ruled lines, etc.
- **Snap to Grid (`G`)**: Shows a grid and gently snaps shapes onto neat lines.
- **Straightedge Ruler**: Puts a movable ruler on screen so you can draw dead-straight lines.
- **Quick Calculator & Unit Converter button**: Opens the floating calculator right next to your canvas.
- **Smart Ink Toggle (`ON/OFF`)**:
  - **QuickShape:** Draw a sloppy circle, rectangle, triangle, diamond, line (with angle snapping), arrow, wave, parabola, or overlapping Venn diagram → it snaps into a crisp textbook shape!
  - Detects geometric right-angle, parallel, and perpendicular marks.
  - **Cursive handwriting protection:** Smart enough **not** to accidentally turn your handwritten words into circles or triangles!
  - **Scribble-to-Erase:** Scribble back and forth over a mistake to erase it fast.
- **Palm Rejection / Stylus-Only Ink Toggle (`ON/OFF`)**: Lets you rest your palm on a tablet screen without leaving accidental dots everywhere.
- **Handwriting & Canvas Autocomplete Toggle (`ON/OFF`)**: Offers smart suggestions as you write on the canvas.
- **Convert Handwriting to Editable Text button**: Reads ink on the canvas and sends typed text straight into your Notes.
- **Background Style Picker on selected text:** `Highlight Cloud`, `Canvas Block`, `Handwritten`.
- **Selection Actions** (when you click an object):
  - `Duplicate`, `Rotate 15°`, `Bring to front`, `Send to back`, `Delete selected`.
- **Minimap Radar** (corner mini-map): Click anywhere inside the tiny radar map to teleport your camera to that corner of the giant board. Can be toggled on/off.
- **Zoom Controls:** `Zoom out`, `Reset to 100%`, `Zoom in`, `Fit to content` (or **`Ctrl/Cmd + Scroll wheel`**).
- **Export Canvas:** **`Export PNG`** (flat picture) or **`Export SVG`** (crisp infinite-zoom vector file).
- **Clear Page Canvas button**: Wipes the current canvas page clean.
- **Right-Click Context Menu on Canvas:**
  - On an item: `AI Continue text`, `Duplicate`, `Bring to front`, `Send to back`, `Copy text`, `Delete item`.
  - On empty space: `Add text box here`, `Add sticky note here`, `Fit to content`, `Reset zoom (100%)`.

---

## Frame 7 — Page Reader Bar (Reads Your Page Out Loud)

When you hit **Read Aloud**, a slim audio bar appears:

- **Play / Pause button**: Your browser speaks the active page out loud (uses built-in device speech — works offline!).
- **Stop button**: Stops reading and rewinds to the start.
- **Playback Speed selector**: Speed up or slow down the voice.
- **Download Briefing Script (`.md`) button**: Saves a clean Markdown reading script to your computer.
- **Close (`X`) button**: Dismisses the reader bar.

---

## Frame 8 — Right Panel: Research Studio (5 Tabs)

Starts closed on first visit. Open it with **`Ctrl/Cmd+Shift+\`** or the top-bar Studio button.

### Tab 1 — `Sources` (Your Reference Material)
- Upload PDFs, Word (`.docx`), text files, paste notes, or fetch safe web URLs (protected by SSRF server guards).
- Check or uncheck which sources are active for the AI.
- **Strict Sources Only toggle**: Forces the AI to answer **only** from your checked sources — it will refuse to peek at your scratchpad or guess facts.

### Tab 2 — `Studio` (13 One-Click Study & Writing Outputs)
Generate clean structured docs from your sources & notes:
1. **`FAQ`** (Questions & Answers)
2. **`Timeline`** (Order of events)
3. **`Key Takeaways`** (Main bullet points)
4. **`Structured Notes`** (Clean outline)
5. **`Comparison Table`** (Side-by-side table)
6. **`Glossary`** (Term → meaning list)
7. **`Blog Post`** (Readable article)
8. **`Slide Deck Outline`** (Presentation plan)
9. **`Infographic Spec`** (Visual layout blueprint)
10. **`Video Overview Script`** (Narration script)
11. **`Custom Report`** (Tailored report)
12. Plus Study Brief / Study Guide synthesis options.

### Tab 3 — `Learn` (Flashcards & Quizzes)
- **Offline Flashcards Generator**: Builds short, clean Front/Back definition cards from your sources/notes (zero internet needed).
- **Spaced-Repetition Rating Buttons (SM-2 scheduling):** After flipping each card, tell the app how hard it was:
  - **`Again`** (I forgot — show again very soon)
  - **`Hard`** (Struggled — show again soon)
  - **`Good`** (Got it — normal wait)
  - **`Easy`** (Too easy — wait a long time before showing again)
- **Offline Quiz Generator**: Makes multiple-choice and recall questions with duplicate-option blocking and guaranteed **4 answer choices** on MCQs.

### Tab 4 — `Map` (Mind Map)
- Turns your topic into a branching tree diagram showing how ideas connect.
- If your note is still empty, shows a friendly message telling you what to add first instead of crashing.

### Tab 5 — `Audio` (Audio Overview)
- Generates a clean spoken study briefing / dual-host Alex & Sam script (skips raw markdown tables and formatting tags automatically).
- Includes a 1-click **Load AI** button for the free in-browser **WebGPU LLM** (`@mlc-ai/web-llm`) so Alex & Sam scripts sound like a natural podcast with zero API keys.

---

## Frame 9 — Floating ZiinK AI Chat (`Ctrl/Cmd+J`)

Your smart study buddy panel that can float or dock beside your notes.

- **5 Teaching/Tone Modes:**
  - **`Balanced`** — Normal helpful answer.
  - **`Teach Me`** — Explains step by step like a patient tutor.
  - **`Concise`** — Short and straight to the point.
  - **`Research`** — Deeper, structured, citation-heavy.
  - **`Exam Prep`** — Focuses on testable facts and practice.
- **6 Brain / Engine Modes:**
  - **`Local`** (`Sovereign`) — **100% offline** ZiinK Core v2 RAG (stemming, filler filtering, math, quizzes, flashcards, gap audits, Canvas + Note + Source context). Zero downloads, zero internet calls.
  - **`WebLLM`** (`Free In-Browser GPU AI`) — Real open-weight generative LLM (`Llama 3.2 1B`, `Qwen 2.5 1.5B`, or `Llama 3.2 3B`) running right on your GPU via WebGPU. **Zero API keys, zero server cost**, cached locally after first download; automatically falls back to Local RAG if WebGPU isn't available.
  - **`Hybrid`** (`Auto-Hybrid`) — Tries local brain first; only asks the cloud if allowed and confidence is low.
  - **`Turbo`** — Low-latency cached synthesis (when server cloud is set up).
  - **`Core`** (`Deep Audit`) — Full contradiction check, gap check, and citation trace.
  - **`Std`** — Standard fast grounded chat.
- **Anti-Hallucination Grounding:** Every citation tag `[1]`, `[2]` is checked against real source chunks. If a claim is not backed by your sources, the app strips the fake citation and stamps it **`[Unverified — not entailed by sources]`**. If there's no evidence at all, it honestly says it doesn't know.
- **Enter / `Ctrl+Enter`** sends your message.

---

## Frame 10 — Floating Helper Tools

Little pop-out tools that sit on top of your work so you don't lose your place:

### 1. Quick Scratchpad (`Alt+S`)
- Small slide-out drawer for messy temporary notes or reminders.
- Works **even inside True Focus / Zen Mode**.
- Stays saved locally on your device.
- Has a **`X`** button to close.

### 2. Floating Calculator (3 Tabs)
- **`Basic`** — Normal keypad: `C`, `(`, `)`, `÷`, `7–9`, `×`, `4–6`, `−`, `1–3`, `+`, `0`, `.`, `DEL`, `=`.
- **`Scientific`** — Type expressions like `(12*8)+sqrt(81)`, `log`, `asin`, trig, powers. Stops nonsense math with clear errors (`sqrt(-1)`, `log(0)`, `asin(2)`).
- **`Units`** — Converts measurements accurately (like `ml -> l`, `gb -> mb`, `atm -> kpa`).
- **Calculation History button**: Shows past answers so you don't retype them.
- **Close (`X`) button**: Hides the calculator.

### 3. Quick-Capture Inbox
- Fast drop-box for random thoughts, quotes, excerpts, or reminders you want to sort later.
- Optional **`https://` URL** box to attach a link.
- **Delete button** (trash icon) on each item.

---

## Frame 11 — Study Hub + Floating Minimized Timer & Music Dock (`Alt+T`)

Your personal focus room — **now with a non-disturbing floating mini-dock!**

### Top Header Controls:
- Live mini countdown (`mm:ss • LIVE`) shown right in the header when running.
- **`Float` button** (shrink icon): Minimizes Study Hub into a tiny draggable corner widget while keeping your timer, ambient sounds, and YouTube player running!
- **`X` button (or pressing `Esc` or clicking outside):**
  - If a timer, ambient sound, or floating YouTube video is active → **automatically shrinks to the floating dock** so you don't accidentally ruin your focus session!
  - If nothing is active → closes cleanly.

### What the Floating Minimized Hover Dock Does (When Minimized):
1. **Draggable Handle** (grip dots icon): Grab and drag the dock anywhere on screen. Automatically stays inside the screen edges — even on narrow phone screens or when resizing the browser window!
2. **Pass-Through Outer Area:** Clicking anywhere *around* the dock clicks your notes/canvas normally — it never blocks your work.
3. **Live Timer Pill:**
   - Status dot: **Green pulsing** when running, **Amber** when paused midway, **Accent color** when idle.
   - Big clear **`mm:ss`** countdown clock.
   - **2px progress bar** along the bottom showing how much of the session has finished.
   - **Play / Pause** button.
   - **Reset** button (appears when paused midway).
4. **Browser Tab Title Sync:** While the timer runs, the browser tab itself updates to **`(24:59) ZiinK Studio`** so you see your time even when working in another tab! Restores `ZiinK Studio` when paused or closed.
5. **Quick Ambient Mixer Popover button** (sliders/speaker icon):
   - Opens a compact mini-mixer right above the timer pill.
   - Has **Play / Stop** button + 4 live volume sliders (**Rain**, **Brown**, **Lo-Fi**, **Alpha**) with `%` readouts.
6. **Persistent Floating YouTube Mini-Player:**
   - **Zero-Reload Continuity:** The YouTube `<iframe>` stays mounted in one fixed overlay that smoothly tracks the full modal slot OR the floating mini-player slot — your music **never stops or reloads** when minimizing, expanding, or switching size!
   - **`Compact` / `Video` toggle**: Shrinks the video into a slim audio-focused strip or opens the 16:9 mini-video preview.
   - **Close (`X`) on mini-player**: Stops just the floating YouTube player while leaving your timer running.
   - Draggable by the mini-player title bar too!
7. **Expand button** (grow icon): Pops the full Study Hub window back open.
8. **Hard Close (`X`) on the floating dock**: Stops timer, stops ambient audio, closes YouTube mini-player, and shuts down Study Hub cleanly.

### The 4 Tabs Inside Full Study Hub:
1. **`Focus Timer`:**
   - **5 Presets:** `Pomodoro 25m`, `Deep Work 50m`, `Sprint 15m`, `Review 20m`, `Custom` (1 to 180 minutes).
   - Big giant clock display (`mm:ss`).
   - Session goal text box ("What are you focusing on?").
   - **`Start Focus` / `Pause`** button and **Reset** button.
   - Plays a gentle 3-note Web Audio chime when time hits `00:00` and saves the finished session automatically!
   - **3 Live Stat Cards:** `Today` minutes, `Total Logged` minutes, `Day Streak`.
2. **`Ambient Music` (100% Offline Web Audio Synthesizer):**
   - Zero ads, zero tracking, works offline — generated mathematically right inside your browser!
   - **`Play Mix` / `Stop Mixer`** button.
   - **4 Independent Volume Sliders (0–100%):**
     - `Soft Rain Window` (bandpass-filtered rain noise)
     - `Warm Library Brown Noise` (low-pass deep rumble)
     - `Lo-Fi Warm Chord Pad (Fmaj7)` (soft warm triangle-wave chord drone)
     - `Alpha Focus Beat (10Hz gentle)` (200Hz / 210Hz focus tone)
   - Plus built-in **Search YouTube Study Music** bar with one-click preset chips (`lofi hip hop study beats`, `classical piano for studying`, `ambient brown noise focus`, `ghibli study music`).
3. **`YouTube Study`:**
   - Embedded privacy-enhanced `youtube-nocookie.com` player.
   - Checkbox: **`Keep playing as floating mini-player when minimized`** + **`Pop out float`** shortcut button.
   - Live YouTube search bar with preset chips (`lofi study beats`, `calculus crash course`, `organic chemistry review`, `pomodoro study with me`).
   - Paste any YouTube URL or 11-character video ID + optional bookmark label → **`Load`** and auto-save!
   - **`+ Drop video reference into current note`** button (drops a clickable timestamped note into your active page!).
   - **Saved Study Streams** grid (click to play, trash icon to delete). Saves up to 12 bookmarks locally.
4. **`Study Logs`:**
   - **7-Day Bar Chart** showing minutes studied each day.
   - Shows `Synced with Cloud` (if signed in) or `Saved locally`.
   - **Manual Log Form:** Add minutes (1–600), optional note, click **`Log`**.
   - Scrollable history list of past sessions showing book name, note, date/time, and duration.

---

## Frame 12 — Every Other Study, Writing & Teaching Modal

### 1. Study Calendar & Queue
- **3 Views:** **`Month`**, **`Week`**, **`Agenda`**.
- **4 Color-Coded Event Types:** `Exam`, `Study Session`, `Assignment`, `Review`.
- Schedule study blocks and review queues so you know what to revise next.

### 2. Study Analytics & Drills
- **3 Tabs:** **`Overview`**, **`Self-Compare`** (compare your own past vs. present progress — healthy self-growth, zero shaming), **`Badges`**.
- Generates targeted drill decks from terms you missed.

### 3. Exam Simulator
- Timed practice test mode built from your study material.
- Concise written answer boxes + grading + score feedback.

### 4. Knowledge Graph
- Visual interactive map showing how your notes, wikilinks, and citations connect like a spiderweb.
- **Node Filter Box** (`Filter node...`) to find a specific topic fast.
- **1–2 Hop Focus button**: Zooms the web to only show topics right next to the one you clicked.

### 5. Cross-Book Synthesis
- Compare notes across **multiple Books** at once!
- **3 Modes:** **`Compare & Synthesize`**, **`Spot Contradictions`** (finds where two books disagree!), **`Master Exam Guide`**.

### 6. Voice Lecture Mode
- Speak into your microphone **or** paste a messy raw lecture transcript (even one giant run-on sentence with zero periods!).
- ZiinK Core breaks it into clean **headings**, **bullet points**, **action items**, **equations**, and **canvas concept nodes**.

### 7. Formula Toolkit (`Σ` / `Ctrl/Cmd+/`)
- Quick picker for math/science equations, constants, templates, and symbols.
- Filter tabs: **`All`**, **`Formulas`**, **`Templates`**, **`Symbols`**.

### 8. Template Gallery
- Searchable library of starter layouts (e.g., Cornell Notes, Lesson Plan, SOAP medical note, Lab Report, RFC, Grant proposal, etc.).
- **Preview button** (eye icon) to inspect a template before using it.

### 9. Faculty Whiteboard (Teach Mode)
- Classroom presentation & live drawing board for teachers and tutors.
- **Tools:** `Select`, `Pen`, `Highlight`, `Eraser`, `Text`, plus shapes (`Circle`, `Triangle`, `Line`, `Arrow`).
- **Stroke Sizes:** `Fine` (2), `Med` (4), `Bold` (7), `Heavy` (11).

### 10. Presentation Mode
- Fullscreen clean slide/page teaching view.
- **Built-in Presenter Timer** with **Pause/Resume** and **Reset**.
- **Spotlight Cursor Toggle** to highlight where you are pointing on screen.
- **Exit Teaching Mode** button.

### 11. Web & YouTube Browser
- Embedded reference lookup without leaving ZiinK Studio.
- **2 Tabs:** **`Web`** (search + article reader preview) and **`YouTube`** (search + embedded video player).
- Safe server proxy route (`/api/media/web-search` and `/api/media/youtube-search`).

### 12. Share & Classroom LMS
- Generate shareable classroom packages and formatted note exports.

---

## Frame 13 — Live Study Groups / Collaborative Rooms

Real-time study rooms backed by Firebase Firestore — separate from your private Personal Vault so group edits **never overwrite your personal notes**.

### Before Entering a Room:
- **Offline Notice Banner:** If your internet drops, clearly tells you Live Rooms are paused while your local Personal Vault stays 100% editable.
- **Sign-In Screen** (if not signed in):
  - **`Sign in with Google`** button.
  - **`or continue with email`** divider.
  - **Email & Password Form** with 3 tabs: **`Sign in`**, **`Create account`**, **`Reset`** (password show/hide eye icon, optional full name on signup, sends verification email automatically, friendly error messages).
- **Email Verification Notice Banner** (if signed in with an unverified email):
  - Explains that email verification is required before creating, joining, or posting in Live Study Groups.
  - **`Resend email`** button + **`Refresh`** button (reloads your status and refreshes your auth token immediately!).

### Lobby (After Sign-In, Before Joining a Room):
- **Create a Study Group Room:** Type a title (up to 120 characters) → click **`Create Live Room`**. Generates a unique room code like **`ROOM-AB12CD`** and adds you as the **Owner** inside the room's member gate atomically.
- **Join by Room Code:** Paste a classmate's code (or open a **`/?room=ROOM-AB12CD`** invite link!) → click **`Join Study Group`**. Blocked if the owner locked the room.

### Inside a Live Study Room:
- **Top Bar:** Room Title, Copyable **Room Code** button, **`Invite Link`** copy button, **Member count badge** (hover to see everyone's names), **Locked** badge (when locked), **Owner `Lock` / `Reopen` button**, **`Leave`** button, **`X`** close button.
- **Synced Group Pomodoro Timer** (zero Firestore write spam — stores one end timestamp, ticks locally!):
  - Quick start buttons: **`25m`**, **`50m`**, **`5m`**, plus **`Stop`**.
- **4 Room Tabs:**
  1. **`Notes & Chat`:**
     - Left side: **Shared Scratchpad** (co-write outlines/formulas up to 16,000 chars), shows `Synced` vs `Unsaved`, **`Sync`** button, **`Save to Notes`** button (copies into your private vault!).
     - Right side: **Member chips** (owner gets an **`×`** button to remove a member), **Live Chat** (delete your own message, or owner can delete any message), message input + Send button.
  2. **`Goals`:**
     - Shared group checklist (up to 200 chars each).
     - Live **Group Goal Progress bar** (`X/Y goals completed · %`) + per-member standings.
     - **`Post Check-In`** button posts your group's progress into chat!
  3. **`Links & YT`:**
     - Share safe `http://` or `https://` study links or YouTube videos. Auto-detects YouTube links to play right inside the room!
  4. **`Polls`:**
     - Create a live vote with 1 question and 2–6 options (one per line).
     - Vote live and see updated counts; owner or creator can delete a poll.

---

## Frame 14 — PDF & Image Studio (Full Editor!)

Open any PDF or image to enter the full editing studio.

### Safety & Host Controls:
- **PDF / Image mode switcher** + editable document title.
- **Read-Only Original vs. Editable Copy protection** with a **SHA source fingerprint** so you never wreck your untouched original file!
- **Role permission gating:** Respects `view`, `comment`, `edit`, `sign`, `redact` permissions.
- **Inline Unsaved-Changes Guard:** Asks cleanly right inside the page (never ugly browser `alert()`/`confirm()` popups).
- **Zoom In / Out**, **Undo / Redo** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, `Ctrl/Cmd+Shift+Z`), **Delete/Backspace**, **Duplicate (`Ctrl/Cmd+D`)**, **`Esc`**.
- **Live Drag/Nudge HUD:** Shows exact coordinates, angle, and size while moving/resizing.
- **Optional 18pt Alignment Grid & Smart Margin/Edge Snap Guides.**
- **Unit Display Switcher:** `pt`, `in`, `mm`, `cm`, `px`.
- **Numeric `X / Y / W / H` Inspector**, **Align** (`left / centerX / right / top / centerY / bottom`), **Distribute** (`x / y`), and **Z-order** (front/back).
- **Overlapping Object Hit Cycling** & **Marquee Drag Selection** (drag a box to select multiple items).
- **`⋯ More` Popover:** Lock Original, Extract Page N, Pin Page to Canvas, Quick Controls Drawer, Capabilities Matrix, SHA Fingerprint.

### All 19 Direct PDF Tools:
1. **`Select`** — Click, drag, resize, rotate, or double-click any placed text/sticky to re-edit.
2. **`Pen`** — Smooth freehand ink with opacity slider, **`Round` / `Chisel`** tip, and live scaled brush ring cursor.
3. **`Erase`** — Live brush ring cursor with 2 modes: **`Precision`** (slices right through part of a stroke) or **`Stroke`** (deletes the whole stroke).
4. **`Highlight`** — Wide see-through square-cap highlighter.
5. **`Strike`** — Horizontal strikethrough line.
6. **`Text`** — Click empty space to type a new transparent text box right on the page (or click an existing PDF text line!).
7. **`Inline Text Edit` (Native Zero-Dialog Text Editor — Brand-Free!):**
   - Click directly on any existing line of text inside a PDF page — an input box opens **right on top of that exact text**!
   - **Auto-focuses** immediately so you can just start typing.
   - Reads the original text's **exact position/baseline**, **PDF point size** (properly scaled across zoom & y-axis orientation), **exact original color** (Gray / RGB / CMYK → hex), **font weight/style** (bold/italic), and **font family** (strips subset prefixes like `ABCDEF+` and maps cleanly to the closest available font, plus a fallback font picker if glyphs are missing!).
   - Picks a **high-contrast editor box background** so your typing is always easy to read even on white or dark text!
   - Floating mini-bar: **Font picker**, **Size `− / +`**, **`B`** (bold), **`I`** (italic), **`BG`** (whiteout toggle), **Color dots**, **Done / Cancel**.
   - **Keyboard:** `Enter` commits, `Shift+Enter` adds a new line, `Escape` cancels, clicking away commits cleanly (with a `260ms` blur safety guard).
   - **Clean removal:** Patches the actual PDF page content stream to **remove the old text cleanly** (never just slapping a cheap white box over it!) and writes the new text at the exact extracted coordinates, font size, style, and color.
   - **Diagnostic Logging:** Prints extracted span properties (`raw font`, `normalized font`, `font size`, `color`, `bounding box vs PDF points`) when submitting so math is verifiable.
8. **`Comment`** — Drops a movable amber sticky note (double-click to edit).
9. **`Box`** — Rectangle with border + optional fill color.
10. **`Circle`** — Ellipse/circle with border + optional fill color.
11. **`Line`** — Straight line with start/end drag handles (`Shift` snaps to 15° angles!).
12. **`Arrow`** — Aspect-true undistorted arrow with shaft pullback, custom color, filled triangle arrowhead in exported PDF, and draggable start/end handles (`Shift` snaps 15°!).
13. **`Whiteout`** — Solid white cover box.
14. **`Link`** — Clickable hyperlink box. **Security shield:** blocks `javascript:`, `data:`, `vbscript:` links! Exports external URLs as real PDF `/Link` annotations; `#page:N` jumps to another page.
15. **`Image`** — Insert a PNG, JPEG, or WebP picture onto the PDF; move and resize it.
16. **`Check`** — One-click crisp green checkmark (`✓`).
17. **`Redact`** — **REAL permanent redaction!** When exported, burns the black box onto a **2× flat raster image** of that page with safety padding so the hidden text **literally ceases to exist** in the exported PDF (never a removable fake black rectangle!).
18. **`Stamp`** — Ready-made stamps: `APPROVED`, `REVIEWED`, `CONFIDENTIAL`, `URGENT`, `DRAFT`, `EXCELLENT`.
19. **`Sign`** — 3-tab Signature popup: **`Draw`** (finger/mouse/stylus), **`Type`** (cursive style from your name), **`Upload / Camera`** (front camera support `capture="user"`).

### Floating Contextual Bar (Appears when an item is selected):
- **`Edit`**, **Color swatches**, **`Duplicate (Ctrl+D)`**, **`Bring Forward`**, **`Send Backward`**, **`Delete`**.

### Left Page Thumbnail Rail:
- Reorder pages by dragging/moving.
- Rotate page **`±90°`**.
- Duplicate page.
- Insert a blank ruled page right after the current page.
- Delete page.
- Extract single page as PNG or PDF.

### Quick Controls Drawer (`PdfToolsDrawer` — 5 Tabs):
1. **`Edit`** — Find & Replace text across the PDF, Batch-Remove annotations (`highlights`, `strikes`, `markups`, `all`), Auto-rename file from Page 1 text.
2. **`Forms`** — Create AcroForm fields, auto-detect fields, set Tab Order (`original`, `rows`, `columns`, `custom`).
3. **`Pages`** — Margins, Crop, Headers, Footers, Watermarks, Page Numbers, Bates numbers.
4. **`Convert`** — File attachments bundler (`outDoc.attach()`), Connected Task **"Chain Next"** button to send output right into another tool.
5. **`Dev API`** — Secret-safe HTML-to-PDF developer spec / CLI snippet builder (never leaks raw passwords in URLs or JSON!).

### Image Studio Mode (When Editing a Photo/Image):
- Live sliders for **Brightness**, **Contrast**, **Saturation**.
- 1-click filters: **`Document Grayscale`**, **`Warm Archival Sepia`**, **`Invert Colors`**.
- **Rotate**, **Flip Horizontal / Vertical**.
- **Aspect Crop Presets:** `16:9`, `4:3`, `1:1`, `3:4`.
- **Download PNG** or **Send back to Canvas**.

### AI Deep Document Reader (Right Side Panel inside PDF/Image Studio):
- **6 One-Click Tools:** `Full OCR`, `Extract Tables`, `Read Formulas`, `Explain Diagram`, `Summarize Page`, `Quiz Q&A`.
- Plus a chat box: `"Ask anything about this page…"`.

---

## Frame 15 — ZiinK PDF Suite (40 Tools Across 6 Tabs)

> **Honest Score:** **37 tools run 100% locally in your browser**. **3 tools** are honestly labeled **"External Worker Required"** because browser JavaScript libraries (`pdf-lib` 1.17.1) cannot genuinely do them without lying or faking it!

1. **`Organize` (9 tools):**
   - Page organizer, Merge PDFs/images, Reverse page order, N-Up (`2 / 4 / 6 / 9 / 16` pages per sheet, blank-page safe), Split by page count → `.zip`, Split by page ranges → `.zip`, Resize/standardize (`A3 / A4 / A5 / Letter / Legal`), Saddle-stitch Booklet imposition, Extract embedded images.
2. **`Edit` (5 tools):**
   - Native inline text editing, Visual signatures, Stamps/watermarks/headers/footers/page numbers, Crop margins, Image/logo watermark across every page with custom opacity slider.
3. **`Convert` (8 tools):**
   - Images → PDF, Text/Markdown/HTML → PDF, `.docx` → PDF (`mammoth`), PDF → editable `.docx` (`docx`), PDF → PNG/JPG, PDF → `.txt`, PDF → `.csv` table, Stream compression. *(Standalone multi-language OCR honestly flagged as external-worker-required.)*
4. **`Security` (8 tools):**
   - Permanent 2× raster Redact, Sanitize PDF (strips hidden metadata, `/JS`, `/JavaScript`, `/OpenAction`, `/AA`, `/Names/EmbeddedFiles`), Flatten AcroForms, Fill AcroForms, Unlock read-only AcroForm fields, Edit/strip metadata. *(True AES-256 Encrypt & Password Decrypt honestly flagged as external-worker-required.)*
5. **`Inspector` (5 tools):**
   - PDF Info & Diagnostics JSON export, Bookmarks & outline draft list, **Multi-Tool Pipeline** (chain `reverse`, `bates`, `sanitize`, `flatten`, `compress` with saved presets like **`Clean & Share`**, **`Legal Bates Pack`**, **`Reverse & Optimize`**), Visual/Text Compare of 2 PDFs, Batch Process multiple PDFs → `.zip`.
6. **`Extras` (5 tools):**
   - Remove blank pages (pixel luminance scan), **Bates Numbering** (legal/archive stamping with prefix/suffix/start/padding/corner), Overlay/Underlay a 2nd PDF with opacity slider, Grayscale export, Deskew angle adjustment.

*(The PDF Capabilities Matrix also flags PDF/A, PDF/X, PDF/UA compliance certification and cryptographic PKI/CA HSM signing as external-worker-required, and pixel-exact LibreOffice conversion / Ghostscript deep binary repair honestly.)*

---

## Frame 16 — Word (`.docx`) Editor

Built-in document viewer/editor with **3 protective view tabs**:
1. **`Editable Copy`** — Make changes safely on your working copy.
2. **`Original (Read-Only)`** — Locked untouched reference copy so you never lose the original text.
3. **`Side-by-Side Diff`** — Shows the Original and your Editable Copy next to each other so you spot every single change!

---

## Frame 17 — Account, Profiles & Login (Local + Google + Email/Password)

Click your **Avatar Circle** in the top-right corner to open **Account & Profiles**.

### Local Workspace Profiles (100% Offline, No Password Needed):
- Shows your active profile card (colored avatar circle with initials, name, email or `Guest session · local device storage`).
- **Display name box:** Type to change your name and initials live.
- **Switch workspace profile list:** Every local profile keeps its own private Books, Notes, Sources, and Handwriting Profile separately on this device!
- **`New profile` button:** Create a new local profile with Full Name, optional Email, and **6 Avatar Colors**.
- **`Guest` button:** Switches back to Guest mode.

### Cloud Account & Sync Card (Optional, Free Firebase Spark Tier):
- **If NOT signed in:**
  - **`Sign in with Google`** button (one-click popup).
  - **`Email & Password`** button → expands the full Email Auth form with 3 tabs:
    - **`Sign in`** — Enter email + password (with show/hide eye icon).
    - **`Create account`** — Optional full name + email + password (min 6 chars). Creates your account and automatically sends a **verification link** to your email inbox!
    - **`Reset`** — Sends a password reset email link (check inbox & spam folder).
- **If signed in with an UNVERIFIED email:**
  - Shows a clear amber warning box: verify your email to unlock **Cloud Sync** and **Live Study Rooms**.
  - **`Resend email`** button sends a fresh link.
  - **`Refresh status`** button checks your email status, refreshes your ID token immediately, and unlocks Cloud Sync right away once verified!
- **If signed in & verified:**
  - Shows who you are signed in as.
  - **`Sync Summary`** button backs up a summary of your books, pages, and sources to Firestore.
  - **`Sign out`** button disconnects cleanly.

> **Admin note for Email/Password:** In your Firebase Console project, go to **Authentication → Sign-in method → Email/Password → Enable → Save** so email sign-up and sign-in work live.

---

## Frame 18 — Customization, Handwriting Profile, History, Backup & Help

### 1. Customization & Theme Modal
- **3 One-Click Quick Presets:**
  - **`Deep Focus`** — Archival beige, calm spacing, zero distractions.
  - **`Late Night`** — Soft dark ink surface easy on eyes after sunset.
  - **`Scholar Desk`** — Warm parchment paper with burgundy ink.
- **4 Theme Modes:** `Light`, `Dark`, `System`, `High Contrast`.
- **6 Accent Colors:** `Ink Teal`, `Burgundy`, `Forest Sage`, `Cobalt`, `Warm Ochre`, `Charcoal`.
- **5 Paper Surface Presets:** `Archival Beige`, `Ivory Cream`, `Warm Parchment`, `Crisp Paper`, `Soft Sage`.
- **Pinnable Top-Bar Toolbar Actions:** Pick which of the 8 quick tools appear in your header.
- **7 Handy Switches (Toggles):**
  - Inline Autocomplete suggestions (with `;email`, `;hi`, math & units).
  - Offline Spell Check inside block paragraphs.
  - Reduced Motion (calms animations).
  - Shortcut Hints (subtle `Tab` / `/` tips).
  - Empty-view 3-tile Quick-Launch Strip (`Blank Note`, `Import PDF/DOCX`, `Scratchpad`).
  - Strict Sources-Only Grounding.
  - **Air-Gapped / Client-Only Local Mode** (blocks ALL outbound cloud AI calls & external embeds!).
- **Default AI Mode Picker:** `Sovereign (Local)`, `Auto-Hybrid`, `v1.1 Turbo`, `Deep Audit`.
- **True Focus / Zen Mode:** Hides all bars, tabs, and badges; optional narrow reading width and ink opacity slider.

### 2. Handwriting Profile Modal
- Pick your default personal handwriting font from **6 styles:**
  `Kalam`, `Caveat`, `Architects`, `Patrick Hand`, `Indie Flower`, `Shadows Into Light`.
- Calibrate your stroke/ink feel so your handwritten canvas notes match your style.

### 3. Version History Modal
- Keeps in-session timestamped snapshots of your work.
- Filter tabs: **`All`**, **`Page`**, **`Note`**, **`Saved`** (checkpoints).
- Inspect tabs: **`Snapshot Diff`**, **`Notes Text`**, **`Canvas Preview`**.
- One-click **Restore** to roll back to an earlier snapshot.

### 4. Offline Backup & Setup Modal
- Export your entire workspace as a **JSON backup** or **Markdown pack with YAML frontmatter**.
- Import a backup file to restore or move your workspace between devices.

### 5. Command Palette (`Ctrl/Cmd+K`)
- Fast keyboard launcher — type what you want, hit **`ArrowUp` / `ArrowDown`**, press **`Enter`** to jump there, **`Esc`** to close.

### 6. Help & Shortcuts Modal (`?`)
- **6 Tabs:** `Quickstart`, `AI Modes`, `Shortcuts`, `Ink & PDF Matrix`, `Free & Power`, `Error Codes`.

---

## Frame 19 — Free Core & Power User Add-Ons (Locked — Coming Soon)

ZiinK Studio has **no Organization option, no Premium tier, and no billing or checkout system.**

- **Everything Regular is 100% Free Forever:** Your Personal Vault (IndexedDB v2), Block/Flow/Word/PDF editors, Infinite Canvas & Smart Ink, local AI (`Local` / `Std`), all 37 local PDF tools, Study Hub (floating Pomodoro, ambient mixer, YouTube mini-player), Exam Simulator, Voice Lecture, Faculty Whiteboard, Knowledge Graph, Cross-Book Synthesis, Live Study Rooms, Classroom sharing, and full JSON backups are **100% free, offline-first, unmetered, and unlocked without login or payment.**
- **Power User Add-Ons — Locked (`Coming Soon` · `ZK-PRO-LOCK-23`):** Only optional heavy-compute Power User add-ons (`Hybrid`, `Turbo`, `Core` cloud AI escalation, multi-doc RAG synthesis, contradiction pinboards, OCR/ink-to-structured-notes, voice pipelines, async training imports, external PDF workers for standalone multi-language OCR / AES-256 Encrypt-Unlock / PKI signing-repair-PDF/A, and Cloud Vault encrypted backups) are planned as future paid add-ons. They remain visible as **Locked — Coming Soon** cards with tooltips, disabled execution, and a local-only **Notify me** toggle (`zink_coming_soon_interest_v1`). Zero checkout, zero fake execution, zero browser popups. Only the hardened `/dev` admin console can override Power User locks for authorized testing with an audit log.

---

## Frame 20 — Developer Portal (`/dev`), ZiinK Core Lab & Admin Panel

Protected behind server-side auth, step-up checks, CSRF verification, and Firestore admin rules.

### Dev Portal (7 Tabs):
1. **`Backend & AI Lab`** — Server status, cache clearing, AI retrain/reset/threshold controls, and **Power User Add-Ons `/dev` Override (`ZK-PRO-LOCK-23`)**.
2. **`AI Tuning Lab`** — Adjust model policies, thresholds, and replay diffs against frozen test fixtures.
3. **`Employee Ops`** — Internal operational tools & redacted logs.
4. **`QA & Evals`** — Run quality checks and failure-first evaluation suites.
5. **`API Token Vault`** — Manage scoped tokens (requires signed-in admin).
6. **`Production Database`** — Live Firestore schema & health check (`Initialize User Root`).
7. **`Dev Setup & API Docs`** — Integration instructions, endpoints, and deployment specs.

### ZiinK Core Lab (4 Tabs + 4 Live Metric Cards):
- Live Metric Cards: `Intent Accuracy` (Macro-F1), `Domain Accuracy`, `Difficulty Accuracy` (3 tiers), `Avg Local Latency` (ms + local vs cache hits).
- **4 Tabs:**
  1. **`API Playground`** — Test local/server AI endpoints live.
  2. **`Self-Training Studio`** — Live sliders for `Perceptron Epochs` (3–30), `Learning Rate`, `MNB Laplace Smoothing`, `Ensemble Blend`, `BM25 vs 192-d Vector Blend`, and `Escalation Confidence Threshold`.
  3. **`Ontology & Memory`** — Inspect/edit academic concepts and memory terms.
  4. **`Export & QLoRA Guide`** — Export dataset manifests (`50k / 100k / 500k / 1M` scale with `groupLeakageCount = 0` and honest `fullFitExecuted: false` flags so it never fakes GPU training runs!).

---

## Frame 21 — Complete Keyboard Shortcut Cheat Sheet

| Keys | What It Does | Where It Works |
| :--- | :--- | :--- |
| **`Ctrl/Cmd + K`** | Open Command Palette / Global Search | Everywhere |
| **`Ctrl/Cmd + J`** | Toggle ZiinK AI Chat window | Everywhere |
| **`Ctrl/Cmd + \`** | Open / hide Left Library Sidebar | Everywhere |
| **`Ctrl/Cmd + Shift + \`** | Open / hide Right Research Studio | Everywhere |
| **`Ctrl/Cmd + /`** | Toggle Formula Toolkit (`Σ`) | Everywhere |
| **`Alt + T`** | Open / restore Study Hub (Timer & Music) | Everywhere |
| **`Alt + S`** | Toggle Quick Scratchpad (works in Focus Mode!) | Everywhere |
| **`Ctrl/Cmd + .`** or **`Shift + F`** | Toggle True Focus / Zen Mode | Everywhere |
| **`?`** | Open Help & Shortcuts Guide | Outside text boxes |
| **`Ctrl/Cmd + Shift + T`** | Reopen the last closed tab | Tabs |
| **`F2`** | Rename the active tab inline | Tabs |
| **`Ctrl/Cmd + Enter`** or **`Ctrl/Cmd + Space`** | Instant AI Continue (or Send in AI Chat) | Block / Flow / Chat |
| **`Tab`** | Accept inline ghost-text autocomplete | Block / Flow |
| **`/`** | Open Slash Block Menu | Block Notes |
| **`= expr`** | Calculate math / unit conversion locally | Block / Flow |
| **`/ask`** or **`??`** | Ask a grounded question from sources | Notes / Chat |
| **`-> ai`** or **`::`** | Rewrite or tighten active sentence | Notes |
| **`V / H / P / M / E`** | Select / Pan / Pen / Highlighter / Eraser | Canvas |
| **`R / O / A / T / S`** | Rectangle / Ellipse / Arrow / Text / Sticky | Canvas |
| **`G`** | Toggle snap-to-grid overlay | Canvas |
| **`Space + Drag`** | Temporary pan around canvas | Canvas |
| **`Ctrl/Cmd + Scroll`** | Smooth zoom in/out | Canvas |
| **`Ctrl/Cmd + Z`** / **`Shift + Z`** | Undo / Redo (including Keep Raw Ink!) | Everywhere |
| **`Ctrl/Cmd + D`** | Duplicate selected PDF item | PDF Studio |
| **`Shift + Drag`** (line/arrow) | Snap angle to clean 15° steps | PDF Studio |
| **`Enter`** / **`Shift+Enter`** / **`Esc`** | Commit / newline / cancel Inline Text Edit | PDF Studio |
| **`Esc`** | Close popup, dismiss menu, minimize active Study Hub, or exit Zen Mode | Global |
| **`/?safe=1`** | **Safe Recovery URL:** Resets stuck layout panels without deleting a single note! | Browser URL bar |

---

## Frame 22 — How the AI Brain Actually Works (Plain Caveman Version!)

ZiinK uses **ZiinK Core v2** (with engine **`@zink/core-ai`**). It is **NOT** magic — here are the exact 5 simple steps it follows:

1. **Stay Local First:** By default, everything runs right inside your browser in plain TypeScript. Zero internet needed. Zero API keys needed. Zero cost.
2. **Sort Your Request Before Answering:**
   - Looks like math or units (`500 ml to l`, `sqrt(9)`)? → Sends to an **exact calculator** (never guesses math! And blocks fake matches like `"what is 5-HT?"` or `"2024-2025"`).
   - Looks like a question (`?`, `what is`, `define`, `how does`, `why`)? → Blocks continuation mode and routes straight to **`/ask` Q&A** (`ZK-AI-QUESTION-ROUTE`) so it answers you instead of echoing your own note!
   - Looks like code, checklist, SQL, or essay? → Picks the matching continuation style.
3. **Anti-Echo & Anti-Repeat Filter:**
   - Strips `# headings`, `/ask`, `??`, and `[1]` citation numbers from its prediction pool so it doesn't repeat your title back to you.
   - Blocks repeating the same 3-word or 4-word phrase or repeating the word right before the cursor.
   - Scores words from your own workspace + n-gram backoff (`4 → 3 → 2`) + gentle repetition penalty.
4. **Hard Anti-Hallucination Gates (Before Showing You Any Answer):**
   - **Content-Hashed Cache:** Remembers answers based on the *actual text* inside a source (not just filename), so editing a file immediately clears stale cache.
   - **Strict Sources Only:** When turned on, ignores your scratch notes completely.
   - **Citation Registry Gate:** Throws away any citation `[n]` that doesn't match a real chunk ID and version (`ZK-AI-CITATION-INVALID`).
   - **Empty/Heading-Only Gate:** Refuses to make stuff up when a note has no real facts (`ZK-AI-ABSTAIN-NON-SUBSTANTIVE` / `ZK-AI-ABSTAIN-NO-EVIDENCE`).
   - **Entailment Check:** Any sentence not proven by your sources loses its fake `[n]` tag and gets stamped **`[Unverified — not entailed by sources]`**.
5. **Resilience Shield (When Using Optional Server Cloud):**
   - Never leaks API keys to the browser — all cloud calls go through `/api/*` server proxies.
   - Has strict timeouts, retry backoff with jitter, and a **3-state circuit breaker** (if the cloud fails, flips cleanly back to the local offline brain!).
   - Redacts user IDs to short 8-char hashes in traces.

---

## Frame 23 — Complete Security, Privacy & `ZK-*` Error Code Decoder

### Security Shields Always On:
- **Document Security (`docSecurity.ts`):** Blocks zip-slip (`../`) archive attacks, blocks macro/executable files (`.docm`, `.pptm`, `vbaProject.bin`), blocks unsafe XML `DOCTYPE`/`ENTITY` (XXE) attacks, and fingerprints files with SHA hashes.
- **Server Auth Hardening (`server/adminAuth.ts`):** Timing-safe password checks, rate-limit lockouts, IP/CIDR allowlists, `Strict` cookies, CSRF double-submit protection, MFA hook, redacted logs.
- **Outbound / SSRF Guard (`server/outboundGuard.ts`):** Blocks fetching private/loopback/cloud-metadata/IPv6/hex IP addresses, blocks redirect tricks into private networks, caps streamed bytes, and fences untrusted text against prompt injection.
- **Firestore Rules:** Default-deny lock with `8` `allow write: if false` rules guarding privileged collections, `email_verified == true` gate for cloud writes, and atomic `/collabRooms/{roomId}/members/{memberUid}` Master Gate.
- **No Fake Browser Popups:** Zero `window.alert`, `window.confirm`, or `window.prompt` — every warning stays neatly inside the app.

### Plain-English `ZK-*` Error Code Decoder:
| Code | What Happened | What To Do Next |
| :--- | :--- | :--- |
| **`ZK-SEC-MACRO-01`** | Blocked macro-enabled file (`.docm`, `.pptm`, `vbaProject.bin`) for safety. | Save a clean macro-free `.docx`/`.pptx` copy and import that. |
| **`ZK-SEC-XML-02`** | Blocked unsafe XML `DOCTYPE` / `ENTITY` (XXE) declaration. | Re-export as standard `.docx`, `.pdf`, or `.md`. |
| **`ZK-SEC-ZIP-03`** | Blocked unsafe `../` path inside uploaded archive (zip-slip). | Re-save from a trusted editor and upload again. |
| **`ZK-STG-QUOTA-04`** | Browser local storage (IndexedDB) is nearly full. | Export a JSON backup and delete unused giant PDFs/media. |
| **`ZK-NET-LOCAL-05` / `SYNC-05`** | Offline, Air-Gapped mode, or cloud unreachable. | Keep writing locally! Everything in Personal Vault still works. |
| **`ZK-AUTH-PERM-06`** | Session expired, missing CSRF, or no admin permission. | Refresh `/dev` and sign in again. |
| **`ZK-AI-GEN-10`** | General AI step interrupted. | Retry once or switch to Local mode. |
| **`ZK-IMP-FMT-11`** | Could not read imported file format. | Check if file is corrupted or encrypted. |
| **`ZK-EXP-OUT-12`** | Could not finish export. | Retry export with fewer pages or check storage. |
| **`ZK-SYN-OPS-13`** | Cloud sync step failed. | Verify email + check internet connection. |
| **`ZK-STG-IO-14`** | Browser storage read/write error. | Retry or visit `/?safe=1`. |
| **`ZK-PDF-EDT-15`** | PDF edit error. | Check if PDF is encrypted or corrupted. |
| **`ZK-DOC-EDT-16`** | Word (`.docx`) edit error. | Check file format and retry. |
| **`ZK-AUTH-GEN-17`** | Login/auth issue. | Check email/password or resend verification email. |
| **`ZK-NET-GEN-18`** | Network issue. | Check connection and retry. |
| **`ZK-PRO-LOCK-23`** | Optional Power User add-on is locked (Coming Soon). | Use all free regular features offline, or click **Notify me** to save local interest. |
| **`ZK-APP-GEN-99`** | Unexpected hiccup. | Retry once or open **`/?safe=1`** to reset layout panels safely. |

---

## Frame 24 — Behind-the-Scenes Server Endpoints (Plain Summary)

| Group | Routes | What They Do |
| :--- | :--- | :--- |
| **Health & Safe Fetch** | `GET /api/health`, `POST /api/sources/fetch-url` | App heartbeat check + SSRF-guarded URL fetcher. |
| **Media Search** | `GET /api/media/youtube-search`, `GET /api/media/web-search` | Powers live YouTube & Web search inside Study Hub and Browser. |
| **Optional AI Proxy** | `/api/ai/chat`, `canvas-assist`, `handwriting-ocr`, `block-action`, `generate`, `flashcards`, `quiz`, `grade-answer`, `mindmap`, `audio-overview`, `transcribe`, `read-document`, `autocomplete` | Optional server-side AI routes (never expose keys to browser). |
| **ZiinK Core v2 API** | `/api/zink-core/*` (`info`, `ask`, `search`, `summarize`, `classify`, `contradictions`, `flashcards`, `quiz`, `mindmap`, `math`, `autocomplete`, `lecture-structure`, `evaluate`, `ontology`, `weights/checksum`, plus admin-locked `train`, `weights`, `dataset/export`) | Local/server hybrid study AI engine + evaluation + lab endpoints. |
| **Admin Portal** | `/api/admin/auth/*`, `overview`, `entitlements/individual-pro`, `logs`, `security-events`, `cache/clear`, `ai/retrain`, `ai/reset`, `ai/threshold` | Protected step-up admin panel controls & Power User lock override. |

---

## Final Honest Truth Box

| Category | What Is In Here |
| :--- | :--- |
| **Works 100% Offline, Free Forever, No Login** | Personal Vault (IndexedDB), Block & Flow editors, Infinite Canvas + Smart Ink, Study Hub Timer + Web Audio Ambient Synth + Local Logs, Floating Calculator, Scratchpad, Quick Inbox, Offline Flashcards/Quizzes/Mind Maps, Read-Aloud, **37 of 40 PDF Suite tools**, Native Inline Text Edit, 2× Raster Redaction, Image Studio, Local ZiinK Core v2 AI, Version History, JSON/Markdown Backups, PWA app install. |
| **Needs Internet + Account (Optional & Free)** | Google Sign-In, Email/Password Sign-In (requires enabling in Firebase Console + email verification), Cloud Summary Sync, Live Study Groups / Collab Rooms, Share & Classroom LMS links, Live YouTube / Web search. |
| **Locked — Coming Soon (Power User Add-Ons Only)** | Heavy cloud AI escalation (`Hybrid`/`Turbo`/`Core`, multi-doc RAG synthesis, contradiction pinboards, OCR/ink-to-structured-notes, voice pipelines, async training imports), standalone multi-language scanned OCR, True AES-256 PDF Encryption / Password Unlock, Formal PDF/A / PDF/X / PDF/UA compliance validation (`veraPDF`), Cryptographic PKI/CA HSM digital signing, Deep binary PDF repair (`Ghostscript`/`qpdf`), and Cloud Vault encrypted backups. |
