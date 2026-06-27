# 06. フロントエンド仕様

## 概要

フロントは React 19 + Vite 6 + Tailwind CSS v4 の SPA。**インタラクティブな UI のほぼ全体が単一コンポーネント `src/App.tsx`（490 行）に実装**されています。エントリポイント `src/main.tsx` は `<App/>` を `StrictMode` で包んで描画するだけ。状態管理ライブラリ（Redux / Context / Zustand）は使わず、`useState` × 8 と `useRef` × 1 のみ。

## 画面構成（`src/App.tsx`）

ルートは全画面 flex 列（`flex flex-col h-screen`、`App.tsx:176`）。上から下へ:

1. **ヘッダー**（`App.tsx:178-190`）— 64px。左に「T」ロゴ + タイトル「TranscribeFlow」、右に「Pro Plan Active」ピル（**装飾**）とアバター枠
2. **ボディ**（`App.tsx:192`）— サイドバー + メインの flex 行
   - **サイドバー**（`App.tsx:194-233`、`hidden md:flex w-64`）— 状態をリセットする「New Project」ボタン、「Recent Recordings」一覧、「Storage Used」メーター
   - **メイン**（`App.tsx:236-474`）— 上部にアップロード/設定、下部に結果ビューア + インスペクタ
3. **フッター**（`App.tsx:478-487`）— 32px。ライブの「Status:」+ 装飾の「Cloud Sync: Connected」「Version 2.4.1」「Support Portal」

### アップロード + 設定セクション（`App.tsx:238-322`）

レスポンシブな 3 カラムグリッド:

- **ドロップゾーン**（`App.tsx:239-271`、2 カラム分）— D&D（`onDrop`）+ クリック選択（隠し `<input type="file" accept="audio/*">`）。選択後はファイル名とサイズを表示
- **設定パネル**（`App.tsx:273-321`）:
  - **Transcription Language** `<select>`: 日本語 (JP) / 英語 (US)（`App.tsx:277-285`）
  - **Speaker Diarization** トグル: `options.speakerDiarization` にバインド（`App.tsx:287-305`）
  - **Start Transcription** ボタン: ファイル未選択や処理中は無効化、処理中はスピナー表示（`App.tsx:307-320`）

### 結果ビューア + インスペクタ（`App.tsx:325-473`）

- **結果ビューア**（`App.tsx:326-397`）— ファイル名 + ステータスチップ（UPLOADING n% / PROCESSING WITH GEMINI / COMPLETED / ERROR）、「Download .md」「Copy to Clipboard」ボタン。本文はエラーボックス / スピナー+進捗 / 空状態ヒント / `<ReactMarkdown>` を条件分岐表示
- **インスペクタパネル**（`App.tsx:400-472`、`hidden lg:block w-80`、「Export Settings」）:
  - **Style Format** ラジオ（`App.tsx:404-433`）: Summary + Transcript / Blog Post Draft / Transcript Only / Social Media Promo
  - **Identify Speakers** テキスト入力 → `options.guests`（`App.tsx:435-448`）
  - **Custom Context** テキストエリア → `options.context`（`App.tsx:450-459`）
  - 結果がある時のみ表示される文字数カード（`App.tsx:461-470`）

## 状態管理（すべて `App.tsx:7-21`）

| 状態 | 型 | 役割 |
|---|---|---|
| `file` | `File \| null` | 選択された音声ファイル |
| `options` | `TranscriptionOptions` | 文字起こし設定（既定: diarization=true, guests='', context='', style='transcript_summary', language='Japanese'） |
| `status` | `ProcessingStep` | ステータスチップ・ボタン無効化・フッターを駆動 |
| `progressText` | `string` | スピナー下の進捗メッセージ |
| `uploadPercent` | `number` | 0-100 のアップロード進捗 |
| `errorMsg` | `string \| null` | エラーバナー |
| `result` | `string \| null` | 返ってきた Markdown |
| `copied` | `boolean` | 「Copied」表示（2 秒でリセット） |
| `fileInputRef` | `useRef` | ファイルピッカーをプログラムから開く |

