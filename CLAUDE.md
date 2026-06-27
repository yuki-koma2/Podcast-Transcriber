# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Podcast Transcriber ("TranscribeFlow" in the UI) is a Google AI Studio app that turns
uploaded podcast audio into Markdown — transcripts, speaker-diarized dialogue, summaries,
blog drafts, and social promo copy — via the Gemini API. It was scaffolded by AI Studio
(see `metadata.json`, `README.md`), so some conventions (env injection, `DISABLE_HMR`) come
from that platform rather than the team.

## Commands

- `npm run dev` — start the app on http://0.0.0.0:3000. This runs `tsx server.ts`, **not**
  `vite`. The Express server hosts the API and embeds Vite as middleware (see Architecture).
- `npm run build` — `vite build` for the client, then `esbuild` bundles `server.ts` into
  `dist/server.cjs`.
- `npm start` — run the production build (`node dist/server.cjs`); requires `NODE_ENV=production`
  to serve static files from `dist/` instead of Vite middleware.
- `npm run lint` — `tsc --noEmit`. This is the only static check; there is **no ESLint**.
- `npm run clean` — remove `dist/` and stray `server.js`.

There is **no test framework** configured. Verify changes manually via `npm run dev` and the
`/api/health` endpoint.

## Environment

`GEMINI_API_KEY` is required and read **server-side only** (`server.ts` → `getAiClient()`); it
is never exposed to the browser. Copy `.env.example` to `.env.local` for local dev. In AI Studio
this is injected at runtime from the Secrets panel. `/api/health` reports `hasApiKey` so you can
confirm the key is loaded without making a Gemini call.

## Architecture

### Single-process server + client (`server.ts`)
The most important structural fact: one Express server serves both the JSON API and the
frontend. In dev it mounts `vite.middlewares` (SPA mode); in production it serves the static
`dist/` build. Port `3000` and host `0.0.0.0` are hardcoded. All AI work happens here so the
API key stays on the server — the client only ever talks to `/api/*`.

### Two transcription paths (client uses only the first)
1. **Chunked upload** (used by the UI for files up to 250MB):
   - `POST /api/upload/start` → creates `/tmp/upload-<id>` and returns an `uploadId`.
   - `POST /api/upload/chunk` → client slices the file into **4MB base64 chunks** and the
     server appends each to the temp file.
   - `POST /api/upload/process` → uploads the assembled temp file to the **Gemini File API**,
     runs transcription, and in a `finally` block deletes **both** the local temp file and the
     remote Gemini file. Cleanup-on-every-exit is intentional; preserve it when editing.
2. **`POST /api/transcribe`** (legacy, inline base64 for small <10MB files) — kept as a fallback
   but **not called by the current frontend**. Express body limit is 15MB.

### Prompt construction is duplicated
The system instruction and the four output-style guides (`transcript_only`,
`transcript_summary`, `blog_draft`, `sns_promo`) are written out **twice** — once in
`/api/upload/process` and once in `/api/transcribe`. Any change to prompts/styles must be made
in **both** places or behavior will silently diverge. The `style` strings here must stay in
sync with the union type in `src/types.ts` and the radio options in `src/App.tsx`.

### Model selection & resilience
Requests target `gemini-3.5-flash` at `temperature: 0.2` (low, to reduce hallucination).
`generateContentWithRetry()` does exponential backoff on transient errors (503/429/
`RESOURCE_EXHAUSTED`/etc.) and, when `gemini-3.5-flash` is overloaded, falls back to
`gemini-2.5-flash`.

### Frontend (`src/`)
`src/App.tsx` is a **single self-contained component** holding all state (file, options,
status machine via the `ProcessingStep` type, result) and the entire chunked-upload flow.
React 19 + Tailwind v4 (configured through the Vite plugin, no `tailwind.config`).

- **`src/components/ConfigPanel.tsx` and `src/components/FileUploader.tsx` are dead code** —
  defined but imported nowhere. Don't assume they're wired in; edit `App.tsx` for UI changes.
- Parts of the UI are **static mock content** (the "Pro Plan Active" badge, the "Recent
  Recordings" list, the "Storage Used 4.2 GB" bar, the footer version string). These are
  decorative placeholders, not backed by real data.
- The `@` import alias resolves to the project root (`vite.config.ts` + `tsconfig.json`).
