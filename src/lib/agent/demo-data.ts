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