`TranscriptionOptions` と `ProcessingStep` は `src/types.ts` 定義。`ProcessingStep` には UI が使わない `'analyze'` / `'format'` が含まれ（`types.ts:19`）、`TranscriptionHistoryItem` interface（`types.ts:9-17`）も未使用です（履歴機能の名残と思われる）。

## ファイル処理

- **D&D**（`handleFileDrop`、`App.tsx:23-31`）: MIME が `audio/` で始まらないものは拒否
- **クリック選択**: 隠し input（`accept="audio/*"`）
- **250MB 上限**（`handleFileSelected`、`App.tsx:33-45`）: 超過は「File is too large...」で拒否
- **base64 チャンキング**（`startTranscription`、`App.tsx:61-153`）: `/api/upload/start` → 4MB ごとに `slice` → `readBlobAsBase64`（FileReader.readAsDataURL）→ `/api/upload/chunk` ループ → `/api/upload/process`
- **ダウンロード**（`handleDownload`、`App.tsx:162-173`）: `text/markdown` Blob を生成し `podcast-summary-<YYYY-MM-DD>.md` で保存
- **コピー**（`handleCopy`、`App.tsx:155-160`）: `navigator.clipboard.writeText`

## スタイリング

- **Tailwind v4 を `@tailwindcss/vite` プラグイン経由で利用**（`vite.config.ts:1,8`）。**`tailwind.config.*` ファイルは無い**
- **`src/index.css`**: Google Fonts（Inter / JetBrains Mono / Space Grotesk）import、`@import "tailwindcss"`、`@theme {}` でフォント変数定義、react-markdown 出力用の `.markdown-body` タイポグラフィ、webkit スクロールバー
- **`@` エイリアス**: `vite.config.ts:9-13` でプロジェクトルートに設定されているが、`src/` 内では**未使用**
- **HMR**: `DISABLE_HMR === 'true'` のとき HMR/ファイル監視を無効化（AI Studio 環境向け）

## ⚠️ デッドコード（grep で確認済み）

`src/components/` の 2 ファイルは**どこからも import されていません**（各ファイル自身の定義行しか grep に一致しない）。

| ファイル | 内容 | 状態 |
|---|---|---|
| `src/components/ConfigPanel.tsx`（197 行） | ダークテーマ・日本語の設定パネル。4 スタイルカード、5 言語セレクト、グラデーションボタン。props（`options`, `onChange`, `onStart`, `disabled`, `hasFile`）を期待 | **未使用** |
| `src/components/FileUploader.tsx`（153 行） | ダークテーマのアップローダー。HTML5 `<audio>` プレビュー、削除ボタン。props（`selectedFile`, `onFileSelect`, `disabled`）を期待 | **未使用** |

この 2 つはダークモード + 日本語ですが、現役の `App.tsx` はライトモード（slate-50）+ 英語ラベル。**以前の/別案のデザインが、`App.tsx` への直書き実装に置き換えられた残骸**と考えられます。UI を変更する際は `App.tsx` を編集してください。

## ⚠️ モック / 装飾コンテンツ（実データに非連動）

以下は**ハードコードされた装飾**で、実際のデータには連動しません。

| 要素 | 場所 |
|---|---|
| 「Pro Plan Active」バッジ | `App.tsx:184-187` |
| 「Recent Recordings」の偽エントリ（`Interview_Sarah_L.mp3`, `Weekly_Sync_Mar15.mp3`） | `App.tsx:217-222` |
| 「Storage Used 4.2 GB / 10 GB」バー（`w-[42%]` 固定） | `App.tsx:226-231` |
| フッター「Cloud Sync: Connected」「Version 2.4.1」 | `App.tsx:481,484` |

**実データ駆動**なのは: サイドバーの現在選択ファイル、ドロップゾーンの表示、ステータスチップ、進捗バー、エラーバナー、Markdown 結果、文字数カード、DL/コピー、フッターの「Status:」フィールドのみです。

## エントリ / フレームワーク

- React 19（`react`/`react-dom` `^19.0.1`）+ `StrictMode`（`src/main.tsx`）
- Markdown は `react-markdown ^10.1.0`、アイコンは `lucide-react ^0.546.0`、TypeScript `~5.8.2`
- `index.html` は `#root` をマウントし、タイトルは「Podcast Transcriber - AI 音声文字起こし & ブログ生成」（`lang` 属性は `en`）
