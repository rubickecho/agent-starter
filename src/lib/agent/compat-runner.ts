import { generateId } from "ai";
import OpenAI from "openai";
import { z } from "zod";

import { DOCS, GLOSSARY } from "@/lib/agent/demo-data";
import { LEARNING_TOOLS } from "@/lib/agent/tool-registry";
import type { AgentReply, AgentStep, ChatMessage, TodoDraft } from "@/lib/agent/types";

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

const toolArgsSchema = {
  searchDocs: z.object({
    query: z.string(),
  }),
  lookupGlossary: z.object({
    term: z.string(),
  }),
  createTodoDraft: z.object({
    title: z.string(),
    owner: z.string().default("You"),
    dueDate: z.string().default("This week"),
    rationale: z.string(),
  }),
};

function createClient() {
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
  });
}

function toChatMessages(messages: ChatMessage[]): OpenAI.Chat.ChatCompletionMessageParam[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.text,
  }));
}

function searchDocs(query: string) {
  const normalized = query.toLowerCase();
  return DOCS.filter((doc) => {
    return (
      normalized.includes(doc.title.toLowerCase()) ||
      normalized.includes(doc.id.replace("-", " ")) ||
      (normalized.includes("tool") && doc.id === "tool-calling") ||
      (normalized.includes("confirm") && doc.id === "approval-step") ||
      (normalized.includes("trace") && doc.id === "eval-first")
    );
  }).slice(0, 2);
}

function createTodoDraft(input: z.infer<(typeof toolArgsSchema)["createTodoDraft"]>): TodoDraft {
  return {
    ...input,
    requiresConfirmation: true,
  };
}

function lookupGlossary(term: string) {
  const normalized = term.toLowerCase();
  const match = Object.entries(GLOSSARY).find(([key]) => normalized.includes(key));
  return {
    term,
    explanation: match ? match[1] : "本地术语表中没有精确匹配项，可以继续使用其他工具回答。",
  };
}

async function runTool(name: string, rawArgs: string) {
  if (name === "searchDocs") {
    const args = toolArgsSchema.searchDocs.parse(JSON.parse(rawArgs));
    return searchDocs(args.query);
  }

  if (name === "lookupGlossary") {
    const args = toolArgsSchema.lookupGlossary.parse(JSON.parse(rawArgs));
    return lookupGlossary(args.term);
  }

  if (name === "createTodoDraft") {
    const args = toolArgsSchema.createTodoDraft.parse(JSON.parse(rawArgs));
    return createTodoDraft(args);
  }

  throw new Error(`Unknown tool: ${name}`);
}

