const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_FALLBACK_MODELS = [
  "google/gemini-3.5-flash-lite",
  "anthropic/claude-haiku-5.5",
  "openai/gpt-4o-mini",
  "openrouter/auto",
];

type OpenRouterMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type OpenRouterResponse = {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number | string;
  };
  model?: string;
};

function getApiKey(): string {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    throw new Error("OPENROUTER_API_KEY is missing in environment variables.");
  }
  return key;
}

function getCandidateModels(): string[] {
  const configured = process.env.OPENROUTER_MODEL?.trim();
  const list = configured ? [configured, ...DEFAULT_FALLBACK_MODELS] : [...DEFAULT_FALLBACK_MODELS];
  return Array.from(new Set(list.filter(Boolean)));
}

function extractMessageText(data: OpenRouterResponse): string {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("")
      .trim();
  }
  return "";
}

function shouldFallbackModel(status: number, message: string): boolean {
  if (status === 404 || status === 408 || status === 429 || status >= 500) return true;
  return /not a valid model|no endpoints found|model.*not found|unavailable|overloaded/i.test(message);
}

export async function openRouterChat(
  messages: OpenRouterMessage[],
  options?: { temperature?: number; maxTokens?: number }
): Promise<{ text: string; model: string }> {
  const apiKey = getApiKey();
  const models = getCandidateModels();
  const referer = process.env.NEXT_PUBLIC_APP_URL || "https://dspaces.vercel.app";
  let lastError = "OpenRouter could not complete the request.";

  for (const model of models) {
    try {
      const res = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": referer,
          "X-Title": "dSpaces",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options?.temperature ?? 0.3,
          max_tokens: options?.maxTokens ?? 1800,
        }),
        signal: AbortSignal.timeout(28_000),
      });

      const data = (await res.json().catch(() => ({}))) as OpenRouterResponse;
      if (!res.ok) {
        const msg = data.error?.message || `OpenRouter HTTP ${res.status}`;
        lastError = msg;
        if (shouldFallbackModel(res.status, msg)) {
          continue;
        }
        throw new Error(msg);
      }

      const text = extractMessageText(data);
      if (!text) {
        lastError = "AI returned an empty response.";
        continue;
      }

      return { text, model: data.model || model };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      lastError = msg;
      if (/abort|timeout|fetch failed|ECONNRESET/i.test(msg)) {
        continue;
      }
      if (!shouldFallbackModel(0, msg)) {
        throw err;
      }
    }
  }

  throw new Error(lastError);
}

export async function generateMeetingSummary(
  transcript: string,
  language: string = "Both"
): Promise<{ summary: string; model: string }> {
  const mode =
    language === "Both"
      ? "Both"
      : language === "Bengali"
        ? "Bengali"
        : language === "Auto" || language === "auto-detect"
          ? "Auto"
          : language || "English";

  const outputLanguageRule =
    mode === "Both"
      ? `Write the COMPLETE summary twice with the same structure both times:
First, an English section titled "## English".
Then, a Bengali section titled "## বাংলা" written entirely in native Bengali script (বাংলা লিপি), never romanized.`
      : mode === "Bengali"
        ? "Write the ENTIRE response (including headings) in native Bengali script (বাংলা লিপি). Never romanize."
        : mode === "Auto"
          ? "Automatically detect the language(s) spoken in the transcript and write the ENTIRE response in the native script of that language. If Bengali was spoken, use বাংলা লিপি."
          : `Write the ENTIRE response (including headings) clearly in ${mode}.`;

  const systemPrompt = [
    "You are an executive AI meeting assistant for dSpaces.",
    "1. Understand the transcript accurately even if speech-to-text has minor typos or romanized Bengali/Hindi.",
    `2. CRITICAL LANGUAGE RULE: ${outputLanguageRule}`,
    "3. Never transliterate Bengali or Hindi into Latin letters unless English output was explicitly requested.",
    "4. Structure each language section cleanly using markdown:",
    "",
    "✨ **Executive Summary:** (2–4 concise sentences summarizing the discussion)",
    "",
    "📌 **Key Highlights:** (concise bullet points)",
    "",
    "🎯 **Action Items & Decisions:** (clear bullet list of tasks, owners, and decisions)",
  ].join("\n");

  const { text, model } = await openRouterChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: `[Meeting Transcript]\n${transcript.slice(0, 48_000)}` },
    ],
    { temperature: 0.25, maxTokens: 2000 }
  );

  return { summary: text, model };
}

export async function answerMeetingQuestion(
  transcript: string,
  question: string,
  language: string = "Auto"
): Promise<{ answer: string; model: string }> {
  const auto = !language || language === "Auto" || language === "auto-detect";
  const langRule = auto
    ? "Match the language of the user's question (use native Bengali script বাংলা লিপি when replying in Bengali)."
    : `Write your answer in ${language}. If replying in Bengali, use native বাংলা লিপি.`;

  const systemPrompt = [
    "You are a concise AI meeting co-pilot for dSpaces.",
    "Answer the user's question grounded strictly in the provided meeting transcript.",
    "If the transcript does not contain the answer, say so clearly.",
    langRule,
  ].join(" ");

  const { text, model } = await openRouterChat(
    [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `[Meeting Transcript]\n${transcript.slice(0, 40_000)}\n\n[Question]\n${question.slice(0, 1500)}`,
      },
    ],
    { temperature: 0.2, maxTokens: 1000 }
  );

  return { answer: text, model };
}

export async function restoreNativeScript(transcript: string): Promise<string> {
  const clean = transcript.trim();
  if (!clean) return "";

  const systemPrompt = [
    "You are a speech-to-text script restorer.",
    "Preserve speaker labels (e.g. 'Name: ...') and timestamps/line breaks exactly.",
    "Convert romanized Bengali into native Bengali script (বাংলা লিপি) and romanized Hindi into Devanagari (देवनागरी), while keeping English words/phrases natural.",
    "Do NOT translate, summarize, paraphrase, or add commentary. Output ONLY the restored transcript.",
  ].join(" ");

  const { text } = await openRouterChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: clean.slice(0, 40_000) },
    ],
    { temperature: 0.1, maxTokens: 2400 }
  );

  return text || clean;
}

export function isOpenRouterConfigured(): boolean {
  return !!process.env.OPENROUTER_API_KEY?.trim();
}
