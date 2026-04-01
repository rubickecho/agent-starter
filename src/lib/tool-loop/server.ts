import type { AgentReply, ChatMessage } from "@/lib/agent/types";
import { runLearningAgent } from "@/lib/agent/server";

export async function runToolLoopDemo(messages: ChatMessage[]): Promise<AgentReply> {
  return runLearningAgent(messages);
}
