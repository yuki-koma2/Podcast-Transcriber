# 07. API キー解説

## 必要な API キーは 1 つだけ

このアプリが必要とする鍵は **`GEMINI_API_KEY`（Google Gemini API のキー）のみ**です。
他に課金や認証を伴う外部サービスはありません（Google Fonts や AI Studio のバナー画像 URL は認証不要の公開アセット）。

| 環境変数 | サービス | 必須 | どこで使うか |
|---|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API（`@google/genai`） | **必須** | サーバー側のみ（`server.ts:14` の `getAiClient()`） |
| `APP_URL` | （AI Studio が注入するホスト URL） | 任意 | `server.ts` 内では**未参照**。ローカルでは不要 |

## Gemini API キーとは

Gemini API キーは、Google の生成 AI（Gemini モデル）を呼び出すための認証情報です。このアプリではアップロードされた音声を Gemini に渡し、文字起こし・要約・整形をさせるために使います。

- 形式: 実際の Gemini / Google API キーは **`AIza` で始まる**文字列です（`.env.example` のプレースホルダ `MY_GEMINI_API_KEY` は本物ではありません）
- このキー 1 つで、音声の File API アップロード・`generateContent` 呼び出し・ファイル削除のすべてを行います

## 取得方法

1. **Google AI Studio**（`https://aistudio.google.com`）にアクセスし、Google アカウントでログイン
2. 「Get API key」/「API キーを取得」から新しいキーを発行
3. 発行された `AIza...` で始まる文字列をコピー

> 利用には Google の利用規約への同意が必要です。無料枠とレート制限の最新条件は Google の公式ドキュメントを確認してください（モデルの過負荷時にこのアプリは自動リトライ + `gemini-2.5-flash` フォールバックを行います → [05. AI 仕様](05-ai-and-prompts.md)）。

## 設定方法

### ローカル開発の場合

⚠️ **重要**: README は `.env.local` と書いていますが、`server.ts` の `dotenv.config()` は既定で **`.env`** を読みます（[02. 起動ガイドの落とし穴](02-getting-started.md#-落とし穴-env-か-envlocal-か)参照）。ローカルでは **`.env`** を使うのが確実です。

```bash
cp .env.example .env
# .env を開いて以下のように書き換える
# GEMINI_API_KEY="AIzaSy...（あなたの実キー）"
```

または、ファイルを作らずシェルで渡す:

```bash
export GEMINI_API_KEY="AIzaSy..."
npm run dev
```

### AI Studio / Cloud Run の場合

AI Studio 上では、**Secrets パネルに登録した値が実行時に環境変数として自動注入**されるため、`.env` ファイルは不要です（`.env.example` のコメント参照）。

## キーの取り扱い（セキュリティ）

このアプリは**良い設計**になっています。

- **サーバー側のみで使用**: キーは `process.env.GEMINI_API_KEY` から読まれ、`getAiClient()` 内でのみ使われます（`server.ts:12-28`）。**ブラウザには一切渡りません**
- **クライアントは `/api/*` を叩くだけ**: フロントエンドはキーを受け取らず、参照もしません
- **`/api/health` も漏らさない**: キーの**有無**を示す `hasApiKey`（真偽値）だけを返し、キー本体は返しません（`server.ts:86-91`）

そのため、フロント（`dist/` のビルド成果物）にキーが埋め込まれる心配はありません。

### 守るべきルール

1. **実キーを絶対にコミットしない。** `.env` / `.env.local` は `.gitignore` で除外済み（`.env*` を無視、`.env.example` のみ許可）。詳細は [08. 公開リポジトリ安全性監査](08-public-repo-safety.md)
2. **`.env.example` はプレースホルダのみ**にしておく（現状 OK）
3. **万一、実キー（`AIza...`）が追跡対象ファイルに入ってしまったら即ローテーション**（AI Studio で無効化 → 再発行）
4. 公開デプロイする場合、`guests` / `context` がサニタイズ無しでプロンプトに入る点にも留意（[05. AI 仕様のプロンプトインジェクション節](05-ai-and-prompts.md#プロンプトインジェクションについてセキュリティ観点)）

## まとめ

- 必要な鍵: **`GEMINI_API_KEY` だけ**（Google AI Studio で取得）
- ローカルでは **`.env`** に設定（`.env.local` ではない点に注意）
- キーはサーバー側だけで使われ、ブラウザや公開ビルドには出ない設計
- 実キーはコミットしない（`.gitignore` で保護済み）
