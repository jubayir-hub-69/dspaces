/**
 * Legacy compatibility shim: AI features have migrated from Google Gemini direct API
 * to OpenRouter (`lib/openrouter.ts`) and dTelecom Cloud v4 Streaming STT (`lib/dtelecom-stt-client.ts`).
 */
export {
  answerMeetingQuestion,
  generateMeetingSummary,
  isOpenRouterConfigured,
  openRouterChat,
  restoreNativeScript,
} from "./openrouter";
