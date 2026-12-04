import type { Env } from "../../env";
import { OpenAICompatibleProvider } from "./openai-compatible";
import { TemplateProvider } from "./template";
import type { LlmProvider } from "./types";

export type { LlmProvider, ReminderContext } from "./types";
export { splitSubject } from "./types";

/** OpenAI-compatible when LLM_API_KEY is set; otherwise the deterministic template streamer. */
export function createLlmProvider(e: Env): LlmProvider {
  if (e.LLM_API_KEY) return new OpenAICompatibleProvider(e.LLM_BASE_URL, e.LLM_API_KEY, e.LLM_MODEL);
  return new TemplateProvider(e.LLM_TEMPLATE_DELAY_MS);
}
