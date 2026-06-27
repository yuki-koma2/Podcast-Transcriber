import React, { useRef, useState } from "react";
import { Upload, FileAudio, Trash2, Sliders, Volume2, Headphones } from "lucide-react";

interface FileUploaderProps {
  selectedFile: File | null;
  onFileSelect: (file: File | null) => void;
  disabled: boolean;
}

export default function FileUploader({
  selectedFile,
  onFileSelect,
  disabled,
}: FileUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragActive, setIsDragActive] = useState(false);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith("audio/") || file.name.endsWith(".mp3") || file.name.endsWith(".wav") || file.name.endsWith(".m4a") || file.name.endsWith(".ogg")) {
        onFileSelect(file);
      } else {
        alert("音声ファイル（mp3, wav, m4a, oggなど）を選択してください。");
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onFileSelect(e.target.files[0]);
    }
  };

  const triggerFileInput = () => {
    if (disabled) return;
    fileInputRef.current?.click();
  };

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const dm = 2;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  return (
    <div className="bg-[#1e293b]/60 backdrop-blur-md border border-[#334155] rounded-2xl p-6 shadow-xl text-gray-200">
      <div className="flex items-center gap-2 mb-4 pb-4 border-b border-[#334155]">
        <Headphones className="w-5 h-5 text-indigo-400" />
        <h2 className="font-display font-semibold text-lg text-white">音声ファイルの入力</h2>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg"
       disabled={disabled}
        className="hidden"
        onChange={handleChange}
      />

      {!selectedFile ? (
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={triggerFileInput}
          className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-8 text-center transition-all duration-200 ${
            disabled
              ? "border-gray-800 bg-gray-950/20 cursor-not-allowed text-gray-650"
              : isDragActive
              ? "border-indigo-500 bg-indigo-500/10 cursor-pointer text-indigo-200"
              : "border-[#334155] hover:border-[#475569] bg-[#0f172a]/40 cursor-pointer text-gray-400 hover:text-gray-300"
          }`}
        >
          <div className="w-14 h-14 rounded-full bg-slate-800/80 flex items-center justify-center mb-4 text-indigo-400 group-hover:scale-110 transition-transform">
            <Upload className="w-6 h-6" />
          </div>
          <p className="font-medium text-white mb-1.5 font-sans">
            ここに音声ファイルをドラッグ＆ドロップ
          </p>
          <p className="text-xs text-slate-400 mb-3 font-sans">
            またはクリックしてファイルを選択
          </p>
          <div className="inline-flex items-center gap-1.5 bg-[#1e293b]/50 px-3 py-1.5 rounded-full border border-[#334155]/60 text-[10px] text-gray-400 font-mono">
            <span>対応フォーマット: MP3, WAV, M4A, OGG</span>
          </div>
        </div>
      ) : (
        <div className="bg-[#0f172a]/60 border border-[#334155] rounded-xl p-4.5 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-full bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
              <FileAudio className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-white text-sm truncate" title={selectedFile.name}>
                {selectedFile.name}
              </p>
              <div className="flex items-center gap-2 mt-1 text-xs text-gray-400">
                <span className="font-mono">{formatBytes(selectedFile.size)}</span>
                <span>•</span>
                <span className="capitalize">{selectedFile.name.split(".").pop() || "Audio"}</span>
              </div>
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={() => onFileSelect(null)}
                className="text-gray-500 hover:text-rose-400 p-2 rounded-lg hover:bg-rose-500/10 transition-colors"
                title="ファイルを削除"
              >
                <Trash2 className="w-4.5 h-4.5" />
              </button>
            )}
          </div>

          {/* HTML5 Audio Player Preview */}
          <div className="bg-[#070a13] rounded-lg p-3 border border-[#334155]/40">
            <div className="flex items-center gap-2 mb-2">
              <Volume2 className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-semibold text-gray-300 font-sans">オーディオプレイヤー</span>
            </div>
            <audio
              src={URL.createObjectURL(selectedFile)}
              controls
              className="w-full h-8 outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
