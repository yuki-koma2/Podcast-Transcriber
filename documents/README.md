# Podcast Transcriber ドキュメント

このディレクトリは、Podcast Transcriber（UI 上の名称は **TranscribeFlow**）の仕様を整理した技術ドキュメント群です。
コードベース（`server.ts` / `src/` 一式）を実際に読み取り、ファイル名・行番号レベルで裏付けを取った内容のみを記載しています。

最終確認日: **2026-06-27**

## このアプリは何か（30秒サマリ）

ポッドキャストなどの**音声ファイルをアップロードすると、Google の Gemini API が文字起こしして整形済み Markdown を返す** Web アプリです。
話者分離（diarization）、要約、ブログ記事ドラフト、SNS 用プロモ文の生成に対応します。Google AI Studio で生成・公開されたアプリがベースです。

- **構成**: React 19 (Vite) フロントエンド + Express バックエンドが**単一プロセス**で動作
- **AI**: `gemini-3.5-flash`（過負荷時は `gemini-2.5-flash` にフォールバック）
- **必要な鍵**: `GEMINI_API_KEY` のみ（サーバー側だけで使用、ブラウザには出さない）

## 目次

| # | ドキュメント | 内容 |
|---|---|---|
| 01 | [プロジェクト概要](01-overview.md) | 何をするアプリか、技術スタック、機能一覧 |
| 02 | [起動ガイド](02-getting-started.md) | **起動に必要なもの**・前提・コマンド・環境変数・`.env` の落とし穴 |
| 03 | [アーキテクチャ](03-architecture.md) | 単一プロセス構成、2 つの文字起こし経路、データフロー図 |
| 04 | [API リファレンス](04-api-reference.md) | 各エンドポイントのリクエスト/レスポンス仕様 |
| 05 | [AI / プロンプト仕様](05-ai-and-prompts.md) | Gemini モデル、リトライ/フォールバック、4 つの出力スタイル |
| 06 | [フロントエンド仕様](06-frontend.md) | UI 構成、状態管理、デッドコード、モック要素 |
| 07 | [API キー解説](07-api-keys.md) | **Gemini API キーの取得・設定・セキュリティ** |
| 08 | [公開リポジトリ安全性監査](08-public-repo-safety.md) | **public repo に push して安全か**の検証結果 |

## まず知っておくべき 3 つの注意点

1. **`npm run dev` は `vite` ではなく `tsx server.ts` を実行する。** Express サーバーが Vite を middleware として内包しているため。([詳細](03-architecture.md))
2. **ローカルで鍵を読ませるには `.env` を使う。** `server.ts` の `dotenv.config()` は既定で `.env` を読むが、README は `.env.local` と書いており不一致がある。([詳細](02-getting-started.md))
3. **`src/components/` の 2 ファイルはデッドコード。** `ConfigPanel.tsx` / `FileUploader.tsx` はどこからも import されていない。UI は `src/App.tsx` 単一ファイルに実装されている。([詳細](06-frontend.md))
