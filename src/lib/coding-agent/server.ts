import type { AgentReply, ChatMessage } from "@/lib/agent/types";
import { runMockCodingAgent } from "@/lib/coding-agent/mock-runner";
import { runOpenAICodingAgent } from "@/lib/coding-agent/openai-runner";

export async function runCodingAgent(messages: ChatMessage[]): Promise<AgentReply> {
  if (!process.env.OPENAI_API_KEY) {
    return runMockCodingAgent(messages);
  }

  return runOpenAICodingAgent(messages);
}
