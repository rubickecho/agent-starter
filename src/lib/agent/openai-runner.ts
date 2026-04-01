import { generateId } from "ai";
import { Agent, OpenAIProvider, Runner, setDefaultModelProvider, tool } from "@openai/agents";
import { z } from "zod/v3";

import { DOCS, GLOSSARY } from "@/lib/agent/demo-data";
import { LEARNING_TOOLS } from "@/lib/agent/tool-registry";
import type { AgentReply, AgentStep, ChatMessage, TodoDraft } from "@/lib/agent/types";

setDefaultModelProvider(
  new OpenAIProvider({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
    useResponses: false,
  }),
);

const draftSchema = z.object({
  title: z.string(),
  owner: z.string(),
  dueDate: z.string(),
  rationale: z.string(),
  requiresConfirmation: z.literal(true),
});

const outputSchema = z.object({
  reply: z.string(),
  sourceIds: z.array(z.string()).default([]),
  suggestedDraft: draftSchema.nullable(),
});

const searchSchema = z.object({
  query: z.string(),
});

const glossarySchema = z.object({
  term: z.string(),
});

const createDraftSchema = z.object({
  title: z.string(),
  owner: z.string().default("You"),
  dueDate: z.string().default("This week"),
  rationale: z.string(),
});

const runner = new Runner({
  tracingDisabled: true,
});

function buildTranscript(messages: ChatMessage[]) {
  return messages.map((message) => `${message.role.toUpperCase()}: ${message.text}`).join("\n");
}

