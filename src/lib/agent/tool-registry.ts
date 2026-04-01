export type ToolRegistryEntry = {
  name: string;
  purpose: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
  whenToUse: string;
};

export const LEARNING_TOOLS: ToolRegistryEntry[] = [
  {
    name: "searchDocs",
    purpose: "检索本地学习笔记中的相关片段",
    description: "Search the local learning notes and return relevant snippets.",
    whenToUse: "当用户问概念、架构、最佳实践，且当前上下文不足以直接回答时使用。",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "要检索的查询词。",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "lookupGlossary",
    purpose: "查询本地术语表中的短术语解释",
    description: "Look up a short learning term in the local glossary.",
    whenToUse: "当用户问 agent、loop、tool、approval 这类短术语时优先使用。",
    parameters: {
      type: "object",
      properties: {
        term: {
          type: "string",
          description: "要查询的术语。",
        },
      },
      required: ["term"],
    },
  },
  {
    name: "createTodoDraft",
    purpose: "生成待确认的动作草案，而不是直接执行",
    description: "Create a task draft but do not execute it.",
    whenToUse: "当用户提出需要后续执行的动作请求时使用，先生成草案交给人确认。",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "草案标题。",
        },
        owner: {
          type: "string",
          description: "负责人。",
        },
        dueDate: {
          type: "string",
          description: "截止时间说明。",
        },
        rationale: {
          type: "string",
          description: "为什么需要这个草案。",
        },
      },
      required: ["title", "owner", "dueDate", "rationale"],
    },
  },
];
