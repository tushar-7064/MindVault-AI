# MindVault AI — implementation report

This is the complete project: your original code upgraded in place (no rewrite, no new UI). All original pages, components, routes and stylesheets are kept; changes are additions or small, targeted edits.

## 1. Your existing UI

- `dashboard.css`, `MyDocuments.css`, `CompareDocuments.css` are **byte-for-byte unchanged**. `index.css` keeps all original rules; ~130 lines were appended at the end (document selector, streaming cursor, citation snippets). All other new styling is in the new `styles/features.css`, using your existing palette (`#050b16 / #091221 / #0d1728`, `#22324d` borders, `#5156e8` accent).
- Existing pages were only extended: filter dropdowns + tag chips in *My Documents*; filters in *Search*; summary/organize/version/share panels in *Document details*; limits in *Usage*; real storage numbers in the sidebar; the Compare page gained a diff section; Settings' theme dropdown now works; the chat gained the document selector, mic, export and edit-preview card.
- New pages reuse the same panel/button/stat-card classes: *Quizzes & Flashcards*, *Shared with me*, *Admin Dashboard*.

## 2. What was fixed (existing problems found)

| Problem | Fix |
|---|---|
| `vector(1536)` column vs 768-dim embeddings (RAG could not insert) | Schema/migration use `EMBEDDING_DIMENSIONS`; old 1536 databases are converted automatically |
| IVFFlat index on an empty table | HNSW index |
| Answers capped at 64 tokens, no streaming | Configurable limits + real streaming |
| `/compare` page existed but had **no route** | Route added |
| Sidebar storage meter was hard-coded (24%, 1.2/5 GB) | Real usage and limits |
| Firebase credentials only loadable from a JSON file | Environment variables first, file as local fallback |
| Auth middleware logged user ids/emails on every request | Removed |
| Firebase web config hard-coded in `client/src/firebase.js` | Now read from `VITE_FIREBASE_*` in `client/.env` (**you must create `client/.env` — the app will not start without it**). Firebase web keys are public identifiers, but they no longer live in source |
| Stale OpenAI/Supabase references (`openai` dependency, `@supabase/supabase-js`, unused `supabaseClient.js`, docs, UI text) | Removed. The *storage* option `STORAGE_PROVIDER=supabase` stays because Supabase Storage is a valid S3-compatible target |
| docker-compose mounted a schema containing a placeholder | Server runs `npm run migrate` on start |

## 3. Features by area (where to look)

**RAG assistant** — `controllers/chatController.js` (`POST /api/chat/stream`, SSE), `services/aiService.js` (history, follow-up rewrite, streaming), `services/vectorSearchService.js` (multi-doc, per-document quota), `utils/chunkText.js` + `services/textExtractionService.js` (page numbers, sections). UI: `AiChat.jsx`, `MessageBubble.jsx`, `DocumentScope.jsx`.
**OCR** — `services/ocrService.js` (Tesseract + pdftoppm). Images always OCR; PDFs OCR when the text layer is (almost) empty or unreadable. `documents.ocr_used`, `processing_stage`.
**Editing + versions** — `services/documentEditService.js` (intent, targeting, per-paragraph rewrite, de-duplication, apply guard), `services/documentVersionService.js` (versions, proposals, transactional apply/restore), `utils/diff.js`. UI: `EditPreview.jsx`, `VersionHistory.jsx`, `DiffView.jsx`.
**Organization & search** — `documentModel.js` (categories, tags, filters), `searchController.js`. UI: `DocumentOrganizer.jsx`, `Search.jsx`, `MyDocuments.jsx`.
**Study** — `services/studyService.js`, `controllers/studyController.js`. UI: `SummaryPanel.jsx`, `Study.jsx`.
**Voice** — `hooks/useSpeech.js` (SpeechRecognition / speechSynthesis).
**Export** — `services/exportService.js`, dependency-free `utils/simplePdf.js`.
**Sharing / notifications / limits / admin** — `sharingController.js`, `models/notificationModel.js`, `services/limitService.js`, `adminController.js`, `middleware/requireAdmin.js`. UI: `SharePanel.jsx`, `SharedDocuments.jsx`, `NotificationBell.jsx`, `Usage.jsx`, `Admin.jsx`.
**Theme / responsive** — `hooks/useTheme.js`, `features.css`, theme bootstrap script in `index.html`.

### Database (all in `server/database/schema.sql`, idempotent; run `npm run migrate`)
New columns: `documents.category/current_version/processing_stage/ocr_used`, `document_chunks.page_number/section`, `conversations.document_ids`, `messages.metadata`, `users.role`.
New tables: `document_tags`, `document_versions`, `document_edit_proposals`, `document_summaries`, `quizzes`, `quiz_attempts`, `flashcard_sets`, `notifications`, `document_shares`, `user_limits`. (Quiz questions are stored as JSON in `quizzes.questions`.)

