# 02. 起動ガイド（起動に必要なもの）

このアプリをローカルで動かすために必要なものと手順をまとめます。

## 必要なもの（前提）

| 必要なもの | 詳細 |
|---|---|
| **Node.js** | `package.json` に `engines` 指定や `.nvmrc` は無く、バージョンは固定されていない。`@types/node` が `^22` のため **Node 20 以上（推奨 22 または 24）** が無難。動作確認は Node 24.4.1 / npm 11.5.2 で実施済み |
| **npm** | 依存インストールとスクリプト実行に使用。`package-lock.json` があるので `npm ci` も可 |
| **インターネット接続** | 文字起こしは Google の Gemini API が実行するため、ネット接続が必須 |
| **Gemini API キー** | `GEMINI_API_KEY` が必須。未設定だと文字起こし呼び出し時に例外（`server.ts:14-17`）。取得方法は [07. API キー解説](07-api-keys.md) |

> サーバー自体は API キーが無くても起動しますが、文字起こしを実行した瞬間に
> `"GEMINI_API_KEY is not defined..."` というエラーになります。

## コマンド一覧（`package.json`）

| スクリプト | 実体 | 説明 |
|---|---|---|
| `npm run dev` | `tsx server.ts` | **Express サーバー**を起動（Vite を middleware として内包）。`vite` 単体ではない。`http://0.0.0.0:3000` で待ち受け |
| `npm run build` | `vite build && esbuild server.ts ... --outfile=dist/server.cjs` | クライアントを `dist/` にビルドし、サーバーを `dist/server.cjs` にバンドル |
| `npm start` | `node dist/server.cjs` | 本番起動。**`NODE_ENV=production` が必須**（未設定だと Vite dev middleware を起動しようとする） |
| `npm run lint` | `tsc --noEmit` | 型チェックのみ。**唯一の静的チェック**（ESLint は無い） |
| `npm run clean` | `rm -rf dist server.js` | ビルド成果物の削除 |

> **テストは無し。** テストランナー（jest / vitest / mocha）も `test` スクリプトも存在しません。
> 変更の確認は `npm run dev` で実際に動かして行います。

## ローカル開発の手順

```bash
# 1. 依存をインストール
npm install

# 2. 環境変数ファイルを用意（重要: .env.local ではなく .env を使う。下記「落とし穴」参照）
cp .env.example .env
# .env を編集し、GEMINI_API_KEY を実際のキー（AIza... で始まる）に書き換える

# 3. 起動
npm run dev
# → http://localhost:3000 （0.0.0.0:3000 にバインド）
```

## 本番ビルド & 起動

```bash
npm run build
NODE_ENV=production node dist/server.cjs
# または: NODE_ENV=production npm start
```

## ⚠️ 落とし穴: `.env` か `.env.local` か

ここが**最もハマりやすいポイント**です。

- `README.md:18` と `CLAUDE.md` は「`GEMINI_API_KEY` を **`.env.local`** に設定」と書いている
- しかし `server.ts:8` は `dotenv.config()` を**パス無し**で呼んでおり、dotenv（v17 系）は既定で **`.env`** を読む。`.env.local` は自動では読まれない

つまり、README どおりに `.env.local` だけを作るとローカルではキーが読み込まれず、文字起こしが失敗します。

**回避策（いずれか）:**
- ローカル用に **`.env` を作成**してそこにキーを書く（最も簡単）
- もしくはシェルで `export GEMINI_API_KEY=...` してから `npm run dev`
- もしくは `server.ts` を `dotenv.config({ path: '.env.local' })` に変更する

> 補足: 本来の実行環境である **AI Studio では、プラットフォームが Secrets パネルの値を実行時に環境変数として注入**するため、この問題は表面化しません（`.env.example` のコメント参照）。`.env` 経由の読み込みはローカル開発時の話です。

## 環境変数の一覧

| 変数 | 必須 | 用途 | 根拠 |
|---|---|---|---|
| `GEMINI_API_KEY` | **必須** | Gemini API 認証。サーバー側のみで使用、ブラウザには出ない | `.env.example:4`, `server.ts:14` |
| `APP_URL` | 任意 | AI Studio が注入するホスティング URL。**`server.ts` 内では未参照**なのでローカルでは省略可 | `.env.example:9` |
| `DISABLE_HMR` | 任意 | `"true"` で Vite の HMR とファイル監視を無効化（AI Studio 環境向け）。ローカルでは未設定でよい | `vite.config.ts:17,19` |
| `NODE_ENV` | 本番で必須 | `production` のとき `dist/` を静的配信。dev では未設定（Vite middleware を起動） | `server.ts:421` |

## ポート / ホスト

`PORT = 3000`（`server.ts:70`）と host `0.0.0.0`（`server.ts:435`）は**ハードコード**されており、環境変数では変更できません。別ポートで動かしたい場合はコード変更が必要です。

## サイズ制限

| 制限 | 値 | 根拠 |
|---|---|---|
| Express ボディ上限 | 15MB（JSON / urlencoded 共通） | `server.ts:73-74` |
| クライアント側ファイル上限 | 250MB | `src/App.tsx:34` |
| チャンクサイズ | 4MB / チャンク（base64 化して送信） | `src/App.tsx:84` |

4MB のバイナリは base64 化すると約 5.3MB になりますが、15MB の Express 上限には十分収まります。
