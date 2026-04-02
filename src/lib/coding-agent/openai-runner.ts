import { exec } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { generateId } from "ai";
import {
  Agent,
  OpenAIProvider,
  Runner,
  setOpenAIAPI,
  setTracingDisabled,
  tool,
} from "@openai/agents";
import { z } from "zod/v3";

import { CODING_TOOLS } from "@/lib/coding-agent/tool-registry";
import type { AgentReply, AgentStep, ChatMessage } from "@/lib/agent/types";

const execAsync = promisify(exec);
const WORKSPACE_ROOT = process.cwd();
setOpenAIAPI("chat_completions");
setTracingDisabled(true);

const runner = new Runner({
  tracingDisabled: true,
  modelProvider: new OpenAIProvider({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
    useResponses: false,
  }),
});

const bashSchema = z.object({
  command: z.string(),
});

const readSchema = z.object({
  path: z.string(),
});

const writeSchema = z.object({
  path: z.string(),
  content: z.string(),
});

const editSchema = z.object({
  path: z.string(),
  old_text: z.string(),
  new_text: z.string(),
});

const bashParameters = {
  type: "object" as const,
  properties: {
    command: { type: "string" },
  },
  required: ["command"] as ("command")[],
  additionalProperties: false as const,
};

const readParameters = {
  type: "object" as const,
  properties: {
    path: { type: "string" },
  },
  required: ["path"] as ("path")[],
  additionalProperties: false as const,
};

const writeParameters = {
  type: "object" as const,
  properties: {
    path: { type: "string" },
    content: { type: "string" },
  },
  required: ["path", "content"] as ("path" | "content")[],
  additionalProperties: false as const,
};

const editParameters = {
  type: "object" as const,
  properties: {
    path: { type: "string" },
    old_text: { type: "string" },
    new_text: { type: "string" },
  },
  required: ["path", "old_text", "new_text"] as ("path" | "old_text" | "new_text")[],
  additionalProperties: false as const,
};

function buildTranscript(messages: ChatMessage[]) {
  return messages.map((message) => `${message.role.toUpperCase()}: ${message.text}`).join("\n");
}

