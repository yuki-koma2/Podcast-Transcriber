# 03. アーキテクチャ

## 単一プロセス構成

このアプリの最大の特徴は、**1 つの Node プロセス（`server.ts`）が API とフロントエンドの両方を配信する**ことです。Express アプリが 3 つの役割を担います。

1. **JSON API**（`/api/*`、`server.ts:86-418`）
2. **開発時のフロント配信**: Vite を connect スタイルの middleware として内包。`NODE_ENV !== "production"` のとき `createViteServer({ server: { middlewareMode: true }, appType: "spa" })` を呼び、`vite.middlewares` をマウント（`server.ts:421-426`）
3. **本番時のフロント配信**: ビルド済みの `dist/` を静的配信し、API 以外のルートはすべて `dist/index.html` にフォールバック（`server.ts:427-433`）

サーバーは `0.0.0.0:3000` で待ち受けます（`server.ts:70,435`）。

```
                    ┌─────────────────────── server.ts (1 プロセス, :3000) ───────────────────────┐
                    │                                                                              │
  ブラウザ  ◀──────▶│  /api/*  …………  JSON API（health / upload / transcribe）                      │◀──▶ Gemini API
                    │  それ以外 …… dev: Vite middleware (HMR) / prod: dist/ 静的配信 + SPA fallback  │
                    │                                                                              │
                    └──────────────────────────────────────────────────────────────────────────┘
```

### なぜ API キーがサーバー側に留まるのか

`getAiClient()`（`server.ts:12-28`）が `process.env.GEMINI_API_KEY` を読んで `GoogleGenAI` クライアントを構築します。これは Node プロセス内でのみ実行され、クライアントは遅延生成のモジュールレベル・シングルトン（`aiClient`、`server.ts:10`）です。

ブラウザ（`App.tsx`）は**同一オリジンの `/api/upload/*` に `fetch` するだけ**で（`App.tsx:72,99,122`）、キーを受け取ることも参照することもありません。Gemini への全通信（File API へのアップロード、`generateContent`、ファイル削除）はサーバー発です。`/api/health` も `hasApiKey` という真偽値だけを返し、キー本体は決して露出しません（`server.ts:86-91`）。

## 2 つの文字起こし経路

### 経路 1（現役・UI が使う）: チャンクアップロード — 3 エンドポイント

最大 250MB のファイルに対応するため、3 ステップに分かれています。

1. **`POST /api/upload/start`**（`server.ts:94-109`）
   - `/tmp/upload-<id>` という空ファイルを作り、`uploadId` を返す
2. **`POST /api/upload/chunk`**（`server.ts:112-133`）
   - クライアントがファイルを **4MB の base64 チャンク**に分割し、サーバーが各チャンクを temp ファイルに**追記**（`fs.appendFileSync`）
3. **`POST /api/upload/process`**（`server.ts:136-305`）
   - 組み上がった temp ファイルを **Gemini File API** にアップロード（`ai.files.upload`、`server.ts:177`）
   - プロンプトを構築し、`gemini-3.5-flash`（`temperature: 0.2`）で文字起こし
   - `{ success, markdown, filename }` を返す
   - **`finally` ブロックで、成功・失敗にかかわらずローカル temp ファイルとリモートの Gemini ファイルの両方を必ず削除**（`server.ts:285-304`）

### 経路 2（レガシー・未使用）: インライン base64

- **`POST /api/transcribe`**（`server.ts:308-418`）
   - 音声を `inlineData`（base64）として直接 Gemini に渡す（10MB 未満の小ファイル向け、`server.ts:307` のコメント）
   - レスポンスの形は経路 1 と同一。temp ファイルも File API アップロードも無いため `finally` クリーンアップも無い
   - **現在のフロントは一切呼ばない**（`grep "api/transcribe"` は `server.ts:308` のみ一致）

### 経路 3: ヘルスチェック

- **`GET /api/health`**（`server.ts:86-91`）→ `{ status: "ok", hasApiKey: boolean }`

詳細なリクエスト/レスポンス仕様は [04. API リファレンス](04-api-reference.md) を参照。

## リトライ / フォールバック（両経路で共通）

`generateContentWithRetry`（`server.ts:30-66`）が AI 呼び出しを包みます。

- 一時的エラー（`503` / `UNAVAILABLE` / `429` / `RESOURCE_EXHAUSTED` / `high demand` / `too many requests` / `Service Unavailable` / `spikes in demand`）で**最大 3 回リトライ**
- **指数バックオフ + ジッタ**: `nextDelay = delayMs * 2 + random*500`、初回 1500ms（≒ 1500 → 3000 → 6000ms）
- `gemini-3.5-flash` が過負荷のままなら **`gemini-2.5-flash` にフォールバック**し、さらに 2 回リトライ（`server.ts:55-62`）

詳細は [05. AI / プロンプト仕様](05-ai-and-prompts.md)。

## プロンプト構築の重複（リファクタ候補）

system instruction、4 つの出力スタイルガイド、パラメータ用プロンプトは、`/api/upload/process`（`server.ts:194-249`）と `/api/transcribe`（`server.ts:330-390`）に**ほぼ逐語的に重複**しています。差は「attached audio file」vs「attached audio」程度の文言のみ。
プロンプトや出力スタイルを変更する際は**両方を同期して直す**必要があります（`buildPrompt(options)` への共通化が望ましい）。

