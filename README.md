# 🧠 MindVault AI

An AI document-management and **RAG assistant**. Upload documents, ask questions in a ChatGPT-style chat that answers from your files (with page-level citations), have the AI edit documents with a preview → apply → undo workflow, generate summaries, quizzes and flashcards, compare documents, share them securely, and manage everything from a dark/light, mobile-friendly UI.

Everything AI runs **locally through Ollama** (no external AI API is used).

## Features

| Area | What you get |
|---|---|
| **Document assistant** | Streaming answers, follow-up questions understood from history, multi-document chat, source citations (document, page, section, snippet, link to the page), "not found in the document" instead of guessing |
| **AI editing** | "Make the introduction more professional", "Fix the grammar", "Remove repetitive content"… → **Preview** changes → **Apply** / **Cancel** → **Undo**. Original is always kept |
| **Versioning** | Every applied edit or restore creates a new version (v1 = original is never changed). View, compare (side-by-side diff), restore, download as `.txt` |
| **Ingestion** | PDF, DOCX, TXT and images (PNG/JPG/TIFF/BMP/WEBP). Scanned PDFs/images go through **OCR**, then chunking → embeddings → pgvector |
| **Organization** | Categories (Education, Work, Finance, Research, Personal, Other), custom tags, advanced search (name, type, date range, category, tags, relevance, combined with AND) |
| **Study tools** | Summary (short / key points / topics / conclusions), quizzes (MCQ, true-false, short answer; easy/medium/hard; scored with explanations), flashcards (flip, shuffle, mark known) |
| **Voice** | Microphone → text in the normal chat box (editable); read any answer aloud (play / stop / replay) — uses the browser's speech features |
| **Export** | Conversations to **TXT** or **PDF** (with dates and sources) |
| **Comparison** | Two documents: AI summary + paragraph-level side-by-side diff (added / removed / modified) |
| **Sharing** | Share one document, view-only, with a specific user by email; revoke any time. Documents are private by default |
| **Notifications** | Upload, processing started/completed, OCR completed, failures, sharing, document updates (bell in the top bar) |
| **Usage limits** | Documents, storage and daily AI requests, configurable defaults + per-user overrides; enforced on upload and AI calls |
| **Admin dashboard** | Users, active users, documents, storage, AI questions/usage, processing stats, failed jobs, Ollama/system status, per-user limits |
| **Themes / responsive** | Dark (default) and light mode, remembered per browser; layouts adapt to tablet and phone |

## Tech stack

React 18 + Vite + React Router · Node.js + Express · PostgreSQL + **pgvector** · Firebase Authentication · Ollama (`qwen3:1.7b` chat, `embeddinggemma` embeddings, 768 dimensions) · S3-compatible object storage (AWS S3, Cloudflare R2, MinIO, Supabase Storage) · Tesseract + Poppler for OCR.

## Requirements