export async function runOpenAIAgent(messages: ChatMessage[]): Promise<AgentReply> {
  const systemPrompt = `
You are teaching the user how an agent works.
You must return valid JSON that matches the output schema exactly.
Your final answer must be JSON, not markdown.
Use searchDocs when the user is asking for concepts, architecture, or learning guidance.
Use lookupGlossary when the user asks about short terms like agent, loop, tool, or approval.
Use createTodoDraft only when the user asks for a concrete action item or follow-up.
If you create a draft, explain that execution is blocked until the user confirms.
When you use searchDocs, return the matching document ids in sourceIds.
When no draft is needed, set suggestedDraft to null.
Keep the answer concise and educational.
    `.trim();
  const toolCalls: { turn: number; toolName: string; arguments: string }[] = [];
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "整理模型输入",
      detail: "把对话历史转换成 OpenAI Agents runner 可消费的 transcript。",
      turn: 1,
      reason: "模型必须先拿到任务上下文和可用工具，才能决定是否需要调用工具。",
    },
  ];

  const searchDocs = tool({
    name: LEARNING_TOOLS[0].name,
    description: LEARNING_TOOLS[0].description,
    parameters: searchSchema,
    execute: async (input) => {
      const { query } = searchSchema.parse(input);
      toolCalls.push({
        turn: 2,
        toolName: "searchDocs",
        arguments: JSON.stringify({ query }),
      });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 searchDocs",
        detail: `检索本地笔记，查询词为：“${query}”。`,
        turn: 2,
        toolName: "searchDocs",
        reason: "模型判断仅靠当前对话不足以回答，需要先取回本地学习资料。",
      });
      const normalized = query.toLowerCase();
      const result = DOCS.filter((doc) => {
        return (
          normalized.includes(doc.title.toLowerCase()) ||
          normalized.includes(doc.id.replace("-", " ")) ||
          normalized.includes("tool") && doc.id === "tool-calling" ||
          normalized.includes("confirm") && doc.id === "approval-step" ||
          normalized.includes("trace") && doc.id === "eval-first"
        );
      }).slice(0, 2);
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 searchDocs 结果",
        detail: `searchDocs 返回了 ${result.length} 条匹配片段。`,
        turn: 2,
        toolName: "searchDocs",
        reason: "这些片段会回到模型上下文中，帮助它决定是否继续调用工具或直接结束。",
        turnEndReason: "这一轮不会立即结束，模型还要基于检索结果继续判断。",
      });
      return result;
    },
  });

  const lookupGlossary = tool({
    name: LEARNING_TOOLS[1].name,
    description: LEARNING_TOOLS[1].description,
    parameters: glossarySchema,
    execute: async (input) => {
      const { term } = glossarySchema.parse(input);
      toolCalls.push({
        turn: 2,
        toolName: "lookupGlossary",
        arguments: JSON.stringify({ term }),
      });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 lookupGlossary",
        detail: `查询术语：“${term}”。`,
        turn: 2,
        toolName: "lookupGlossary",
        reason: "模型识别到这是短术语解释问题，用术语表比泛化回答更稳定。",
      });
      const normalized = term.toLowerCase();
      const match = Object.entries(GLOSSARY).find(([key]) => normalized.includes(key));
      const result = {
        term,
        explanation: match ? match[1] : "本地术语表里没有完全匹配项，但可以继续使用其他工具回答。",
      };
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 lookupGlossary 结果",
        detail: result.explanation,
        turn: 2,
        toolName: "lookupGlossary",
        reason: "术语解释会被回填给模型，模型再决定是否可以直接结束。",
        turnEndReason: "这一轮不会立即结束，模型还要基于术语结果生成最终回答。",
      });
      return result;
    },
  });

  const createTodoDraft = tool({
    name: LEARNING_TOOLS[2].name,
    description: LEARNING_TOOLS[2].description,
    parameters: createDraftSchema,
    execute: async (input) => {
      const { title, owner, dueDate, rationale } = createDraftSchema.parse(input);
      toolCalls.push({
        turn: 3,
        toolName: "createTodoDraft",
        arguments: JSON.stringify({ title, owner, dueDate, rationale }),
      });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 createTodoDraft",
        detail: `为“${title}”生成草案，但不直接执行。`,
        turn: 3,
        toolName: "createTodoDraft",
        reason: "模型判断这是一个需要后续动作的请求，但执行前必须先经过确认。",
      });
      const draft = {
        title,
        owner,
        dueDate,
        rationale,
        requiresConfirmation: true as const,
      };
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 createTodoDraft 结果",
        detail: `草案“${title}”已准备完成，并标记为需要人工确认。`,
        turn: 3,
        toolName: "createTodoDraft",
        reason: "草案结果会回到模型，模型最后再向用户解释为什么需要确认。",
        turnEndReason: "这一轮不会立即结束，因为模型还要生成面向用户的最终说明。",
      });
      return draft;
    },
  });

  const agent = new Agent({
    name: "LearningStarterAgent",
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    instructions: systemPrompt,
    tools: [searchDocs, lookupGlossary, createTodoDraft],
    outputType: outputSchema,
  });

  const result = await runner.run(agent, buildTranscript(messages));
  const finalOutput = outputSchema.parse(result.finalOutput);
  const sources = DOCS.filter((doc) => finalOutput.sourceIds.includes(doc.id));
  steps.push({
    id: generateId(),
    kind: "final",
    title: "返回最终结构化回答",
    detail: finalOutput.suggestedDraft
      ? "返回解释文本和待确认草案。"
      : "当前不需要确认步骤，直接返回解释文本。",
    turn: 4,
    reason: "模型判断当前上下文已经足够，不再需要调用额外工具。",
    turnEndReason: finalOutput.suggestedDraft
      ? "本轮在返回草案后结束，后续是否执行由人工决定。"
      : "本轮在返回最终结果后结束，因为任务已可直接交付。",
  });

  return {
    mode: "openai",
    message: {
      id: generateId(),
      role: "assistant",
      text: finalOutput.reply,
      draft: finalOutput.suggestedDraft as TodoDraft | null,
      sources,
      steps,
      debug: {
        systemPrompt,
        toolsSnapshot: LEARNING_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        })),
        toolCalls,
        conversationSnapshot: [
          {
            role: "system",
            content: systemPrompt,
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
