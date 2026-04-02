import { generateId } from "ai";

import { CODING_TOOLS } from "@/lib/coding-agent/tool-registry";
import type { AgentReply, ChatMessage } from "@/lib/agent/types";

export async function runMockCodingAgent(messages: ChatMessage[]): Promise<AgentReply> {
  const latest = messages.at(-1)?.text ?? "";

  return {
    mode: "mock",
    message: {
      id: generateId(),
      role: "assistant",
      text: `当前是 mock coding agent。你刚刚的请求是：“${latest}”。要真正体验 bash/read/write/edit 的自主规划，请配置 OPENAI_API_KEY 后再运行这个专题。`,
      steps: [
        {
          id: generateId(),
          kind: "plan",
          title: "读取用户 coding 请求",
          detail: `分析请求：“${latest}”。`,
          turn: 1,
          reason: "mock 版本只演示入口和工具面板，不执行真实 coding tools。",
        },
        {
          id: generateId(),
          kind: "final",
          title: "返回 mock 说明",
          detail: "当前没有 API key，因此不进入真实工具调用。",
          turn: 2,
          reason: "这个专题主要用于演示 OpenAI Agents SDK 下的 coding tools。",
          turnEndReason: "本轮在说明限制后结束。",
        },
      ],
      debug: {
        systemPrompt: "Mock coding agent runner.",
        toolsSnapshot: CODING_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        })),
        toolCalls: [],
        conversationSnapshot: messages.map((message) => ({
          role: message.role,
          content: message.text,
        })),
      },
    },
  };
}
