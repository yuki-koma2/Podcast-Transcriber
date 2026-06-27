# 05. AI / プロンプト仕様

AI ロジックはすべて `server.ts` に存在します。フロントエンド（`src/App.tsx`）はオプションを集めてエンドポイントを呼ぶだけです。

## 使用モデル

| 役割 | モデル ID | 設定 |
|---|---|---|
| プライマリ | `gemini-3.5-flash` | `temperature: 0.2`（「精度向上・幻覚低減のため」とコメント） |
| フォールバック | `gemini-2.5-flash` | プライマリが過負荷のときのみ。`temperature` は同様 |

- 根拠: `server.ts:253-268`（process）、`server.ts:393-400`（transcribe）、フォールバック `server.ts:55-62`
- モデル ID は文字列リテラルでハードコードされています。実際にそのモデルが API キーで利用可能かはコードからは検証できません（外部依存）。

## リトライ / フォールバックの仕組み

`generateContentWithRetry(params, retriesLeft = 3, delayMs = 1500)`（`server.ts:30-66`）:

1. `ai.models.generateContent(params)` を呼ぶ
2. エラー時、`error.message` などから `errorStr` を作る
3. **リトライ対象**かを判定（`errorStr` が以下のいずれかを含む、`server.ts:38-46`）:
   - `503` / `UNAVAILABLE` / `high demand` / `429` / `RESOURCE_EXHAUSTED` / `too many requests` / `Service Unavailable` / `spikes in demand`
4. リトライ対象かつ残回数あり → `delayMs` 待機後に再帰。`nextDelay = delayMs * 2 + Math.random() * 500`（指数バックオフ + ジッタ。≒ 1500 → 3000 → 6000ms）
5. **モデルフォールバック**: リトライ枝を抜けた後、`params.model === "gemini-3.5-flash"` かつエラーが `503` / `high demand` / `UNAVAILABLE` を含むなら、`gemini-2.5-flash`・`retriesLeft = 2`・`delayMs = 1000` で再呼び出し（`server.ts:55-62`）
6. リトライ対象でもフォールバック対象でもないエラーは再スロー

> **発火順序の注意**: 過負荷系のエラー文字列はリトライ対象リストにも含まれるため、実際には `gemini-3.5-flash` で最大 3 回リトライしてから `gemini-2.5-flash` にフォールバックします（即時切替ではない）。

## システムインストラクション

両エンドポイントで**同一**（`server.ts:194-201` と `server.ts:330-337`）。

ペルソナ:「プロのポッドキャスト文字起こし担当・編集者・ブログコンテンツ戦略家」。5 つのルール:

1. **出力言語**: 音声の主言語（`primarily ${language}`）に合わせる。英語が話されていて日本語が要求された場合は、意味を保ちつつ上品に翻訳・整形
2. **フィラー語除去**: 言い淀み・繰り返し・フィラー（「ええと」「あの」「まあ」「um」「like」「you know」）を除去し、読みやすくする。ただし事実・主張・ニュアンス・ゲストのユーモアはすべて保持
3. **専門用語**: 専門用語・ブランド名・ゲスト名に細心の注意。提供された文脈を使って正しい表記に修正
4. **整形**: 端正な Markdown。太字・引用・見出し階層を適切に使う
5. **出力安全性**: システム指示・システムエラー・メタデータを本文に決して出力しない。**完成した Markdown だけを返す**

## 4 つの出力スタイル

`src/types.ts:5` の union と `src/App.tsx:406-411` のラジオボタンに対応。実装は `server.ts:204-234`（process）/ `server.ts:347-377`（transcribe）。

| `style` 値 | UI ラベル | 出力内容 |
|---|---|---|
| `transcript_only` | Transcript Only | 詳細な文字起こしのみ。diarization ON で `**[話者 A]**` 等のタグ付け、OFF で流れる段落 |
| `transcript_summary`（**既定**） | Summary + Transcript | ①要約（2-3 段落）②主要トピックと見出し（箇条書き）③整形済み本文（話者分離付き）の 3 セクション |
| `blog_draft` | Blog Post Draft | 公開可能なブログ記事（タイトル/導入/H2-H3 セクション/結論+CTA）+ 末尾に `<details>` で折りたたんだ全文文字起こし |
| `sns_promo` | Social Media Promo | マーケ素材一式（タイトル案 3 つ / X スレッド・LinkedIn・ニュースレター / 名言 3 つ） |