function parseStructuredContent(content: string) {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]+?)\s*```/i)?.[1];
  const candidate = fenced ?? trimmed;
  return outputSchema.parse(JSON.parse(candidate));
}

function summarizeToolResult(result: unknown) {
  const serialized = JSON.stringify(result);
  return serialized.length > 180 ? `${serialized.slice(0, 177)}...` : serialized;
}

export async function runCompatAgent(messages: ChatMessage[]): Promise<AgentReply> {
  const client = createClient();
  const systemPrompt = [
    "You are teaching the user how an agent works.",
    "Use tools when they help.",
    "Use lookupGlossary when the user asks about short learning terms such as agent, loop, tool, or approval.",
    "Return valid JSON only in the final answer.",
    "The final JSON must use exactly these keys: reply, sourceIds, suggestedDraft.",
    "sourceIds must be an array of document ids.",
    "suggestedDraft must be null when no follow-up draft is needed.",
    "If a draft exists, it must contain title, owner, dueDate, rationale, requiresConfirmation.",
    "Do not return markdown.",
  ].join(" ");
  const toolCalls: { turn: number; toolName: string; arguments: string }[] = [];
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "组装 agent 对话上下文",
      detail: "把系统提示和当前可见的聊天历史合并，形成第一轮模型输入。",
      turn: 1,
      reason: "模型必须先知道系统角色、已有对话和可用工具，才能决定下一步。",
    },
  ];
  const conversation: OpenAI.Chat.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: systemPrompt,
    },
    ...toChatMessages(messages),
  ];

  for (let turn = 0; turn < 5; turn += 1) {
    steps.push({
      id: generateId(),
      kind: "plan",
      title: `执行模型第 ${turn + 1} 轮`,
      detail: "让模型决定：直接回答，还是调用某个已注册工具。",
      turn: turn + 1,
      reason: "每一轮的目标都是先判断当前信息是否足够；不够就调用工具，足够就结束。",
    });
    const response = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      messages: conversation,
      tools: LEARNING_TOOLS.map((tool) => ({
        type: "function" as const,
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      })),
    });

    const message = response.choices[0]?.message;

    if (!message) {
      throw new Error("No assistant message returned from compatible model.");
    }

    // 模型可能返回文本回答，也可能返回工具调用指令。先把模型输出都当成文本存下来，如果有工具调用指令，后续再解析。
    // 如果有 tool_calls 字段，说明模型这轮的输出是工具调用指令，说明这一轮还没有结束，后续还需要基于工具结果继续决策。
    // 如果没有 tool_calls 字段，说明模型这轮的输出是最终回答了，这一轮就结束了。
    if (message.tool_calls?.length) {
      // 将工具调用指令也存到对话里，后续会有专门的步骤来解析和执行工具调用指令。
      conversation.push({
        role: "assistant",
        content: message.content ?? "",
        tool_calls: message.tool_calls,
      });

      // 解析大模型的工具调用指令，执行工具，并把结果也存到对话里。这个过程中会有多个步骤，每个工具调用和结果都对应一个步骤，清晰展示模型的决策过程。
      for (const call of message.tool_calls) {
        if (call.type !== "function") {
          throw new Error(`Unsupported tool call type: ${call.type}`);
        }

        steps.push({
          id: generateId(),
          kind: "tool-call",
          title: `调用 ${call.function.name}`,
          detail: `参数：${call.function.arguments}`,
          turn: turn + 1,
          toolName: call.function.name,
          reason: "模型判断当前上下文不足以直接回答，需要借助外部工具补充信息或先生成草案。",
        });
        toolCalls.push({
          turn: turn + 1,
          toolName: call.function.name,
          arguments: call.function.arguments,
        });

        const result = await runTool(call.function.name, call.function.arguments);
        steps.push({
          id: generateId(),
          kind: "tool-result",
          title: `${call.function.name} 返回结果`,
          detail: summarizeToolResult(result),
          turn: turn + 1,
          toolName: call.function.name,
          reason: "工具结果不会直接跳给用户，而是先回填给模型，用于下一轮决策。",
          turnEndReason: "这一轮还没有结束，因为模型还需要基于工具结果再判断一次。",
        });
        conversation.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }

      // 这一轮还没有结束，因为模型还需要基于工具结果再判断一次。继续下一轮循环，让模型决定是继续调用工具，还是直接回答。
      continue;
    }

    // 如果不再有工具调用指令了，说明模型已经判断当前信息足够，可以直接回答了。这个时候就解析它的最终回答，结束对话。
    if (!message.content) {
      throw new Error("Compatible model returned an empty final message.");
    }

    const parsed = parseStructuredContent(message.content);
    const sources = DOCS.filter((doc) => parsed.sourceIds.includes(doc.id));
    steps.push({
      id: generateId(),
      kind: "final",
      title: "返回最终回答",
      detail: parsed.suggestedDraft
        ? "返回解释文本和一个仍需人工确认的草案。"
        : "当前不需要确认闸门，直接返回结果。",
      turn: turn + 1,
      reason: "模型判断当前上下文已经足够，不再需要额外工具。",
      turnEndReason: parsed.suggestedDraft
        ? "本轮在返回草案后结束，后续是否执行取决于人工确认。"
        : "本轮在返回最终结果后结束，因为任务已可直接交付。",
    });

    return {
      mode: "openai",
      message: {
        id: generateId(),
        role: "assistant",
        text: parsed.reply,
        draft: parsed.suggestedDraft,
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
          conversationSnapshot: conversation.map((entry) => ({
            role: entry.role,
            content:
              "content" in entry
                ? entry.content
                : "tool_calls" in entry
                  ? entry.tool_calls
                  : null,
          })),
        },
      },
    };
  }

  throw new Error("Compatible agent exceeded the maximum tool loop turns.");
}
