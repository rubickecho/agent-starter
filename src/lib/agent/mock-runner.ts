import { generateId } from "ai";

import { DOCS } from "@/lib/agent/demo-data";
import type { AgentReply, ChatMessage, KnowledgeSnippet, TodoDraft } from "@/lib/agent/types";

function pickRelevantDocs(input: string): KnowledgeSnippet[] {
  const normalized = input.toLowerCase();
  return DOCS.filter((doc) => {
    return (
      normalized.includes(doc.id.replace("-", " ")) ||
      normalized.includes("tool") && doc.id === "tool-calling" ||
      normalized.includes("确认") && doc.id === "approval-step" ||
      normalized.includes("trace") && doc.id === "eval-first"
    );
  }).slice(0, 2);
}

function buildDraft(input: string): TodoDraft {
  return {
    title: "Build the first single-agent demo",
    owner: "You",
    dueDate: "This week",
    rationale: `The request "${input}" looks actionable. Start with a scoped demo instead of a broad platform.`,
    requiresConfirmation: true,
  };
}

export async function runMockAgent(messages: ChatMessage[]): Promise<AgentReply> {
  const latest = messages.at(-1)?.text ?? "";
  const sources = pickRelevantDocs(latest);
  const asksForAction = /todo|task|follow up|行动|创建|安排|计划/i.test(latest);
  const draft = asksForAction ? buildDraft(latest) : null;
  const text = draft
    ? "我先给出一个待确认的任务草案。这个阶段故意不直接执行，先让你看清 agent 打算做什么。"
    : "这是 mock agent 的回复。它会先演示工具检索和决策，再切换到真实 OpenAI Agents SDK。";

  return {
    mode: "mock",
    message: {
      id: generateId(),
      role: "assistant",
      text,
      draft,
      sources,
    },
  };
}
