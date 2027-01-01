<p align="center">
  <img src="./public/pwa-192x192.png" alt="ZiinK Studio icon" width="96" height="96" />
</p>

# ZiinK Studio

> **Try it out live:** [https://ziink-studio.onrender.com](https://ziink-studio.onrender.com)
>
> There are **so many bugs** right now—and I am genuinely happy to entertain all of them. Hit something broken, weird, or half-baked? [Report it here](https://github.com/ks08coder/ZiinK-Studio/issues).

Workspace and note-taking web app built with Node/Express, React, and TypeScript, featuring Block Notes, Flow Markdown, Smart Ink, document editing, and role-based access controls.

> **Starter notebooks:** The app comes preloaded with **two starter notebooks** (**Quick Go-Through — ZiinK Studio** and **ZiinK Studio Documentation**) with the sidebar collapsed by default. Feel free to delete the quick go-through book and proceed with your own personal books.

## Reach Me

- **Bugs & feedback:** [GitHub Issues](https://github.com/ks08coder/ZiinK-Studio/issues) (steps to reproduce, screenshots, or console logs are gold)
- **Code:** [github.com/ks08coder/ZiinK-Studio](https://github.com/ks08coder/ZiinK-Studio)

**Created by Kshitiz Sinha**

ZiinK Studio is an offline-first, canvas-first AI research and study workspace built to replace juggling five separate apps for notes, infinite whiteboards, PDFs, flashcards, timers, and research synthesis.

Every core feature is **free forever** and works locally in your browser (IndexedDB Personal Vault) with **no login required**. Optional heavy cloud compute features (multi-doc cloud synthesis, dedicated PDF workers, and encrypted automated cloud backups) are intentionally kept as **Locked — Coming Soon** Power User Add-Ons.

<!-- Add hero screenshot/GIF here: ![ZiinK Studio Preview](./assets/preview.png) -->

---

## Aim & Salient Motivations

Most productivity tools lock basic features behind subscriptions, break when the internet drops, or force your brain to switch between a PDF reader, a whiteboard, a note editor, a flashcard deck, a Word editor, and a Pomodoro timer.

**ZiinK Studio was built around four principles:**
1. **Offline-first ownership** — Your notes, canvases, and files save straight to your browser's IndexedDB Personal Vault first. Heavy media is stored separately so saves stay fast and your notes are never auto-deleted or held hostage behind a paywall.
2. **One calm, unified desk** — Hierarchy (`Book → Notebook → Note → Page`), Block Notes, Flow Markdown, Word (`.docx`) editing, PDF Studio, Smart Ink Canvas, Study Hub, Calendar, Analytics, Exam Simulator, Voice Lecture Notes, and Faculty Whiteboard all live inside one workspace.
3. **Zero mandatory API cost** — Works completely without paid API keys via two local engines: the instant **ZiinK Core v2** local RAG engine (BM25 + vector search, stemming, filler filtering, math/unit solver, quizzes, flashcards, gap checks, and clean prose audio scripts) and an optional **free in-browser WebGPU LLM (`WebLLM`)** powered by `@mlc-ai/web-llm` (Llama 3.2 1B/3B & Qwen 2.5 1.5B, downloaded once to the browser and cached locally). Optional cloud AI escalation via Gemini happens **strictly on the server** if you choose to supply `GEMINI_API_KEY`.
4. **Open to ideas & builders** — ZiinK Studio is designed to keep evolving with real feedback from students, teachers, engineers, researchers, and writers.

---

## Target Audience

- **Students** managing lectures, PDFs, spaced-repetition flashcards, quizzes, exams, and focus sessions in one place.
- **Faculty & Educators** teaching with the full-screen Faculty Whiteboard, smart ink, polls, board calculator, and Classroom LMS sharing.
- **Researchers & Writers** connecting ideas across books with Knowledge Graphs, Backlinks, Contradiction Audits, Cross-Book Synthesis, and clean exports (`.docx`, `.md`, `.html`, `.rtf`, PDF).
- **Engineers & Developers** writing technical specs in Flow Markdown, evaluating formulas and unit conversions, and experimenting with the standalone `/api/v1/zink-core/*` REST API.
- **Self-hosters & Privacy-First Users** who want a workspace that runs locally with zero forced cloud storage.

---

## Key Features

### Free Core (100% Unlocked, Offline-First)
- **Personal Vault (IndexedDB v2)** — Hierarchical `Book → Notebook → Note → Page` storage with separate media store and quota-safe saving.
- **Editors** — Notion-style Block Notes with per-page **Undo/Redo** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl+Y`) and always-visible formatting toolbar (Bold, Italic, Strikethrough, Code, Highlight, Link, Clear Formatting, Copy Markdown), Flow Markdown (Write / Split / Read + live macros), Word (`.docx`) editor, and Quick-Capture Inbox.
- **Infinite Canvas & Smart Ink** — Freehand drawing, shapes, connectors, handwriting recognition & personal handwriting profile, sticky notes, zoom/pan, and embedded floating calculator.
- **PDF & Image Studio (37 local tools)** — View, annotate, redact, merge, split, compress, rotate, watermark, find/replace, extract pages, convert images ↔ PDF, and fill forms directly in the browser.
- **ZiinK Core v2 Local RAG** — Instant offline Q&A with stemming & filler-word stripping, Canvas + Note + Source context, content-hashed cache invalidation, math & unit solver, flashcards, quizzes, gap/conflict checks, TextRank summaries, and markdown-cleaned audio overview scripts.
- **Free In-Browser WebGPU LLM (`WebLLM`)** — Optional zero-API-key generative AI running directly on your GPU inside the browser (`Llama 3.2 1B Fast`, `Qwen 2.5 1.5B Balanced`, `Llama 3.2 3B Smart`). Lazy-loaded only when clicked, cached locally after first download, and powers both **ZiinK AI Chat** and **natural Alex & Sam Audio Overview scripts / Studio reports**. Browsers without WebGPU fall back cleanly to the Local RAG engine.
- **Crash-Recovery Error Fallback** — App-wide `AppErrorBoundary` prevents blank screens and lets you reload, copy error details, or clear stale cached app assets without touching your IndexedDB notes.
- **Study & Exam Suite** — Study Hub (Pomodoro timer + ambient sound mixer), Study Calendar & Queue, Study Analytics & Drills, Exam Simulator, Voice Lecture Mode, Knowledge Graph, and Cross-Book Synthesis.
- **Collaboration & Sharing** — Optional Firebase-backed Live Study Rooms and Share & Classroom LMS views.
- **Customization & Backups** — Themes, paper tones, reading density, pinned toolbar actions, True Focus Mode, Command Palette (`Cmd/Ctrl + K`), Version History, and full local JSON backups.
- **PWA Ready** — Installable as a desktop/mobile app with offline caching via Service Worker (lazy WebLLM chunk is cached at runtime so first load stays fast).

### Power User Add-Ons (Locked — Coming Soon)
Heavy cloud-compute extras (Auto-Hybrid / Turbo / Deep Audit cloud AI, dedicated PDF workers, and automated encrypted Cloud Vault backups) are clearly marked **Locked — Coming Soon (`ZK-PRO-LOCK-23`)** with a local-only **Notify me** toggle. There is no active billing, checkout, organization tier, or paywall blocking core features.

*(For a frame-by-frame walkthrough of every feature in plain English, see [`features.md`](./features.md).)*

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, `vite-plugin-pwa`, Lucide Icons
- **Local Storage & Document Engines:** `idb` (IndexedDB), `pdf-lib`, `pdfjs-dist`, `docx`, `mammoth`, `jszip`, `pptxgenjs`
- **In-Browser Generative AI (zero API keys):** `@mlc-ai/web-llm` (lazy-loaded WebGPU runtime)
- **Backend Server:** Node.js + Express (`server.ts`, bundled to `server.js` via `esbuild`)
- **Optional Cloud & Auth:** Firebase Auth & Firestore
- **Optional Cloud AI (server-side only):** `@google/genai` (only activated if `GEMINI_API_KEY` is configured on the server)

---

## How to Fork & Run Locally

### 1. Fork & Clone
```bash
git clone https://github.com/<your-username>/<your-repo-name>.git
cd <your-repo-name>
```

### 2. Install Dependencies
```bash
npm install
# or with Bun:
bun install
```

### 3. Configure Environment Variables
Copy the safe blank template to `.env`:
```bash
cp .env.example .env
```
Fill in only the variables you need. `.env` is ignored by git — **never commit it**.

<details>
<summary>View all environment variables</summary>

| Variable | Side | Required? | Purpose |
| --- | --- | --- | --- |
| `PORT` | Server | Optional | HTTP port (defaults to `3000`). |
| `NODE_ENV` | Server | Optional | `development` or `production`. |
| `APP_URL` | Server | Optional | Public URL of your deployment. |
| `DISABLE_HMR` | Server | Optional | Set `true` to disable Vite HMR in proxied previews. |
| `GEMINI_API_KEY` | Server | Optional | Enables optional server-side Gemini escalation. Leave blank for 100% local AI. |
| `ZINK_CORE_API_KEY` | Server | Optional | Protects external calls to `/api/v1/zink-core/*`. |
| `ZINK_ADMIN_TOKEN` | Server | Optional | Timing-safe static token for `/api/admin/*`. |
| `ZINK_ADMIN_EMAIL` | Server | Optional | Verified Google account email allowed into `/api/admin/*` and `/dev` server actions. |
| `ZINK_ADMIN_IP_ALLOWLIST` | Server | Optional | Comma-separated IPs/CIDRs allowed on `/api/admin/*`. |
| `ZINK_ADMIN_REQUIRE_MFA` | Server | Optional | `true` / `false` MFA hook for `/dev` cookie sessions. |
| `ZINK_ADMIN_MFA_CODE` | Server | Optional | MFA code checked when `ZINK_ADMIN_REQUIRE_MFA=true`. |
| `ZINK_COOKIE_SAMESITE` | Server | Optional | `Strict` (default for first-party domains) or `None` (cross-site HTTPS iframes). |
| `ZINK_COOKIE_SECURE` | Server | Optional | `true` / `false` cookie Secure flag. |
| `ZINK_AIR_GAPPED_MODE` | Server | Optional | `true` blocks outbound web fetches and cloud AI calls globally. |
| `FIREBASE_WEB_API_KEY` | Server | Optional | Used for server-side Firebase ID token verification if `firebase-applet-config.json` is absent. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Server | Optional | Path to a service account JSON kept **outside** the repo if needed on external hosts. |
| `VITE_FIREBASE_PROJECT_ID` | Client | For Cloud Sync | Your Firebase project ID. |
| `VITE_FIREBASE_APP_ID` | Client | For Cloud Sync | Your Firebase web app ID. |
| `VITE_FIREBASE_API_KEY` | Client | For Cloud Sync | Your Firebase public web API key (restrict by HTTP referrer in Google Cloud!). |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client | For Cloud Sync | e.g. `your-project.firebaseapp.com`. |
| `VITE_FIREBASE_DATABASE_ID` | Client | For Cloud Sync | Usually `(default)` or your named Firestore database ID. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client | For Cloud Sync | e.g. `your-project.firebasestorage.app`. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client | For Cloud Sync | Your Firebase sender ID. |
| `VITE_FIREBASE_MEASUREMENT_ID` | Client | Optional | Analytics measurement ID (if enabled). |
| `VITE_ADMIN_EMAIL` | Client | Optional | Enables client-side `/dev` portal gate for your verified email. |

</details>

### 4. Start in Development
```bash
npm run dev
```
This launches the Express backend + Vite dev middleware on `http://localhost:3000`.

### 5. Build & Run in Production
```bash
npm run build
npm start
```
- `npm run build` builds the static PWA bundle into `dist/` and bundles `server.ts` into `server.js`.
- `npm start` runs `node server.js` serving both `/api/*` and the SPA frontend.
- `npm run lint` runs TypeScript checks (`tsc --noEmit`).

---

## Important Firebase Files & Fields to Keep in Mind

If you connect your own Firebase project (for Auth, Cloud Sync, Live Study Rooms, and Classroom Sharing), pay close attention to these four files:

1. **`firebase-applet-config.json`** *(gitignored — never commit real config!)*
   - Holds your local Firebase web app identifiers (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`, `storageBucket`, `messagingSenderId`, `measurementId`).
   - Copy **`firebase-applet-config.example.json`** if you prefer a local JSON config file, **or** omit it completely and provide all `VITE_FIREBASE_*` values through `.env` / your hosting dashboard. The app loads `VITE_FIREBASE_*` first and only reads `firebase-applet-config.json` if it exists locally.
2. **`firestore.rules`**
   - Security rules for Firestore collections. Configure admin access in your Firebase Console (for example, by adding your UID under `admins/{your-firebase-uid}`) before deploying rules to your own project.
3. **`firebase-blueprint.json`**
   - Describes the Firestore collection schema and relationships used by ZiinK Studio (`users`, `books`, `sources`, `sharedNotebooks`, `studyRooms`, `aiDatasets`, etc.). Review it whenever you extend database collections or security rules.
4. **`firestore.indexes.json`**
   - Composite indexes required for ordered queries (`studyLogs`, `apiTokens`, `books`, `sources`, `sharedNotebooks`). Deploy these with Firebase CLI alongside `firestore.rules`.

**Firebase Console checklist for your fork:**
- Enable **Google** and **Email/Password** under **Authentication → Sign-in method**.
- Add your production domain under **Authentication → Settings → Authorized domains**.
- Restrict your Firebase Web API key by **HTTP referrer** in Google Cloud Console to your live domains.

---

## Deployment Options

- **Full-Stack Hosting (recommended — Render, Cloud Run/Docker, Railway, Fly.io):**
  Runs both the SPA and Express `/api/*` backend (`/api/health`, `/api/ai/*`, `/api/v1/zink-core/*`, `/api/sources/fetch-url`, `/api/admin/*`, and `/dev`).
  - Build command: `npm run build`
  - Start command: `npm start`
  - Docker:
    ```bash
    docker build -t ziink-studio .
    docker run -p 3000:3000 --env-file .env ziink-studio
    ```
- **Static-Only Hosting (Netlify, Vercel, Cloudflare Pages):**
  Ready-to-use SPA fallback configs are included (`vercel.json`, `netlify.toml`, `public/_redirects`) so routes like `/dev` don't 404 on refresh. Static hosts serve `dist/` **only** — almost every core feature runs right in the browser (**Personal Vault, Notes w/ Undo/Redo, Infinite Canvas, 37 local PDF tools, Local RAG, Audio Overviews via browser speech, and WebGPU `WebLLM` generative AI**). Only server-backed routes (`/api/sources/fetch-url`, `/api/media/youtube-search`, `/api/admin/*`, `/api/v1/zink-core/*`, and optional Gemini server escalation) require a Node/container host like Render or Cloud Run.

*(Configure env vars from `.env.example` in your host dashboard, enable Google & Email/Password sign-in in Firebase Auth, add your domain under Authorized domains, and restrict your Web API key by HTTP referrer.)*

---

## Verification & Quality Checks

```bash
npm run lint                       # TypeScript check (tsc --noEmit)
npm run build                      # Production Vite PWA + esbuild server bundle
npx tsx scripts/verify-overhaul.ts # Server & engine verification suite
```

---

## Contributing & Ideas Welcome!

Ideas, bug reports, feature proposals, UX refinements, accessibility improvements, and pull requests are **warmly welcomed**!

- **Have an idea or spotted a bug?** Open an Issue describing the use case, steps to reproduce, or workflow you'd like to improve.
- **Want to contribute code?**
  1. Fork the repository and create a feature branch (`git checkout -b feat/your-idea`).
  2. Keep changes focused and never commit `.env`, `firebase-applet-config.json`, or personal credentials.
  3. Run `npm run lint` and `npm run build` before opening a Pull Request.
  4. Describe what changed and why in your PR.

---

## Security Notes

- Private keys (`GEMINI_API_KEY`, `ZINK_ADMIN_TOKEN`, service accounts) are **server-side only** — never prefix private secrets with `VITE_`.
- Direct browser-to-LLM paid API calls are **not** used; all cloud AI requests go through server routes (`/api/*`).
- All `/api/admin/*` routes fail closed unless `ZINK_ADMIN_TOKEN` or a verified `ZINK_ADMIN_EMAIL` is configured.
- If you ever accidentally committed a secret to git history, **rotate/revoke it immediately** in the provider console.

## License

This project is licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Kshitiz Sinha.

---

Built with care by **Kshitiz Sinha**. Ideas, critiques, and contributions are always invited.
