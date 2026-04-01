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
  // 读取最后一条用户消息
  const latest = messages.at(-1)?.text ?? "";
  // 先做几次显式判断
  const sources = pickRelevantDocs(latest);
  // 是不是在问术语解释？如果消息里有明显的术语关键词，就直接命中术语表，演示 lookupGlossary 工具调用。
  const glossaryHit = Object.keys(GLOSSARY).find((key) => latest.toLowerCase().includes(key));
  // 是不是在问需要后续执行的动作？如果消息里有明显的行动关键词，就演示先生成草案交给人确认的流程。
  const asksForAction = /todo|task|follow up|行动|创建|安排|计划/i.test(latest);
  // 如果需要后续执行的动作，就构建一个草案；否则不构建草案，直接返回说明。
  const draft = asksForAction ? buildDraft(latest) : null;
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "读取最新用户目标",
      detail: `分析当前请求：“${latest}”。`,
      turn: 1,
      reason: "先判断这是概念解释、资料检索，还是需要生成后续动作草案。",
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
        reason: "这是短术语解释问题，用术语表最容易稳定演示工具调用。",
      },
      {
        id: generateId(),
        kind: "tool-result",
        title: "收到 lookupGlossary 结果",
        detail: GLOSSARY[glossaryHit],
        turn: 1,
        toolName: "lookupGlossary",
        reason: "工具先返回结构化结果，再由模型整理成面向用户的话。",
        turnEndReason: "这一轮不会立即结束，因为还要把工具结果组织成最终回答。",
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
        reason: "模型需要先看看本地资料里有没有可用信息，再决定如何回答。",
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
        reason: "工具结果会先进入模型上下文，而不是直接跳给用户。",
        turnEndReason: "这一轮不会立即结束，因为模型还要根据检索结果组织回答。",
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
        reason: "这是带动作的请求，先产出草案才能演示 human in the loop。",
      },
      {
        id: generateId(),
        kind: "tool-result",
        title: "收到 createTodoDraft 结果",
        detail: `已准备草案“${draft.title}”，并标记为需要人工确认。`,
        turn: 2,
        toolName: "createTodoDraft",
        reason: "草案结果先交还给模型，再由模型告诉用户为什么现在不能直接执行。",
        turnEndReason: "这一轮不会立即结束，因为还要向用户返回草案说明。",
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
    reason: "当前上下文已经足够，模型不需要再调用其他工具。",
    turnEndReason: draft
      ? "本轮在返回草案后结束，执行权限交给人工确认。"
      : "本轮在返回说明后结束，因为任务已经可以直接交付。",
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
      debug: {
        systemPrompt: "当前是 mock runner，用固定规则模拟模型决策和工具调用。",
        toolsSnapshot: [
          {
            name: "searchDocs",
            description: "Search the local learning notes and return relevant snippets.",
            parameters: {
              type: "object",
              properties: {
                query: { type: "string" },
              },
              required: ["query"],
            },
          },
          {
            name: "lookupGlossary",
            description: "Look up a short learning term in the local glossary.",
            parameters: {
              type: "object",
              properties: {
                term: { type: "string" },
              },
              required: ["term"],
            },
          },
          {
            name: "createTodoDraft",
            description: "Create a task draft but do not execute it.",
            parameters: {
              type: "object",
              properties: {
                title: { type: "string" },
                owner: { type: "string" },
                dueDate: { type: "string" },
                rationale: { type: "string" },
              },
              required: ["title", "owner", "dueDate", "rationale"],
            },
          },
        ],
        toolCalls: glossaryHit
          ? [
              {
                turn: 1,
                toolName: "lookupGlossary",
                arguments: JSON.stringify({ term: glossaryHit }),
              },
            ]
          : draft
            ? [
                {
                  turn: 1,
                  toolName: "searchDocs",
                  arguments: JSON.stringify({ query: latest }),
                },
                {
                  turn: 2,
                  toolName: "createTodoDraft",
                  arguments: JSON.stringify({
                    title: draft.title,
                    owner: draft.owner,
                    dueDate: draft.dueDate,
                    rationale: draft.rationale,
                  }),
                },
              ]
            : [
                {
                  turn: 1,
                  toolName: "searchDocs",
                  arguments: JSON.stringify({ query: latest }),
                },
              ],
        conversationSnapshot: [
          {
            role: "system",
            content: "当前是 mock runner，用固定规则模拟模型决策和工具调用。",
          },
          ...messages.map((message) => ({
            role: message.role,
            content: message.text,
          })),
        ],
      },
    },
  };
}
