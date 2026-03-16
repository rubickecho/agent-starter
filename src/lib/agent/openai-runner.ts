import { generateId } from "ai";
import { Agent, OpenAIProvider, Runner, setDefaultModelProvider, tool } from "@openai/agents";
import { z } from "zod/v3";

import { DOCS } from "@/lib/agent/demo-data";
import type { AgentReply, ChatMessage, TodoDraft } from "@/lib/agent/types";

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
  const searchDocs = tool({
    name: "searchDocs",
    description: "Search the local learning notes and return the most relevant snippets.",
    parameters: searchSchema,
    execute: async (input) => {
      const { query } = searchSchema.parse(input);
      const normalized = query.toLowerCase();
      return DOCS.filter((doc) => {
        return (
          normalized.includes(doc.title.toLowerCase()) ||
          normalized.includes(doc.id.replace("-", " ")) ||
          normalized.includes("tool") && doc.id === "tool-calling" ||
          normalized.includes("confirm") && doc.id === "approval-step" ||
          normalized.includes("trace") && doc.id === "eval-first"
        );
      }).slice(0, 2);
    },
  });

  const createTodoDraft = tool({
    name: "createTodoDraft",
    description:
      "Create a task draft when the user asks for a concrete follow-up. Never mark it as executed.",
    parameters: createDraftSchema,
    execute: async (input) => {
      const { title, owner, dueDate, rationale } = createDraftSchema.parse(input);
      return {
        title,
        owner,
        dueDate,
        rationale,
        requiresConfirmation: true as const,
      };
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
Use createTodoDraft only when the user asks for a concrete action item or follow-up.
If you create a draft, explain that execution is blocked until the user confirms.
When you use searchDocs, return the matching document ids in sourceIds.
When no draft is needed, set suggestedDraft to null.
Keep the answer concise and educational.
    `,
    tools: [searchDocs, createTodoDraft],
    outputType: outputSchema,
  });

  const result = await runner.run(agent, buildTranscript(messages));
  const finalOutput = outputSchema.parse(result.finalOutput);
  const sources = DOCS.filter((doc) => finalOutput.sourceIds.includes(doc.id));

  return {
    mode: "openai",
    message: {
      id: generateId(),
      role: "assistant",
      text: finalOutput.reply,
      draft: finalOutput.suggestedDraft as TodoDraft | null,
      sources,
    },
  };
}
