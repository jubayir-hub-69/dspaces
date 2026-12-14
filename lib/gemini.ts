/**
 * Compatibility shim: AI features route through OpenRouter (`lib/openrouter.ts`)
 * and dSpaces Live Streaming STT (`/api/stt-session`).
 */
export {
  answerMeetingQuestion,
  generateMeetingSummary,
  isOpenRouterConfigured,
  openRouterChat,
  restoreNativeScript,
} from "./openrouter";