## クライアント側のフロー（`src/App.tsx`）

`startTranscription()`（`App.tsx:61-153`）の流れ:

1. `setStatus('upload')` → `POST /api/upload/start` で `uploadId` 取得
2. ファイルを 4MB ごとに `slice` → `readBlobAsBase64`（FileReader）で base64 化 → `POST /api/upload/chunk` をループ送信。チャンクごとに `uploadPercent` を更新
3. `setUploadPercent(100)` → `setStatus('gemini')` → `POST /api/upload/process` で `{ markdown }` を取得
4. 成功で `setResult` + `setStatus('complete')`、例外で `setErrorMsg` + `setStatus('error')`

実際に使われる状態遷移は **idle → upload → gemini → complete（または error）**。型 `ProcessingStep`（`types.ts:19`）には `'analyze'` / `'format'` も宣言されていますが**どこからもセットされません**（死んだ enum 値）。

## データフロー図

### シーケンス（テキスト）

```
Browser (App.tsx)                       Express (server.ts, :3000)              Gemini Cloud
-----------------                       --------------------------              ------------
[音声ファイル選択/D&D]
       │ POST /api/upload/start {filename}
       │─────────────────────────────────▶ /tmp/upload-<id> を作成
       │◀───────────────────────────────── { uploadId }
       │
  4MB チャンクごとにループ:
  FileReader → base64
       │ POST /api/upload/chunk {uploadId, chunk, chunkIndex}
       │─────────────────────────────────▶ appendFileSync → /tmp/upload-<id>
       │◀───────────────────────────────── { success, chunkIndex }
       │
       │ POST /api/upload/process {uploadId, mimeType, options}
       │─────────────────────────────────▶ [A] ai.files.upload(tempPath) ──▶ File API 保存 → fileUri
       │                                    [B] generateContent(
       │                                        gemini-3.5-flash,         ──▶ 文字起こし + 整形
       │                                        fileData{fileUri}, prompt) ◀── markdown
       │                                        (リトライ/バックオフ;
       │                                         過負荷時 → gemini-2.5-flash)
       │◀───────────────────────────────── { success, markdown, filename }
       │                                    [C] finally: temp 削除 + ai.files.delete ──▶ リモート削除
       ▼
  ReactMarkdown 描画 / コピー / .md DL


レガシー（フロントは未使用）:
  POST /api/transcribe {audio(base64), mimeType, options}
      → inlineData → gemini-3.5-flash → { markdown }   （temp 無し・File API 無し・finally 無し）

  GET /api/health → { status:"ok", hasApiKey }
```

### Mermaid

```mermaid
sequenceDiagram
    participant B as Browser (App.tsx)
    participant S as Express (server.ts)
    participant G as Gemini Cloud
    B->>S: POST /api/upload/start {filename}
    S->>S: create /tmp/upload-<id>
    S-->>B: {uploadId}
    loop 4MB チャンクごと
        B->>B: FileReader -> base64
        B->>S: POST /api/upload/chunk {uploadId, chunk, chunkIndex}
        S->>S: appendFileSync -> /tmp/upload-<id>
        S-->>B: {success, chunkIndex}
    end
    B->>S: POST /api/upload/process {uploadId, mimeType, options}
    S->>G: ai.files.upload(tempPath) -> fileUri
    S->>G: generateContent(gemini-3.5-flash, fileData, prompt)
    G-->>S: markdown
    S-->>B: {success, markdown, filename}
    S->>S: finally: unlink /tmp file
    S->>G: ai.files.delete(name)
    B->>B: ReactMarkdown 描画 / copy / download
```

## ビルド / 実行パイプライン

| フェーズ | コマンド | 内容 |
|---|---|---|
| Dev | `tsx server.ts` | TypeScript を直接実行。ビルド不要、Vite は middleware |
| Build | `vite build` + `esbuild server.ts --bundle --platform=node --format=cjs --packages=external --outfile=dist/server.cjs` | クライアントとサーバーを別々にビルド |
| Prod | `NODE_ENV=production node dist/server.cjs` | バンドル済みサーバーが `dist/` を静的配信 |

## 既知の設計上の論点（要確認事項）

- **孤児 temp ファイル**: クライアントが `/api/upload/start` 後に `/api/upload/process` まで到達しないと、`/tmp/upload-*` が削除されない（クリーンアップは `process` の `finally` でのみ実行）。古い temp を回収する仕組みは無い。
- **ファイル名の不一致**: クライアントの DL は `podcast-summary-<date>.md`（`App.tsx:168`）だが、サーバーが返す `filename` は `podcast-transcribe-<date>.md`（`server.ts:278`）。サーバー提供の `filename` はクライアントで使われていない。
- **フォールバック発火順序**: 過負荷エラー（503/UNAVAILABLE）はリトライ対象にも含まれるため、`gemini-3.5-flash` で最大 3 回リトライしてから `gemini-2.5-flash` にフォールバックする。即時フォールバックではない。