### New API surface
`POST /api/chat/stream`, `GET /api/conversations/:id/export?format=txt|pdf`, `GET /api/documents/categories|tags`, `PUT …/:id/category`, `POST|DELETE …/:id/tags`, `POST …/:id/reprocess`, `GET …/:id/versions[/:n[/download]]`, `GET …/versions/compare`, `POST …/versions/:n/restore`, `POST …/:id/edit/preview`, `GET|POST …/:id/edits/:pid[/apply|/cancel]`, `POST /api/search` (filters), `/api/study/*`, `POST|GET|DELETE /api/documents/:id/shares`, `GET /api/shared[/:id]`, `/api/notifications`, `/api/admin/*`.

## 4. Verification performed

| Check | Result |
|---|---|
| `npm test` (server) | **20/20 pass** — edit/diff/chunk/study logic, PDF validity (`qpdf --check` + `pdftotext`), **real OCR** of a scanned image and a scanned 2-page PDF, streaming chat against a fake Ollama (tokens, history sent, cancel keeps partial, not-found skips the model, edit preview, validation), security (401s, admin-only 403s, other users' data 404, user-scoped queries, helmet headers, CORS) |
| Syntax check of every server file | pass |
| Client static check (parse every file, resolve all imports/named exports, undefined components/variables) | pass (two notes below) |
| Schema lint (statement structure, parentheses, table list) | pass |
| Original CSS files unchanged | verified by diff |
| No secrets in the delivered ZIP | scanned (see §6) |

Client check notes: `confirm` in `ChatHistory.jsx` is the browser global (false alarm). `pages/Dashboard/Dashboard.jsx` is an unused duplicate in your original (wrong import path, never imported — the app uses `pages/Dashboard.jsx`); left untouched.

## 5. NOT tested here (sandbox had no PostgreSQL, Ollama, Firebase, object storage, browser, network)

Please run through this after setup:

1. `npm run migrate` on a fresh DB **and** on your existing DB (the 1536→768 conversion). The SQL was linted but never executed.
2. Upload a real multi-page PDF → confirm citations show page numbers (per-page extraction uses `pdf-parse`'s page hook; `pdf-parse` itself failed on every test PDF in this sandbox, so this path is unverified — a fallback to whole-document text exists).
3. Upload a scanned PDF and a photo of text (needs Tesseract/Poppler installed where the server runs).
4. Chat: ask, ask a follow-up, pick 2–3 documents and compare, press Stop mid-answer.
5. Say "Make the introduction more professional" with one document selected → preview → Apply → check *Version history* → Undo.
6. Quiz / flashcards / summary quality with `qwen3:1.7b` — a 1.7B model sometimes returns malformed JSON; the code retries once, validates every item, drops questions not grounded in the text, and reports when fewer than requested were produced.
7. Mic and read-aloud in Chrome/Edge (speech recognition needs an internet connection in Chrome).
8. Two accounts: share, view, revoke; confirm the revoked user gets "not available".
9. Admin: log in with an `ADMIN_EMAILS` address; edit a user's limits; hit a limit and confirm the friendly error.
10. Light/dark toggle on every page, and phone/tablet widths (browser dev tools).
11. `npm run build` in `client/` (the sandbox's `node_modules` were Windows builds, so Vite could not run; run `npm install` first).

## 6. Security — action required

Your original ZIP contained live secrets. **They are not in this package, but they were exposed to anyone who had the ZIP, so rotate them:**
- the Firebase service-account private key (`server/config/serviceAccountKey.json`),
- the **OpenAI API key** in `server/.env` (the app no longer uses OpenAI at all — just revoke it),
- the Supabase storage access keys in `server/.env`,
- any database password in `server/.env`.

Copy `server/.env.example` → `server/.env` and `client/.env.example` → `client/.env` and fill in new values.

## 7. Design decisions and known limitations

- **Editing works on extracted text.** Versions store the document's text; your uploaded PDF/DOCX is never modified. Each version can be downloaded as `.txt`. After an edit/restore, page numbers in citations are no longer available for that document (text is re-indexed without pages).
- Edits are paragraph-level. Long documents: only the first `MAX_EDIT_BLOCKS` (20) matching paragraphs are edited per request; the card says so. Targeting understands: introduction, conclusion, "paragraph N", first/last paragraph, "the X section"; anything else = whole document.
- Sharing is view-only (details, extracted text, signed download link). Shared documents are **not** searchable or chat-able by the recipient — private-by-default is preserved.
- PDF export is Latin-1 only (other scripts show `?`); TXT export is full Unicode.
- Light theme is generated from your dark design (colour inversion with hue preserved; images and the already-light *My Documents* page keep their colours). It is consistent everywhere but is not a hand-tuned palette — tell me if you want specific pages fine-tuned.
- Limits count "AI requests" (chat, edit, summary, quiz, flashcards, compare, existing AI actions) per calendar day on the server clock.
- Pre-existing inconsistencies left as they were: the upload page accepts legacy `.doc` (the server supports DOCX only and returns a clear error), and the client enforces 10 MB while the server limit is `MAX_FILE_SIZE_MB`.
