# 08. 公開リポジトリ安全性監査

**質問: このリポジトリを public な GitHub リポジトリに push して安全か？**

## 結論

> ## ✅ 安全。ただし push 前に 1 つだけ確認すること。

**機密情報（API キー・トークン・認証情報・個人情報）はリポジトリ内に一切見つかりませんでした。**
唯一の必須アクションは「まだ git リポジトリになっていないので、既存の `.gitignore` がある状態で正しく `git init` する」ことだけです。

この結論は、独立した**3 つの敵対的レビュー**（secrets-and-keys / pii-and-history / config-and-urls の各観点）で検証し、**全員がブロッカー 0 件**で一致しました。

| 検証観点 | ブロッカー検出 |
|---|---|
| secrets-and-keys（鍵・トークン） | なし |
| pii-and-history（個人情報・履歴） | なし |
| config-and-urls（設定・URL） | なし（AI Studio app URL の指摘は low、ブロッカーではない） |

## 監査の根拠

### 1. 実在する機密情報: ゼロ

正規表現スキャン（`api_key|secret|token|password|bearer|private_key|AIza|sk-|ghp_|AKIA|-----BEGIN` 等）の一致は、すべて以下のいずれかでした:

- 環境変数**名**の参照（`GEMINI_API_KEY`）— `README.md`, `CLAUDE.md`, `server.ts`
- `.env.example` の**プレースホルダ行**

`node_modules` / `package-lock.json` を除き、実際の `AIza...` / `sk-...` / `ghp_...` / PEM 秘密鍵 / 高エントロピーな認証文字列は**どこにも存在しません**。`package-lock.json` も `registry.npmjs.org` のみを解決し、埋め込み認証トークンや private registry はありません。

### 2. プレースホルダ（安全・コミット対象でよい）

| ファイル | 行 | 値 |
|---|---|---|
| `.env.example` | 4 | `GEMINI_API_KEY="MY_GEMINI_API_KEY"` |
| `.env.example` | 9 | `APP_URL="MY_APP_URL"` |

### 3. ディスク上の env ファイル

- `.env.example` — 存在（プレースホルダのみ。コミット対象として正しい）
- `.env` / `.env.local` — **存在しない**（`ls` で確認済み）

### 4. `.gitignore` は正しい

```
.env*
!.env.example
```

これにより、あらゆる実 env ファイル（`.env`, `.env.local`, …）は無視され、安全なテンプレート `.env.example` だけが残ります。✅

### 5. git 履歴のリスク: なし

このディレクトリは**まだ git リポジトリではありません**（`git rev-parse` が `fatal: not a git repository` を返す）。コミット履歴が無いため、「過去にコミットして消した秘密」が残っているリスクは**そもそも存在しません**。`.gitignore` は最初のコミットからクリーンに効きます。

### 6. キーの取り扱いは適切

`server.ts` は `GEMINI_API_KEY` を `process.env` からのみ読み（14, 89 行）、`getAiClient()` でサーバー側だけで使用。クライアントは `/api/*` を叩くだけで、キーはブラウザに出ません。

### 7. 個人情報（PII）: なし

`3sunny` / `komatsu` / `yukiko` / メールアドレス等の grep は全ファイルで**ヒットなし**。UI 内の人名らしき文字列（`Interview_Sarah_L.mp3`, `Weekly_Sync_Mar15.mp3`、`ConfigPanel.tsx` の `山田太郎` 等）はすべて**装飾用のモックデータ**であり、実在の個人情報ではありません。

### 8. 注意すべき非機密項目（任意対応）

| 項目 | 場所 | 重大度 | 内容 |
|---|---|---|---|
| AI Studio アプリ URL | `README.md:9` | low | `https://ai.studio/apps/39dca88e-...`。**認証情報ではない**が、この公開リポジトリをあなたの AI Studio プロジェクトに紐付ける。気になるなら削除可。アプリへのアクセスは Google アカウント認証でゲートされており、この ID 単体ではアクセスや悪用はできない |
| バナー画像 URL | `README.md:2` | info | Google ホストの公開画像 |
| Google Fonts import | `src/index.css:1` | info | 公開 CDN |
| ポート/ホスト | `server.ts:70,435` | info | `3000` / `0.0.0.0` ハードコード（設定であって機密ではない） |

## push 前のチェックリスト

```bash
cd /Users/yukikoma/work/podcast-transcriber

# 1. 既存の .gitignore がある状態で初期化（順序が重要）
git init

# 2. ステージ前に .env / .env.local が出てこないことを確認
git status            # → .env や .env.local が一覧に無いこと（.env.example はあってよい）

# 3. ステージ
git add .

# 4. 追跡対象に余計なものが無いか最終確認
git ls-files          # → node_modules/ や dist/、.env* が含まれていないこと

# 5. 問題なければコミット & push
git commit -m "Initial commit"
# git remote add origin <your-public-repo-url>
# git push -u origin main
```

## 推奨アクション（任意・ブロッカーではない）

- **任意**: 公開時に AI Studio アプリ URL（`README.md:9`）を残すか削除するか判断する（プロジェクトの存在を公にしたくなければ削除）
- **任意（ハードニング）**: `server.ts` のポート `3000` / host `0.0.0.0` を環境変数化するとデプロイ柔軟性が上がる（セキュリティ問題ではなく設定上の好み）
- **運用ルール**: 実 Gemini キーは常にローカルの `.env`（または AI Studio Secrets）にのみ置き、決してコミットしない。万一 `AIza...` が追跡ファイルに入ったら即ローテーション

## 一言まとめ

機密漏洩リスクは検出されませんでした。**既存の `.gitignore` を効かせた状態で `git init` し、`git status` に `.env` 系が出ないことを確認すれば、public repo に push して問題ありません。**
