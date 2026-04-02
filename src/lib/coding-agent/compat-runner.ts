import { exec } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { generateId } from "ai";
import OpenAI from "openai";
import { z } from "zod";

import type { AgentReply, AgentStep, ChatMessage } from "@/lib/agent/types";
import { CODING_TOOLS } from "@/lib/coding-agent/tool-registry";

const execAsync = promisify(exec);
const WORKSPACE_ROOT = process.cwd();

const outputSchema = z.object({
  reply: z.string(),
});

const toolArgsSchema = {
  bash: z.object({
    command: z.string(),
  }),
  read_file: z.object({
    path: z.string(),
    limit: z.number().int().positive().optional(),
  }),
  write_file: z.object({
    path: z.string(),
    content: z.string(),
  }),
  edit_file: z.object({
    path: z.string(),
    old_text: z.string(),
    new_text: z.string(),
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

function safePath(relativePath: string) {
  const resolved = path.resolve(WORKSPACE_ROOT, relativePath);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(`${WORKSPACE_ROOT}${path.sep}`)) {
    throw new Error(`Path escapes workspace: ${relativePath}`);
  }
  return resolved;
}

function truncate(text: string, maxChars = 4000) {
  return text.length > maxChars ? `${text.slice(0, maxChars - 3)}...` : text;
}

async function runBash(command: string) {
  const dangerous = ["rm -rf /", "sudo ", "shutdown", "reboot", "> /dev/"];
  if (dangerous.some((entry) => command.includes(entry))) {
    return "Error: Dangerous command blocked.";
  }

  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd: WORKSPACE_ROOT,
      timeout: 120_000,
      maxBuffer: 1024 * 1024,
    });
    const output = `${stdout}${stderr}`.trim();
    return output ? truncate(output, 10_000) : "(no output)";
  } catch (error) {
    if (error instanceof Error) {
      return `Error: ${error.message}`;
    }
    return "Error: Unknown shell failure.";
  }
}

async function readFile(relativePath: string, limit?: number) {
  try {
    const filePath = safePath(relativePath);
    const text = await fs.readFile(filePath, "utf8");
    const lines = text.split("\n");
    const finalLines =
      typeof limit === "number" && limit < lines.length
        ? [...lines.slice(0, limit), `... (${lines.length - limit} more lines)`]
        : lines;
    return truncate(finalLines.join("\n"), 12_000);
  } catch (error) {
    if (error instanceof Error) {
      return `Error: ${error.message}`;
    }
    return "Error: Unknown read failure.";
  }
}

async function writeFile(relativePath: string, content: string) {
  try {
    const filePath = safePath(relativePath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, "utf8");
    return `Wrote ${content.length} bytes to ${relativePath}`;
  } catch (error) {
    if (error instanceof Error) {
      return `Error: ${error.message}`;
    }
    return "Error: Unknown write failure.";
  }
}

async function editFile(relativePath: string, oldText: string, newText: string) {
  try {
    const filePath = safePath(relativePath);
    const content = await fs.readFile(filePath, "utf8");
    if (!content.includes(oldText)) {
      return `Error: Text not found in ${relativePath}`;
    }
    await fs.writeFile(filePath, content.replace(oldText, newText), "utf8");
    return `Edited ${relativePath}`;
  } catch (error) {
    if (error instanceof Error) {
      return `Error: ${error.message}`;
    }
    return "Error: Unknown edit failure.";
  }
}

async function runTool(name: string, rawArgs: string) {
  if (name === "bash") {
    const args = toolArgsSchema.bash.parse(JSON.parse(rawArgs));
    return runBash(args.command);
  }

  if (name === "read_file") {
    const args = toolArgsSchema.read_file.parse(JSON.parse(rawArgs));
    return readFile(args.path, args.limit);
  }

  if (name === "write_file") {
    const args = toolArgsSchema.write_file.parse(JSON.parse(rawArgs));
    return writeFile(args.path, args.content);
  }

  if (name === "edit_file") {
    const args = toolArgsSchema.edit_file.parse(JSON.parse(rawArgs));
    return editFile(args.path, args.old_text, args.new_text);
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

export async function runCompatCodingAgent(messages: ChatMessage[]): Promise<AgentReply> {
  const client = createClient();
  const systemPrompt = [
    "You are a coding agent working inside the project workspace.",
    "Use tools to inspect files, edit files, and run commands.",
    "Prefer read_file, write_file, and edit_file for file operations.",
    "Use bash for listing directories, running tests, or checking git state.",
    "Never attempt destructive shell commands.",
    "Return valid JSON only in the final answer.",
    "The final JSON must use exactly this key: reply.",
    "Do not return markdown outside the JSON string value.",
  ].join(" ");

  const toolCalls: { turn: number; toolName: string; arguments: string }[] = [];
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "组装 coding agent 对话上下文",
      detail: "把系统提示和当前聊天历史合并，形成第一轮模型输入。",
      turn: 1,
      reason: "模型必须先看到上下文和 coding tools，才能判断要读文件、改文件还是运行命令。",
    },
  ];

  const conversation: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...toChatMessages(messages),
  ];

  for (let turn = 0; turn < 6; turn += 1) {
    steps.push({
      id: generateId(),
      kind: "plan",
      title: `执行模型第 ${turn + 1} 轮`,
      detail: "让模型决定：直接回答，还是调用某个 coding tool。",
      turn: turn + 1,
      reason: "每一轮都要先判断当前上下文是否足够；不够就调工具，足够就结束。",
    });

    const response = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      messages: conversation,
      tools: CODING_TOOLS.map((tool) => ({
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
      throw new Error("No assistant message returned from compatible coding model.");
    }

    if (message.tool_calls?.length) {
      conversation.push({
        role: "assistant",
        content: message.content ?? "",
        tool_calls: message.tool_calls,
      });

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
          reason: "模型判断当前上下文不足以直接回答，需要借助 coding tool 补充信息或执行动作。",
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
          reason: "工具结果不会直接跳给用户，而是先回填给模型，用于下一轮判断。",
          turnEndReason: "这一轮还没有结束，因为模型还需要基于工具结果再判断一次。",
        });

        conversation.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }

      continue;
    }

    if (!message.content) {
      throw new Error("Compatible coding model returned an empty final message.");
    }

    const parsed = parseStructuredContent(message.content);
    steps.push({
      id: generateId(),
      kind: "final",
      title: "返回 coding agent 结果",
      detail: "当前不再需要调用工具，直接返回最终回答。",
      turn: turn + 1,
      reason: "模型判断当前上下文已经足够，不再需要额外工具。",
      turnEndReason: "本轮在返回最终结果后结束，因为任务已经可交付。",
    });

    return {
      mode: "openai",
      message: {
        id: generateId(),
        role: "assistant",
        text: parsed.reply,
        steps,
        debug: {
          systemPrompt,
          toolsSnapshot: CODING_TOOLS.map((tool) => ({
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

  throw new Error("Compatible coding agent exceeded the maximum tool loop turns.");
}
