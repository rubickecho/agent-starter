import { generateId } from "ai";
import { Agent, OpenAIProvider, Runner, setDefaultModelProvider, tool } from "@openai/agents";
import { z } from "zod/v3";

import { DOCS, GLOSSARY } from "@/lib/agent/demo-data";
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
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "整理模型输入",
      detail: "把对话历史转换成 OpenAI Agents runner 可消费的 transcript。",
      turn: 1,
    },
  ];

  const searchDocs = tool({
    name: "searchDocs",
    description: "Search the local learning notes and return the most relevant snippets.",
    parameters: searchSchema,
    execute: async (input) => {
      const { query } = searchSchema.parse(input);
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 searchDocs",
        detail: `检索本地笔记，查询词为：“${query}”。`,
        turn: 2,
        toolName: "searchDocs",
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
      });
      return result;
    },
  });

  const lookupGlossary = tool({
    name: "lookupGlossary",
    description: "Look up a learning term in the local glossary.",
    parameters: glossarySchema,
    execute: async (input) => {
      const { term } = glossarySchema.parse(input);
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 lookupGlossary",
        detail: `查询术语：“${term}”。`,
        turn: 2,
        toolName: "lookupGlossary",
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
      });
      return result;
    },
  });

  const createTodoDraft = tool({
    name: "createTodoDraft",
    description:
      "Create a task draft when the user asks for a concrete follow-up. Never mark it as executed.",
    parameters: createDraftSchema,
    execute: async (input) => {
      const { title, owner, dueDate, rationale } = createDraftSchema.parse(input);
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 createTodoDraft",
        detail: `为“${title}”生成草案，但不直接执行。`,
        turn: 3,
        toolName: "createTodoDraft",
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
      });
      return draft;
    },
  });

  const agent = new Agent({
    name: "LearningStarterAgent",
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    instructions: `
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
    `,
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
    },
  };
}
