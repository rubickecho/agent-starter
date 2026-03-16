import type { KnowledgeSnippet } from "@/lib/agent/types";

export const DOCS: KnowledgeSnippet[] = [
  {
    id: "tool-calling",
    title: "Tool Calling",
    summary:
      "让模型在需要时调用函数，避免把外部动作和知识硬塞进 prompt。",
  },
  {
    id: "approval-step",
    title: "Approval Step",
    summary:
      "高风险动作先生成草案，再交给用户确认，能显著降低误操作成本。",
  },
  {
    id: "eval-first",
    title: "Tracing And Eval",
    summary:
      "agent 的提升通常来自可观测性，而不是继续堆更长的 prompt。",
  },
];

export const GLOSSARY: Record<string, string> = {
  agent: "Agent 是一个会循环决定是否调用工具、是否继续以及是否结束的执行体。",
  loop: "Loop 是模型输出、工具执行、结果回填、再次决策的闭环。",
  tool: "Tool 是模型可以调用的外部能力，例如检索、查询或草案生成。",
  approval: "Approval 是把高风险动作先变成草案，再交给人确认的机制。",
};