- Node.js 18+ (20 recommended)
- PostgreSQL 14+ with the **pgvector** extension (the included `docker-compose.yml` provides one)
- [Ollama](https://ollama.com) running locally
- A Firebase project (Authentication, Email/Password enabled)
- An S3-compatible bucket
- **For OCR:** [Tesseract](https://github.com/tesseract-ocr/tesseract) and [Poppler](https://poppler.freedesktop.org/) (`pdftoppm`). macOS: `brew install tesseract poppler`. Ubuntu: `sudo apt install tesseract-ocr poppler-utils`. Windows: install both and set `TESSERACT_PATH` / `PDFTOPPM_PATH`. Without them everything works except scanned documents/images.

## Setup

### 1. Models

```bash
ollama pull qwen3:1.7b
ollama pull embeddinggemma
```

`embeddinggemma` produces **768-dimensional** vectors. `EMBEDDING_DIMENSIONS=768` in `server/.env` must match; the migration creates `vector(768)` columns from that value. If you ever switch embedding models, change `EMBEDDING_DIMENSIONS`, run `npm run migrate` (it rebuilds the column and marks old documents "failed — please re-process"), then press **Retry processing** on each document.

### 2. Database

**Option A (Recommended & Instant with Docker):**
```bash
docker compose up -d postgres
```
This automatically starts a ready-to-use PostgreSQL instance with the `pgvector` extension pre-configured on port 5432.

**Option B (Local Native PostgreSQL):**
1. Make sure your local PostgreSQL service is running on port 5432.
2. Ensure the `pgvector` extension is installed on your PostgreSQL.
3. In `server/.env`, set:
   `DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/mindvault`
4. Run migrations (see next step).

### 3. Server

```bash
cd server
cp .env.example .env              # fill in the values (see below)
npm install
npm run migrate                   # creates / upgrades all tables (safe to re-run)
npm run dev                       # http://localhost:5000
```

### 4. Client

```bash
cd client
cp .env.example .env              # Firebase web config + VITE_API_URL
npm install
npm run dev                       # http://localhost:5173
```

### 5. First admin

Put your account email in `ADMIN_EMAILS` (comma separated) in `server/.env`, restart the server and log in. You will see **Admin Dashboard** in the sidebar. Roles are stored in the database; the client can never grant itself admin.

## Configuration

All settings live in environment variables — see `server/.env.example` and `client/.env.example` (every variable is documented there). Secrets (`server/.env`, `client/.env`, Firebase keys) are git-ignored and **must never be committed**.

Firebase Admin credentials: set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` in `server/.env` (keep the `\n` escapes). A local, git-ignored `server/config/serviceAccountKey.json` still works as a development fallback.

## Using the AI assistant

- Select documents with the selector above the chat (none = all documents).
- Ask questions normally; follow-ups work ("What are the three main points?").
- Edit requests start with a verb: *"Make the introduction more professional."* Select **one** document first. You get a preview with word-level changes; tick/untick paragraphs, then **Apply changes**. **Undo** restores the previous text as a new version. Nothing changes until you apply.
- Editing works on the document's **extracted text** (versions are text); the original uploaded file is never modified and can always be downloaded.
- 🎤 fills the input with your speech (Chrome/Edge/Safari); 🔊 reads an answer aloud.

## Scripts

| Where | Command | Purpose |
|---|---|---|
| server | `npm run dev` / `npm start` | run the API |
| server | `npm run migrate` | create/upgrade the database schema |
| server | `npm test` | automated test suite (see below) |
| client | `npm run dev` / `npm run build` | dev server / production build |

## Testing

```bash
cd server && npm test
```

Runs 20 tests: edit intent + targeting + apply/stale guard + de-duplication, diff engine, page-aware chunking, quiz validation/grounding/grading, PDF export validity, **real OCR** (skipped if Tesseract is missing), the streaming chat endpoint against a fake Ollama (tokens, history, cancel, "not found", edit preview, validation), and HTTP-level security checks (401 without a token, admin-only routes, other users' data unreachable, user-scoped queries, security headers, CORS).

**Not covered by automated tests** (they need real services): PostgreSQL migrations and SQL queries, Ollama output quality, Firebase login, object storage, browser speech APIs, and the visual layout in a browser. Please follow the manual checklist in `CHANGES.md` after setup.

## Project layout

```
client/src
  pages/        existing pages + Study, SharedDocuments, Admin
  components/   existing components + DiffView, EditPreview, VersionHistory, …
  hooks/        useTheme, useSpeech
  services/     api clients (featureService = all new endpoints)
  styles/       index.css, dashboard.css (original) + features.css (additions, light theme, responsive)
server
  routes/ controllers/ models/ services/ middleware/ utils/
  database/     schema.sql (idempotent) + migrate.js
  tests/        node:test suite
```

## Security notes

- Firebase ID tokens verified on every API call; roles come from the database.
- Every query on user data is scoped by the authenticated user id; sharing is explicit, view-only and revocable.
- Helmet, CORS allow-list (`CLIENT_URL`), rate limiting (general + AI), input validation, UUID checks, signed download URLs, no stack traces or secrets in responses, no credentials in the repository.
- The PDF export supports Latin-1 text only (other characters print as `?`); use the TXT export for other scripts.
