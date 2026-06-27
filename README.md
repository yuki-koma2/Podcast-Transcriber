# Podcast Transcriber (TranscribeFlow)

ポッドキャストなどの音声ファイルをアップロードすると、Google の Gemini API が
文字起こし・整形して Markdown を返す Web アプリです。話者分離・要約・ブログ記事ドラフト・
SNS 用プロモ文の生成に対応します。

## 主な機能

- 音声アップロード（ドラッグ＆ドロップ / クリック選択、最大 250MB、4MB チャンク送信）
- 文字起こし + フィラー語除去 + 端正な Markdown 整形
- 話者分離（diarization）、ゲスト名・専門用語の指定で精度向上
- 4 つの出力スタイル: 要約+本文 / ブログ下書き / 本文のみ / SNS プロモ
- 結果の Markdown プレビュー、クリップボードコピー、`.md` ダウンロード

## 技術スタック

React 19 + Vite 6 + TypeScript + Tailwind CSS v4 のフロントエンドと、
Express + `@google/genai`（Gemini）のバックエンドが**単一プロセス**で動作します。
`GEMINI_API_KEY` はサーバー側でのみ使われ、ブラウザには一切渡りません。

## 必要なもの

- **Node.js 20 以上**（推奨 22 / 24）
- **Gemini API キー**（[Google AI Studio](https://aistudio.google.com) で取得。`AIza...` で始まる文字列）

## ローカルで動かす

1. 依存をインストール:
   ```bash
   npm install
   ```
2. 環境変数を設定:
   ```bash
   cp .env.example .env
   # .env を編集し、GEMINI_API_KEY="AIza..." を実際のキーに書き換える
   ```
   > 注: `server.ts` の `dotenv.config()` は既定で **`.env`** を読み込みます（`.env.local` ではありません）。
3. 起動:
   ```bash
   npm run dev
   ```
   → http://localhost:3000

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー起動。`tsx server.ts`（Express が Vite を middleware として内包） |
| `npm run build` | クライアントを `dist/` にビルドし、サーバーを `dist/server.cjs` にバンドル |
| `npm start` | 本番起動（`NODE_ENV=production` が必要） |
| `npm run lint` | 型チェック（`tsc --noEmit`） |
| `npm run clean` | ビルド成果物を削除 |

## ドキュメント

詳細な仕様は [`documents/`](documents/README.md) にまとめています。

| ドキュメント | 内容 |
|---|---|
| [プロジェクト概要](documents/01-overview.md) | 機能一覧・技術スタック |
| [起動ガイド](documents/02-getting-started.md) | 前提・コマンド・環境変数 |
| [アーキテクチャ](documents/03-architecture.md) | 単一プロセス構成・データフロー |
| [API リファレンス](documents/04-api-reference.md) | 各エンドポイント仕様 |
| [AI / プロンプト仕様](documents/05-ai-and-prompts.md) | Gemini モデル・出力スタイル |
| [フロントエンド仕様](documents/06-frontend.md) | UI 構成・状態管理 |
| [API キー解説](documents/07-api-keys.md) | Gemini API キーの取得・設定 |