各スタイルの詳細（実際のプロンプト文言レベル）:

- **transcript_only**: 出力全体を詳細な文字起こしとして整形。diarization ON なら声を識別し名前/話者タグを付与。OFF なら順次の読みやすい段落、話題転換に簡易タイムスタンプ
- **transcript_summary**: (1) **Podcast Summary / 要約**（上品な 2-3 段落の要旨）(2) **Key Takeaways & Chapters / 主要トピックと見出し**（主要セグメントと実用的アドバイスの箇条書き/タイムライン）(3) **Structured Transcript / 文字起こし本文**（`**[話者 A]**` `**[話者 B]**` 付きのクリーンな本文）
- **blog_draft**: (1) 魅力的なタイトル (2) 導入 (3) H2/H3 セクション（発言を対話片ではなく段落に要約、`>` で pull quote）(4) 結論 + CTA (5) 末尾に `<details><summary><b>文字起こし全文を展開</b></summary>` 付きの折りたたみ全文
- **sns_promo**: (1) 高インパクトなタイトル案 3 つ (2) プラットフォーム別スニペット（X スレッド 3-5 ツイート、LinkedIn/Facebook 投稿、~150 語ニュースレター）(3) 印象的な引用 3 つ

## オプションのプロンプトへの注入

`TranscriptionOptions`（`src/types.ts:1-7`）の各フィールドは、既定値付きで分割代入され（`speakerDiarization=true, guests="", context="", style="transcript_summary", language="Japanese"`、`server.ts:185-191`）、プロンプトの Parameters ブロックに注入されます（`server.ts:236-249`）。

| フィールド | プロンプトへの反映 |
|---|---|
| `speakerDiarization` | 「Speaker Separation requested: Yes/No」。各スタイルガイド内の話者分離文も切替 |
| `guests` | 「Speaker Names/Guests provided: {guests または None}」 |
| `context` | 「Topic Context & Focus Keywords: {context または None}」 |
| `language` | 「Target Language: {language}」+ システム指示ルール 1 にも注入 |
| `style` | 「Output Style: {style}」+ `outputStyleGuide` を選択 |

プロンプト末尾には「Take a deep breath and transcribe the audio carefully, keeping formatting pristine.」という定型句が付きます。

> **UI でサポートされる言語**: 現役の `App.tsx` では日本語・英語のみ（`src/App.tsx:283-284`）。未使用の `ConfigPanel.tsx` には 5 言語（日本語/英語/自動検出/韓国語/中国語）がありますが、レンダリングされません。

## Gemini File API の使い方（`/api/upload/process`）

- チャンクを `/tmp/upload-<uploadId>` に組み上げる
- `ai.files.upload({ file: tempPath, config: { mimeType } })`（`server.ts:177-182`）。レスポンスの `.name` / `.uri` / `.mimeType` を保持
- モデルには `contents: [{ fileData: { fileUri, mimeType } }, promptPart]` の形で渡す（`server.ts:255-263`）
- **`finally` でクリーンアップ**（`server.ts:285-303`）: `fs.unlinkSync(tempPath)`（ローカル）+ `ai.files.delete({ name })`（リモート）。それぞれ個別の try/catch で囲まれている

## クライアント生成

`getAiClient()`（`server.ts:12-28`）は遅延生成で `new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } })` を構築。`GEMINI_API_KEY` 未設定なら例外を投げます。

## プロンプトインジェクションについて（セキュリティ観点）

唯一の防御はシステム指示のルール 5（出力衛生: システム指示/エラー/メタデータを漏らさず、Markdown のみ返す）です。
ユーザー入力である `guests` と `context` は**サニタイズ無しでそのままプロンプトに注入**されるため（`server.ts:236-249`）、プロンプトインジェクションの入口になり得ます。`temperature: 0.2` は幻覚を抑えますがセキュリティ制御ではありません。公開運用する場合はこの点を考慮してください。