function safePath(relativePath: string) {
  const resolved = path.resolve(WORKSPACE_ROOT, relativePath);
  if (
    resolved !== WORKSPACE_ROOT &&
    !resolved.startsWith(`${WORKSPACE_ROOT}${path.sep}`)
  ) {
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

export async function runOpenAICodingAgent(messages: ChatMessage[]): Promise<AgentReply> {
  const systemPrompt = `
You are a coding agent working inside the project workspace.
Use tools to inspect files, edit files, and run commands.
Prefer read_file, write_file, and edit_file for file operations.
Use bash for listing directories, running tests, or checking git state.
Never attempt destructive shell commands.
Be concise and report what you inspected or changed.
  `.trim();

  const toolCalls: { turn: number; toolName: string; arguments: string }[] = [];
  const steps: AgentStep[] = [
    {
      id: generateId(),
      kind: "plan",
      title: "整理 coding agent 输入",
      detail: "把聊天记录整理成 transcript，并将 coding tools 暴露给模型。",
      turn: 1,
      reason: "模型需要先看到上下文和工具说明，才能判断该读文件、改文件还是运行命令。",
    },
  ];

  const bashTool = tool({
    name: CODING_TOOLS[0].name,
    description: CODING_TOOLS[0].description,
    parameters: bashParameters,
    execute: async (input) => {
      const { command } = bashSchema.parse(input);
      toolCalls.push({ turn: 2, toolName: "bash", arguments: JSON.stringify({ command }) });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 bash",
        detail: `执行命令：${command}`,
        turn: 2,
        toolName: "bash",
        reason: "模型判断需要通过 shell 获取目录、状态或运行命令。",
      });
      const result = await runBash(command);
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 bash 结果",
        detail: truncate(result, 400),
        turn: 2,
        toolName: "bash",
        reason: "shell 输出先回填给模型，再由模型决定是否继续调用其他工具。",
        turnEndReason: "这一轮不会立即结束，因为模型还要基于 bash 输出继续判断。",
      });
      return result;
    },
  });

  const readTool = tool({
    name: CODING_TOOLS[1].name,
    description: CODING_TOOLS[1].description,
    parameters: readParameters,
    execute: async (input) => {
      const { path: filePath } = readSchema.parse(input);
      toolCalls.push({
        turn: 2,
        toolName: "read_file",
        arguments: JSON.stringify({ path: filePath }),
      });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 read_file",
        detail: `读取文件：${filePath}`,
        turn: 2,
        toolName: "read_file",
        reason: "模型需要先看源码或配置内容，再决定下一步。",
      });
      const result = await readFile(filePath);
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 read_file 结果",
        detail: truncate(result, 400),
        turn: 2,
        toolName: "read_file",
        reason: "文件内容先回填给模型，避免直接把原始工具输出当最终答案。",
        turnEndReason: "这一轮不会立即结束，因为模型还要继续推理。",
      });
      return result;
    },
  });

  const writeTool = tool({
    name: CODING_TOOLS[2].name,
    description: CODING_TOOLS[2].description,
    parameters: writeParameters,
    execute: async (input) => {
      const { path: filePath, content } = writeSchema.parse(input);
      toolCalls.push({
        turn: 3,
        toolName: "write_file",
        arguments: JSON.stringify({ path: filePath, content }),
      });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 write_file",
        detail: `写入文件：${filePath}`,
        turn: 3,
        toolName: "write_file",
        reason: "模型判断需要创建或覆盖文件。",
      });
      const result = await writeFile(filePath, content);
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 write_file 结果",
        detail: result,
        turn: 3,
        toolName: "write_file",
        reason: "写入结果先回到模型，让模型决定是否还要验证或继续修改。",
        turnEndReason: "这一轮不会立即结束，因为模型可能还要验证写入结果。",
      });
      return result;
    },
  });

  const editTool = tool({
    name: CODING_TOOLS[3].name,
    description: CODING_TOOLS[3].description,
    parameters: editParameters,
    execute: async (input) => {
      const { path: filePath, old_text: oldText, new_text: newText } = editSchema.parse(input);
      toolCalls.push({
        turn: 3,
        toolName: "edit_file",
        arguments: JSON.stringify({ path: filePath, old_text: oldText, new_text: newText }),
      });
      steps.push({
        id: generateId(),
        kind: "tool-call",
        title: "调用 edit_file",
        detail: `修改文件：${filePath}`,
        turn: 3,
        toolName: "edit_file",
        reason: "模型判断当前只需要做一处精确替换，而不是整文件重写。",
      });
      const result = await editFile(filePath, oldText, newText);
      steps.push({
        id: generateId(),
        kind: "tool-result",
        title: "收到 edit_file 结果",
        detail: result,
        turn: 3,
        toolName: "edit_file",
        reason: "修改结果会回填给模型，模型可以继续验证或结束任务。",
        turnEndReason: "这一轮不会立即结束，因为模型可能还要继续检查。",
      });
      return result;
    },
  });

  const agent = new Agent({
    name: "CodingStarterAgent",
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    instructions: systemPrompt,
    tools: [bashTool, readTool, writeTool, editTool],
  });

  const result = await runner.run(agent, buildTranscript(messages), { maxTurns: 99 });
  const finalOutput =
    typeof result.finalOutput === "string"
      ? result.finalOutput
      : JSON.stringify(result.finalOutput);
  steps.push({
    id: generateId(),
    kind: "final",
    title: "返回 coding agent 结果",
    detail: "模型不再请求工具，返回最终结构化文本。",
    turn: 4,
    reason: "模型判断当前上下文已经足够，不需要继续调工具。",
    turnEndReason: "本轮在返回最终结果后结束，因为任务已经可交付。",
  });

  return {
    mode: "openai",
    message: {
      id: generateId(),
      role: "assistant",
      text: finalOutput,
      steps,
      debug: {
        systemPrompt,
        toolsSnapshot: CODING_TOOLS.map((toolEntry) => ({
          name: toolEntry.name,
          description: toolEntry.description,
          parameters: toolEntry.parameters,
        })),
        toolCalls,
        conversationSnapshot: [
          { role: "system", content: systemPrompt },
          ...messages.map((message) => ({
            role: message.role,
            content: message.text,
          })),
        ],
      },
    },
  };
}
