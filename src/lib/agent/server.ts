import { runCompatAgent } from "@/lib/agent/compat-runner";
import type { AgentReply, ChatMessage } from "@/lib/agent/types";
import { runMockAgent } from "@/lib/agent/mock-runner";
import { runOpenAIAgent } from "@/lib/agent/openai-runner";

function shouldUseCompatRunner() {
  const baseUrl = process.env.OPENAI_BASE_URL;

  if (!baseUrl) {
    return false;
  }

  return !baseUrl.includes("api.openai.com");
}

export async function runLearningAgent(messages: ChatMessage[]): Promise<AgentReply> {
  if (!process.env.OPENAI_API_KEY) {
    return runMockAgent(messages);
  }

  if (shouldUseCompatRunner()) {
    return runCompatAgent(messages);
  }

  return runOpenAIAgent(messages);
}
