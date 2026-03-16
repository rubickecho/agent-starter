import { generateId } from "ai";

import { DOCS, GLOSSARY } from "@/lib/agent/demo-data";
import type {
  AgentReply,
  AgentStep,
  ChatMessage,
  KnowledgeSnippet,
  TodoDraft,
} from "@/lib/agent/types";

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
  const glossaryHit = Object.keys(GLOSSARY).find((key) => latest.toLowerCase().includes(key));
  const asksForAction = /todo|task|follow up|行动|创建|安排|计划/i.test(latest);
  const draft = asksForAction ? buildDraft(latest) : null;
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "读取最新用户目标",
      detail: `分析当前请求：“${latest}”。`,
      turn: 1,
    },
  ];

  if (glossaryHit) {
    steps.push(
      {
        id: generateId(),
        kind: "tool-call",
        title: "调用 lookupGlossary",
        detail: `查询术语：${glossaryHit}`,
        turn: 1,
        toolName: "lookupGlossary",
      },
      {
        id: generateId(),
        kind: "tool-result",
        title: "收到 lookupGlossary 结果",
        detail: GLOSSARY[glossaryHit],
        turn: 1,
        toolName: "lookupGlossary",
      },
    );
  } else {
    steps.push(
      {
        id: generateId(),
        kind: "tool-call",
        title: "调用 searchDocs",
        detail: asksForAction ? "检查本地笔记是否支持生成后续草案。" : "检索本地学习笔记中的相关片段。",
        turn: 1,
        toolName: "searchDocs",
      },
      {
        id: generateId(),
        kind: "tool-result",
        title: "收到 searchDocs 结果",
        detail:
          sources.length > 0
            ? `找到 ${sources.length} 条相关本地片段。`
            : "没有找到强匹配片段，先基于当前教学脚手架返回说明。",
        turn: 1,
        toolName: "searchDocs",
      },
    );
  }

  if (draft) {
    steps.push(
      {
        id: generateId(),
        kind: "tool-call",
        title: "调用 createTodoDraft",
        detail: "先生成待确认草案，而不是直接执行。",
        turn: 2,
        toolName: "createTodoDraft",
      },
      {
        id: generateId(),
        kind: "tool-result",
        title: "收到 createTodoDraft 结果",
        detail: `已准备草案“${draft.title}”，并标记为需要人工确认。`,
        turn: 2,
        toolName: "createTodoDraft",
      },
    );
  }

  steps.push({
    id: generateId(),
    kind: "final",
    title: "返回最终回答",
    detail: draft
      ? "返回草案并等待人工确认。"
      : "当前不需要高风险动作，直接返回说明。",
    turn: draft ? 3 : 2,
  });

  const text = draft
    ? "我先给出一个待确认的任务草案。这一步故意不直接执行，目的是让你看清 agent 和执行层之间的边界。"
    : glossaryHit
      ? GLOSSARY[glossaryHit]
      : "这是 mock agent 的回复。它会先演示工具调用和决策过程，再切换到真实 runner。";

  return {
    mode: "mock",
    message: {
      id: generateId(),
      role: "assistant",
      text,
      draft,
      sources,
      steps,
    },
  };
}
