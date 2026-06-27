export interface TranscriptionOptions {
  speakerDiarization: boolean;
  guests: string;
  context: string;
  style: "transcript_only" | "transcript_summary" | "blog_draft" | "sns_promo";
  language: string;
}

export interface TranscriptionHistoryItem {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  createdAt: string;
  markdown: string;
  options: TranscriptionOptions;
}

export type ProcessingStep = "idle" | "upload" | "analyze" | "gemini" | "format" | "complete" | "error";
