# 01. プロジェクト概要

## このアプリは何をするのか

Podcast Transcriber は、**ポッドキャストや会話音声をアップロードすると、AI が文字起こし・整形して Markdown を返す** Web アプリケーションです。
UI 上の表示名は **TranscribeFlow**。Google AI Studio（`https://ai.studio`）で生成されたアプリがベースになっています（`metadata.json`、`README.md`）。

ユーザーは音声ファイルをドラッグ＆ドロップし、言語・話者分離・出力スタイルなどを選んで「Start Transcription」を押すだけ。サーバーが Google の **Gemini API** に音声を渡し、整形済みの Markdown が返ってきて画面に表示され、コピー / `.md` ダウンロードできます。

## 主な機能

| 機能 | 説明 | 根拠 |
|---|---|---|
| 音声アップロード | ドラッグ＆ドロップ / クリック選択。最大 **250MB**、`audio/*` のみ | `src/App.tsx:26,34` |
| チャンクアップロード | ファイルを **4MB ずつ** 分割して送信（大きいファイル対応） | `src/App.tsx:84` |
| 文字起こし | Gemini が音声を文字に起こし、フィラー語を除去して整形 | `server.ts:194-201` |
| 話者分離（diarization） | ON/OFF 切替。`**[話者 A]**` のように話者をタグ付け | `server.ts:206` |
| ゲスト名指定 | カンマ区切りで話者名を渡し、AI が声と名前を対応付け | `src/App.tsx:440-447` |
| 文脈・専門用語の指定 | 固有名詞や専門用語を渡して精度を上げる | `src/App.tsx:452-458` |
| 4 つの出力スタイル | 要約+本文 / ブログ下書き / 本文のみ / SNS プロモ | `server.ts:204-234` |
| 言語選択 | 日本語 / 英語（UI 上） | `src/App.tsx:283-284` |
| 結果の表示・出力 | Markdown プレビュー、クリップボードコピー、`.md` ダウンロード | `src/App.tsx:155-173` |

## 技術スタック

| レイヤ | 採用技術 | バージョン |
|---|---|---|
| フロントエンド | React + TypeScript | React `19.0.1` |
| ビルド / Dev サーバー | Vite | `6.2.3` |
| スタイリング | Tailwind CSS v4（`@tailwindcss/vite` プラグイン経由） | `4.1.14` |
| Markdown 描画 | react-markdown | `10.1.0` |
| アイコン | lucide-react | `0.546.0` |
| アニメーション | motion（Framer Motion 後継） | `12.23.24` |
| バックエンド | Express | `4.21.2` |
| AI SDK | @google/genai（Gemini） | `2.4.0` |
| Dev 実行 | tsx（`server.ts` を直接実行） | `4.21.0` |
| 本番バンドル | esbuild | `0.25.0` |
| 環境変数 | dotenv | `17.2.3` |

## 全体像

```
ユーザー（ブラウザ）
   │  音声ファイル + オプション
   ▼
React UI (src/App.tsx)  ──4MBチャンク──▶  Express API (server.ts, :3000)
                                              │  音声ファイルを Gemini File API へ
                                              ▼
                                         Gemini API（gemini-3.5-flash）
                                              │  整形済み Markdown
                                              ▼
                                         Express → React → 画面表示 / DL
```

- フロントとバックは**同一の Node プロセス**（`server.ts`）で動作します。詳細は [03. アーキテクチャ](03-architecture.md)。
- `GEMINI_API_KEY` は**サーバー側だけ**で使われ、ブラウザには一切渡りません。詳細は [07. API キー解説](07-api-keys.md)。

## このリポジトリで気をつける点（既知の事実）

- **デッドコード**: `src/components/ConfigPanel.tsx` と `src/components/FileUploader.tsx` はどこからも import されていません（UI は `App.tsx` に直書き）。
- **未使用エンドポイント**: `POST /api/transcribe`（インライン base64 のレガシー経路）はフロントから呼ばれません。
- **モック UI**: ヘッダーの「Pro Plan Active」、サイドバーの「Recent Recordings」一覧、「Storage Used 4.2 GB」バー、フッターの「Version 2.4.1」「Cloud Sync: Connected」はすべて**ハードコードされた装飾**で、実データに連動しません。
- **テスト無し**: テストフレームワークは導入されていません（`npm run lint` の `tsc --noEmit` が唯一の静的チェック）。

これらは「動作上の欠陥」ではなく、AI Studio で生成されたテンプレート由来の残骸・デモ用要素です。詳細は [06. フロントエンド仕様](06-frontend.md)。
