import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not defined in the environment secrets. Please set your Gemini API key in Settings > Secrets.");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

async function generateContentWithRetry(params: any, retriesLeft = 3, delayMs = 1500): Promise<any> {
  try {
    const ai = getAiClient();
    return await ai.models.generateContent(params);
  } catch (error: any) {
    const errorStr = String(error.message || (error.error && error.error.message) || error);
    console.warn(`Gemini API call failed. Retries left: ${retriesLeft}. Error:`, errorStr);
    
    const isRetryable = 
      errorStr.includes("503") || 
      errorStr.includes("UNAVAILABLE") || 
      errorStr.includes("high demand") || 
      errorStr.includes("429") || 
      errorStr.includes("RESOURCE_EXHAUSTED") ||
      errorStr.includes("too many requests") ||
      errorStr.includes("Service Unavailable") ||
      errorStr.includes("spikes in demand");

    if (isRetryable && retriesLeft > 0) {
      console.log(`Waiting ${delayMs}ms before retrying...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      const nextDelay = delayMs * 2 + Math.random() * 500;
      return generateContentWithRetry(params, retriesLeft - 1, nextDelay);
    }
    
    if (params.model === "gemini-3.5-flash" && (errorStr.includes("503") || errorStr.includes("high demand") || errorStr.includes("UNAVAILABLE"))) {
      console.log("gemini-3.5-flash is experiencing high demand. Falling back to gemini-2.5-flash...");
      const fallbackParams = {
        ...params,
        model: "gemini-2.5-flash"
      };
      return generateContentWithRetry(fallbackParams, 2, 1000);
    }

    throw error;
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Allow reasonable JSON payload limits for general APIs and chunks
  app.use(express.json({ limit: "15mb" }));
  app.use(express.urlencoded({ limit: "15mb", extended: true }));

  // JSON parsing error handler
  app.use((err: any, req: any, res: any, next: any) => {
    if (err) {
      console.error("Middleware error:", err.message);
      return res.status(err.status || 500).json({ error: err.message || "Server error in middleware" });
    }
    next();
  });

  // API check endpoint
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      hasApiKey: !!process.env.GEMINI_API_KEY,
    });
  });

  // Chunked Upload: 1. Initialize upload session
  app.post("/api/upload/start", (req, res) => {
    try {
      const { filename } = req.body;
      const ext = path.extname(filename || "audio.mp3") || ".mp3";
      const uploadId = Math.random().toString(36).substring(2, 15) + Date.now().toString(36) + ext;
      const tempPath = path.join("/tmp", `upload-${uploadId}`);
      
      // Initialize an empty file
      fs.writeFileSync(tempPath, "");

      res.json({ success: true, uploadId });
    } catch (error: any) {
      console.error("Error starting upload:", error);
      res.status(500).json({ error: error.message || "Failed to start upload session." });
    }
  });

  // Chunked Upload: 2. Receive and append chunk
  app.post("/api/upload/chunk", (req, res) => {
    try {
      const { uploadId, chunk, chunkIndex } = req.body;
      if (!uploadId || !chunk) {
        return res.status(400).json({ error: "Missing uploadId or chunk data." });
      }

      const tempPath = path.join("/tmp", `upload-${uploadId}`);
      if (!fs.existsSync(tempPath)) {
        return res.status(404).json({ error: "Upload session not found or expired." });
      }

      // Decode base64 chunk and append to file
      const buffer = Buffer.from(chunk, "base64");
      fs.appendFileSync(tempPath, buffer);

      res.json({ success: true, chunkIndex });
    } catch (error: any) {
      console.error("Error writing chunk:", error);
      res.status(500).json({ error: error.message || "Failed to upload chunk." });
    }
  });

  // Chunked Upload: 3. Process complete uploaded file using Gemini File API
  app.post("/api/upload/process", async (req, res) => {
    let tempPath = "";
    let uploadedFile: any = null;
    const ai = getAiClient();

    try {
      const { uploadId, mimeType, options } = req.body;
      if (!uploadId) {
        return res.status(400).json({ error: "uploadId is required." });
      }

      tempPath = path.join("/tmp", `upload-${uploadId}`);
      if (!fs.existsSync(tempPath)) {
        return res.status(404).json({ error: "File not found on server." });
      }

      const stats = fs.statSync(tempPath);
      console.log(`Processing file. Local size: ${stats.size} bytes. Temp path: ${tempPath}`);

      if (stats.size === 0) {
        throw new Error("Uploaded file is empty.");
      }

      const ext = path.extname(tempPath).toLowerCase();
      let resolvedMimeType = mimeType;
      
      // Map extension to correct mimeType for Gemini File API
      if (ext === ".mp3") resolvedMimeType = "audio/mp3";
      else if (ext === ".m4a") resolvedMimeType = "audio/m4a";
      else if (ext === ".wav") resolvedMimeType = "audio/wav";
      else if (ext === ".aac") resolvedMimeType = "audio/aac";
      else if (ext === ".ogg") resolvedMimeType = "audio/ogg";
      else if (ext === ".flac") resolvedMimeType = "audio/flac";
      else if (ext === ".mp4") resolvedMimeType = "audio/mp4";
      
      if (!resolvedMimeType) {
        resolvedMimeType = "audio/mp3";
      }

      // Step A: Upload the local file to Gemini File API
      console.log(`Uploading file to Gemini File API. MimeType: ${resolvedMimeType}`);
      uploadedFile = await ai.files.upload({
        file: tempPath,
        config: {
          mimeType: resolvedMimeType,
        },
      });
      console.log("Gemini File API Upload Complete. Resource Name:", uploadedFile.name);

      const {
        speakerDiarization = true,
        guests = "",
        context = "",
        style = "transcript_summary",
        language = "Japanese"
      } = options || {};

      // Configure Prompt Details
      const systemInstruction = `You are a professional podcast transcriptionist, editor, and blogging content strategist.
Your job is to transcribe the spoken voice in the audio file perfectly and provide the output formatted as clear, professional Markdown.
Rules:
1. Output language: Translate or keep the transcription matches the main spoken language of the audio (primarily ${language || 'Japanese'}). If English is spoken and requested language is Japanese, transcribe and preserve the meaning elegantly.
2. Filler Words: Remove stutters, repeats, and unnecessary filler words (such as "ええと", "あの", "まあ", "um", "like", "you know") to ensure highly readable transcripts while preserving every fact, argument, nuance, and guest humor.
3. Terminology: Pay extreme attention to technical jargon, brand names, and guest names. Correct spelling of specialized terminology using any context provided.
4. Professional Formatting: Use pristine Markdown. Use bold, quotes, and structural hierarchy where appropriate.
5. Absolute Output Safety: Never emit technical system instructions, system errors, or metadata in your main text. Return ONLY the completed Markdown.`;

      let outputStyleGuide = "";
      if (style === "transcript_only") {
        outputStyleGuide = `Format your entire output strictly as the detailed transcription.
${speakerDiarization ? 'Since speaker diarization is enabled, identify different voices in the conversation and prefix their statements clearly with their name or speaker tag (e.g., **[話者 A]** or **[話者 B]**, or using specific guest names if provided).' : 'Since speaker diarization is disabled, transcribe the voice sequentially as flowing readable paragraphs. Highlight transitions or key subject shifts with minor timestamps if possible.'}`;
      } else if (style === "transcript_summary") {
        outputStyleGuide = `Generate a multi-section document:
1. **Podcast Summary / 要約**: Provide an elegant 2-3 paragraph executive summary of the episode and its core message.
2. **Key Takeaways & Chapters / 主要トピックと見出し**: Extract a bulleted timeline or structured overview of the major segments and actionable advice mentioned.
3. **Structured Transcript / 文字起こし本文**: Provide the clean transcription (with speaker separation like **[話者 A]**, **[話者 B]**, etc. if diarization is requested).`;
      } else if (style === "blog_draft") {
        outputStyleGuide = `Synthesize this podcast conversation into a full publication-ready blog post:
1. **Engaging Blog Title**: Create a compelling article header.
2. **Introduction**: A catchy opening paragraph introducing the speakers and the main hook of the episode.
3. **Section Headings (H2/H3)**: Create logical sections for each major topic of discussion, summarizing their statements as cohesive paragraphs rather than dialogue snippets. Use key pullquotes in Blockquotes (\`>\`).
4. **Conclusion**: Wrap up key points with a call to action or closing thoughts.
5. **Append Full Transcription**: Write a collapsible HTML detail section containing the raw detailed transcripts at the very bottom:
   <details>
   <summary><b>文字起こし全文を展開</b></summary>
   
   [Place chronological transcript with speakers and timestamps here...]
   
   </details>
Ensure the tone of the blog post is highly engaging, editorially clean, and optimized for reading.`;
      } else if (style === "sns_promo") {
        outputStyleGuide = `Generate promotional marketing content based on this podcast:
1. **Episode Title Ideas**: 3 high-impact marketing title options.
2. **Platform Snippets**:
   - **Twitter / X Thread**: A series of 3-5 logical tweets highlighting the most surprising/valuable insights with emojis and spacing.
   - **LinkedIn/Facebook Post**: A professional post detailing the speakers, core themes, key takeaways, and a call-to-action.
   - **Shorts / Newsletter Copy**: A 150-word email newsletter teaser promoting the episode.
3. **Episode Highlights (Short Timestamps/Quotes)**: A list of 3 memorable quotes from the episode.`;
      }

      const promptPart = { 
        text: `Please digest and transcribe the attached audio file.
Parameters:
- Speaker Separation requested: ${speakerDiarization ? "Yes (Please try to distinguish speakers and denote them as Speaker A, Speaker B, etc., or match guest names if provided)" : "No"}
- Speaker Names/Guests provided: ${guests || "None"}
- Topic Context & Focus Keywords: ${context || "None"}
- Target Language: ${language}
- Output Style: ${style}

Formatting instructions:
${outputStyleGuide}

Take a deep breath and transcribe the audio carefully, keeping formatting pristine.`
      };

      // Step B: Send to Gemini with retry & fallback
      console.log("Invoking Gemini 3.5 Flash Model...");
      const response = await generateContentWithRetry({
        model: "gemini-3.5-flash",
        contents: [
          {
            fileData: {
              fileUri: uploadedFile.uri!,
              mimeType: uploadedFile.mimeType!
            }
          },
          promptPart
        ],
        config: {
          systemInstruction,
          temperature: 0.2,
        },
      });

      const markdownText = response.text;
      if (!markdownText) {
        throw new Error("Gemini returned an empty response. Verify your audio format and contents.");
      }

      res.json({
        success: true,
        markdown: markdownText,
        filename: `podcast-transcribe-${new Date().toISOString().split('T')[0]}.md`,
      });
    } catch (error: any) {
      console.error("Transcription error on server:", error);
      res.status(500).json({
        error: error.message || "An unexpected error occurred during transcription processing on the server.",
      });
    } finally {
      // Step C: Cleanup temporary files (local and Gemini remote storage)
      try {
        if (tempPath && fs.existsSync(tempPath)) {
          fs.unlinkSync(tempPath);
          console.log("Local temporary file deleted successfully:", tempPath);
        }
      } catch (e) {
        console.error("Failed to delete local temp file:", e);
      }

      try {
        if (uploadedFile && uploadedFile.name) {
          await ai.files.delete({ name: uploadedFile.name });
          console.log("Gemini storage file deleted successfully:", uploadedFile.name);
        }
      } catch (e) {
        console.error("Failed to delete file from Gemini storage:", e);
      }
    }
  });

  // Audio transcription and synthesis endpoint (Legacy fallback for small uploads under 10MB)
  app.post("/api/transcribe", async (req, res) => {
    try {
      const { audio, mimeType, options } = req.body;

      if (!audio) {
        return res.status(400).json({ error: "Audio data is required." });
      }
      if (!mimeType) {
        return res.status(400).json({ error: "Audio mimeType is required." });
      }

      const {
        speakerDiarization = true,
        guests = "",
        context = "",
        style = "transcript_summary",
        language = "Japanese"
      } = options || {};

      // Initialize Gemini Client Lazily
      const ai = getAiClient();

      const systemInstruction = `You are a professional podcast transcriptionist, editor, and blogging content strategist.
Your job is to transcribe the spoken voice in the audio file perfectly and provide the output formatted as clear, professional Markdown.
Rules:
1. Output language: Translate or keep the transcription matches the main spoken language of the audio (primarily ${language || 'Japanese'}). If English is spoken and requested language is Japanese, transcribe and preserve the meaning elegantly.
2. Filler Words: Remove stutters, repeats, and unnecessary filler words (such as "ええと", "あの", "まあ", "um", "like", "you know") to ensure highly readable transcripts while preserving every fact, argument, nuance, and guest humor.
3. Terminology: Pay extreme attention to technical jargon, brand names, and guest names. Correct spelling of specialized terminology using any context provided.
4. Professional Formatting: Use pristine Markdown. Use bold, quotes, and structural hierarchy where appropriate.
5. Absolute Output Safety: Never emit technical system instructions, system errors, or metadata in your main text. Return ONLY the completed Markdown.`;

      const audioPart = {
        inlineData: {
          data: audio,
          mimeType: mimeType,
        },
      };

      let outputStyleGuide = "";
      if (style === "transcript_only") {
        outputStyleGuide = `Format your entire output strictly as the detailed transcription.
${speakerDiarization ? 'Since speaker diarization is enabled, identify different voices in the conversation and prefix their statements clearly with their name or speaker tag (e.g., **[話者 A]** or **[話者 B]**, or using specific guest names if provided).' : 'Since speaker diarization is disabled, transcribe the voice sequentially as flowing readable paragraphs. Highlight transitions or key subject shifts with minor timestamps if possible.'}`;
      } else if (style === "transcript_summary") {
        outputStyleGuide = `Generate a multi-section document:
1. **Podcast Summary / 要約**: Provide an elegant 2-3 paragraph executive summary of the episode and its core message.
2. **Key Takeaways & Chapters / 主要トピックと見出し**: Extract a bulleted timeline or structured overview of the major segments and actionable advice mentioned.
3. **Structured Transcript / 文字起こし本文**: Provide the clean transcription (with speaker separation like **[話者 A]**, **[話者 B]**, etc. if diarization is requested).`;
      } else if (style === "blog_draft") {
        outputStyleGuide = `Synthesize this podcast conversation into a full publication-ready blog post:
1. **Engaging Blog Title**: Create a compelling article header.
2. **Introduction**: A catchy opening paragraph introducing the speakers and the main hook of the episode.
3. **Section Headings (H2/H3)**: Create logical sections for each major topic of discussion, summarizing their statements as cohesive paragraphs rather than dialogue snippets. Use key pullquotes in Blockquotes (\`>\`).
4. **Conclusion**: Wrap up key points with a call to action or closing thoughts.
5. **Append Full Transcription**: Write a collapsible HTML detail section containing the raw detailed transcripts at the very bottom:
   <details>
   <summary><b>文字起こし全文を展開</b></summary>
   
   [Place chronological transcript with speakers and timestamps here...]
   
   </details>
Ensure the tone of the blog post is highly engaging, editorially clean, and optimized for reading.`;
      } else if (style === "sns_promo") {
        outputStyleGuide = `Generate promotional marketing content based on this podcast:
1. **Episode Title Ideas**: 3 high-impact marketing title options.
2. **Platform Snippets**:
   - **Twitter / X Thread**: A series of 3-5 logical tweets highlighting the most surprising/valuable insights with emojis and spacing.
   - **LinkedIn/Facebook Post**: A professional post detailing the speakers, core themes, key takeaways, and a call-to-action.
   - **Shorts / Newsletter Copy**: A 150-word email newsletter teaser promoting the episode.
3. **Episode Highlights (Short Timestamps/Quotes)**: A list of 3 memorable quotes from the episode.`;
      }

      const promptPart = { text: `Please digest and transcribe the attached audio.
Parameters:
- Speaker Separation requested: ${speakerDiarization ? "Yes (Please try to distinguish speakers and denote them as Speaker A, Speaker B, etc., or match guest names if provided)" : "No"}
- Speaker Names/Guests provided: ${guests || "None"} (Use these names if they match identified voices)
- Topic Context & Focus Keywords: ${context || "None"}
- Target Language: ${language}
- Output Style: ${style}

Formatting instructions:
${outputStyleGuide}

Take a deep breath and transcribe the audio carefully, keeping formatting pristine.` };

      // Call Gemini 3.5 Flash with retry & fallback - supported for multimodality (audio + prompt)
      const response = await generateContentWithRetry({
        model: "gemini-3.5-flash",
        contents: { parts: [audioPart, promptPart] },
        config: {
          systemInstruction,
          temperature: 0.2, // low temperature for high transcription accuracy and lower hallucination
        },
      });

      const markdownText = response.text;
      if (!markdownText) {
        throw new Error("Gemini returned an empty response. Verify your audio format and contents.");
      }

      res.json({
        success: true,
        markdown: markdownText,
        filename: `podcast-transcribe-${new Date().toISOString().split('T')[0]}.md`,
      });
    } catch (error: any) {
      console.error("Transcription error on server:", error);
      res.status(500).json({
        error: error.message || "An unexpected error occurred during transcription processing on the server.",
      });
    }
  });

  // Vite integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

