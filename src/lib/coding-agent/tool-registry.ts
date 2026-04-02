import type { ToolRegistryEntry } from "@/lib/agent/tool-registry";

export const CODING_TOOLS: ToolRegistryEntry[] = [
  {
    name: "bash",
    purpose: "运行受限 shell 命令，用于列目录、查看 git 状态、执行测试或其他终端操作",
    description: "Run a shell command inside the project workspace.",
    whenToUse: "当任务需要列目录、运行命令、查看状态或执行测试时使用。",
    parameters: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "要执行的 shell 命令。",
        },
      },
      required: ["command"],
    },
  },
  {
    name: "read_file",
    purpose: "读取工作区内文件内容",
    description: "Read a file from the workspace.",
    whenToUse: "当任务需要查看源码、配置或文档内容时使用。",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "相对工作区根目录的文件路径。",
        },
      },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    purpose: "在工作区内创建或覆盖文件",
    description: "Create or overwrite a file in the workspace.",
    whenToUse: "当任务需要新建文件或用完整内容覆盖文件时使用。",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "相对工作区根目录的文件路径。",
        },
        content: {
          type: "string",
          description: "写入文件的完整内容。",
        },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "edit_file",
    purpose: "对工作区内文件做一次精确文本替换",
    description: "Replace an exact text snippet in a workspace file.",
    whenToUse: "当任务只需要做一处精确修改，而不是重写整个文件时使用。",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "相对工作区根目录的文件路径。",
        },
        old_text: {
          type: "string",
          description: "要被替换的原始文本，必须精确匹配。",
        },
        new_text: {
          type: "string",
          description: "替换后的文本。",
        },
      },
      required: ["path", "old_text", "new_text"],
    },
  },
];
