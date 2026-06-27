import React from "react";
import { TranscriptionOptions } from "../types";
import { Settings, Mic, HelpCircle, FileText, Check, Users, Globe, BookOpen, Share2 } from "lucide-react";

interface ConfigPanelProps {
  options: TranscriptionOptions;
  onChange: (updated: TranscriptionOptions) => void;
  onStart: () => void;
  disabled: boolean;
  hasFile: boolean;
}

export default function ConfigPanel({
  options,
  onChange,
  onStart,
  disabled,
  hasFile,
}: ConfigPanelProps) {
  const updateOption = <K extends keyof TranscriptionOptions>(
    key: K,
    value: TranscriptionOptions[K]
  ) => {
    onChange({
      ...options,
      [key]: value,
    });
  };

  const styleDescriptions = {
    transcript_summary: "エグゼクティブサマリー、章ごとの見出し＆重要ポイント、そして話者ごとの書き起こし本文を出力します。",
    transcript_only: "装飾や解説をそぎ落とし、純粋な対話書き起こしスクリプトのみを丁寧に書き出します。",
    blog_draft: "配信内容をベースにした読み物として面白いブログ記事を自動構成。最下部には詳細書き起こしが折りたたみ式で添付されます。",
    sns_promo: "視聴者の興味をそそるエピソードの要約に加え、XやLinkedIn、メールニュースで即座に使える告知テキスト集を作成します。",
  };

  return (
    <div className="bg-[#1e293b]/60 backdrop-blur-md border border-[#334155] rounded-2xl p-6 shadow-xl text-gray-200">
      <div className="flex items-center gap-2 mb-6 pb-4 border-b border-[#334155]">
        <Settings className="w-5 h-5 text-indigo-400" />
        <h2 className="font-display font-semibold text-lg text-white">文字起こし・生成オプション</h2>
      </div>

      <div className="space-y-6">
        {/* Style Selection */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-indigo-400" />
            アウトプットの構成スタイル
          </label>
          <div className="grid grid-cols-1 gap-2">
            {[
              { id: "transcript_summary", label: "要約 ＆ 文字起こし本文", icon: BookOpen },
              { id: "transcript_only", label: "文字起こし本文のみ", icon: Mic },
              { id: "blog_draft", label: "ブログ記事風の下書き生成", icon: FileText },
              { id: "sns_promo", label: "SNS告知プロモキット作成", icon: Share2 },
            ].map((styleItem) => {
              const Icon = styleItem.icon;
              const isSelected = options.style === styleItem.id;
              return (
                <button
                  key={styleItem.id}
                  type="button"
                  onClick={() => updateOption("style", styleItem.id as any)}
                  disabled={disabled}
                  className={`flex flex-col text-left p-3.5 rounded-xl border transition-all ${
                    isSelected
                      ? "bg-indigo-600/20 border-indigo-500 text-white shadow-md shadow-indigo-900/20"
                      : "bg-[#0f172a]/40 border-[#334155] hover:border-gray-500 text-gray-300 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium">
                    <Icon className={`w-4 h-4 ${isSelected ? "text-indigo-400" : "text-gray-400"}`} />
                    <span>{styleItem.label}</span>
                    {isSelected && <Check className="w-4 h-4 text-indigo-400 ml-auto" />}
                  </div>
                  <p className="text-xs text-gray-400 mt-1.5 leading-relaxed font-sans">
                    {styleDescriptions[styleItem.id as keyof typeof styleDescriptions]}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speaker Diarization Switch */}
        <div className="bg-[#0f172a]/50 border border-[#334155]/60 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-start gap-2.5">
              <Users className="w-5 h-5 text-indigo-400 mt-0.5" />
              <div>
                <span className="block text-sm font-medium text-white">高度な話者分離（Diarization）</span>
                <span className="block text-xs text-gray-400 leading-relaxed font-sans">
                  声色や話し声から複数の話者を識別し、発言者を分類します。
                </span>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={options.speakerDiarization}
                disabled={disabled}
                onChange={(e) => updateOption("speakerDiarization", e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          {options.speakerDiarization && (
            <div className="mt-3.5 space-y-2.5 border-t border-[#334155]/60 pt-3">
              <div>
                <label className="block text-xs text-gray-300 mb-1 font-sans">
                  出演者 / 話者の名前（任意：カンマ区切り）
                </label>
                <input
                  type="text"
                  placeholder="例: 山田太郎, 佐藤健, 鈴木アリス"
                  value={options.guests}
                  disabled={disabled}
                  onChange={(e) => updateOption("guests", e.target.value)}
                  className="w-full text-xs bg-[#090d16] border border-[#334155] rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500 font-sans transition-colors"
                />
                <span className="text-[10px] text-gray-500 mt-1 block font-sans">
                  ※ 発言した順番などに合わせてAIが自動で名前を声にマッピングします。
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Input parameters */}
        <div className="grid grid-cols-1 gap-4">
          {/* Language Selection */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-indigo-400" />
              音声の主要言語
            </label>
            <select
              value={options.language}
              disabled={disabled}
              onChange={(e) => updateOption("language", e.target.value)}
              className="w-full bg-[#0f172a]/80 border border-[#334155] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
            >
              <option value="Japanese">日本語 (Japanese)</option>
              <option value="English">英語 (English)</option>
              <option value="Auto-detect">自動検出 (Auto-detect)</option>
              <option value="Korean">韓国語 (Korean)</option>
              <option value="Chinese">中国語 (Chinese)</option>
            </select>
          </div>

          {/* Prompt/Context description */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5 flex items-center gap-1.5 font-sans">
              <HelpCircle className="w-4 h-4 text-indigo-400" />
              追加の文脈・専門用語キーワード（任意）
            </label>
            <textarea
              rows={3}
              placeholder="例: 今回は『React Server Components』や『Viteのプラグイン』等について議論しています。会社名は『アシスト社』です。"
              value={options.context}
              disabled={disabled}
              onChange={(e) => updateOption("context", e.target.value)}
              className="w-full bg-[#0f172a]/80 border border-[#334155] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-indigo-500 transition-colors resize-none leading-relaxed font-sans"
            />
            <span className="text-[10px] text-gray-500 block mt-1 leading-normal font-sans">
              ※ 事前に前提知識や固有名詞を伝えることで、誤変換や表記揺れを劇的に防ぐことができます。
            </span>
          </div>
        </div>

        {/* Execution Button */}
        <button
          type="button"
          disabled={disabled || !hasFile}
          onClick={onStart}
          className={`w-full py-4 px-6 rounded-xl font-display font-semibold transition-all flex items-center justify-center gap-2.5 shadow-lg ${
            hasFile && !disabled
              ? "bg-gradient-to-r from-indigo-600 to-indigo-500 text-white cursor-pointer hover:from-indigo-500 hover:to-indigo-400 hover:scale-[1.01] active:scale-[0.99] shadow-indigo-900/30"
              : "bg-gray-800 border border-gray-700 text-gray-500 cursor-not-allowed"
          }`}
        >
          <Mic className="w-5 h-5" />
          <span>AI文字起こし ＆ 生成を開始</span>
        </button>

        {!hasFile && (
          <p className="text-center text-xs text-indigo-400 font-sans">
            ※ 変換を開始するには、音声ファイルをアップロードしてください。
          </p>
        )}
      </div>
    </div>
  );
}
