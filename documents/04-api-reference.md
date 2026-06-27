# 04. API リファレンス

すべて `server.ts` に実装された Express エンドポイントです。ベース URL はローカルで `http://localhost:3000`。
ボディは JSON（`Content-Type: application/json`）。ボディ上限は 15MB（`server.ts:73-74`）。

共通の `options` オブジェクト（リクエストで渡す文字起こし設定）:

```jsonc
{
  "speakerDiarization": true,        // 話者分離。既定 true
  "guests": "",                      // カンマ区切りのゲスト名。既定 ""
  "context": "",                     // 専門用語・文脈。既定 ""
  "style": "transcript_summary",     // 出力スタイル（下記4種）。既定 "transcript_summary"
  "language": "Japanese"             // 出力言語。既定 "Japanese"
}
```

`style` の値は `"transcript_only" | "transcript_summary" | "blog_draft" | "sns_promo"`（`src/types.ts:5`）。

---

## GET /api/health

サーバーの稼働確認とキー設定の有無チェック。

**レスポンス**
```json
{ "status": "ok", "hasApiKey": true }
```
- `hasApiKey`: `GEMINI_API_KEY` が設定されていれば `true`（**キー本体は返さない**）
- 実装: `server.ts:86-91`

---

## POST /api/upload/start

チャンクアップロードのセッションを開始する。

**リクエスト**
```json
{ "filename": "episode01.mp3" }
```

**処理**: 拡張子を抽出し、`uploadId`（ランダム文字列 + タイムスタンプ + 拡張子）を生成。`/tmp/upload-<uploadId>` に空ファイルを作成（`server.ts:94-109`）。

**レスポンス**
```json
{ "success": true, "uploadId": "abc123...xyz.mp3" }
```

**エラー**: 失敗時 `500 { "error": "..." }`

---

## POST /api/upload/chunk

ファイルの 1 チャンクを受け取り、temp ファイルに追記する。

**リクエスト**
```json
{
  "uploadId": "abc123...xyz.mp3",
  "chunk": "<base64 文字列>",
  "chunkIndex": 0
}
```

**処理**: base64 をデコードして `/tmp/upload-<uploadId>` に**追記**（`fs.appendFileSync`、`server.ts:112-133`）。

**レスポンス**
```json
{ "success": true, "chunkIndex": 0 }
```

**エラー**
| ステータス | 条件 |
|---|---|
| `400` | `uploadId` または `chunk` が欠落 |
| `404` | temp ファイルが存在しない（セッション切れ） |
| `500` | 書き込み失敗 |

---

## POST /api/upload/process

組み上がった音声ファイルを Gemini で処理して Markdown を返す。**現役の主経路。**

**リクエスト**
```json
{
  "uploadId": "abc123...xyz.mp3",
  "mimeType": "audio/mp3",
  "options": { "speakerDiarization": true, "guests": "", "context": "", "style": "transcript_summary", "language": "Japanese" }
}
```

**処理**（`server.ts:136-305`）:
1. temp ファイルの存在・サイズ（0 バイトでないこと）を検証
2. 拡張子から mimeType を解決（下表）
3. **Step A**: `ai.files.upload` で Gemini File API にアップロード
4. **Step B**: プロンプトを構築し `gemini-3.5-flash`（`temperature: 0.2`）で文字起こし
5. **Step C（finally）**: ローカル temp とリモート Gemini ファイルの両方を削除（成功・失敗問わず）

**拡張子 → mimeType マッピング**（`server.ts:163-173`）

| 拡張子 | mimeType |
|---|---|
| `.mp3` | `audio/mp3` |
| `.m4a` | `audio/m4a` |
| `.wav` | `audio/wav` |
| `.aac` | `audio/aac` |
| `.ogg` | `audio/ogg` |
| `.flac` | `audio/flac` |
| `.mp4` | `audio/mp4` |
| （その他） | `audio/mp3`（既定） |

**レスポンス**
```json
{
  "success": true,
  "markdown": "# 要約\n...",
  "filename": "podcast-transcribe-2026-06-27.md"
}
```

**エラー**
| ステータス | 条件 |
|---|---|
| `400` | `uploadId` が欠落 |
| `404` | temp ファイルが存在しない |
| `500` | ファイルが空 / Gemini が空応答 / その他処理エラー |

---

## POST /api/transcribe（レガシー・フロント未使用）

小さいファイル（10MB 未満想定）向けに、音声を base64 インラインで直接送る経路。**現在のフロントエンドからは呼ばれません**（`server.ts:307` コメント、`server.ts:308-418`）。

**リクエスト**
```json
{
  "audio": "<base64 文字列>",
  "mimeType": "audio/mp3",
  "options": { "...": "上と同じ" }
}
```

**処理**: `inlineData: { data: audio, mimeType }` を `contents.parts` に入れて `gemini-3.5-flash` に送る。temp ファイルも File API も使わないため `finally` クリーンアップは無い。

**レスポンス**: `/api/upload/process` と同一形式（`{ success, markdown, filename }`）

**エラー**
| ステータス | 条件 |
|---|---|
| `400` | `audio` が欠落 / `mimeType` が欠落 |
| `500` | Gemini が空応答 / その他処理エラー |

---

## エラーレスポンスの共通形

すべてのエンドポイントは失敗時に以下の形を返します（`server.ts` 各 catch）。

```json
{ "error": "人間可読のエラーメッセージ" }
```

加えて、ルート登録前に JSON パースエラー等を捕捉するミドルウェアがあり、同じ `{ error }` 形式で応答します（`server.ts:77-83`）。
