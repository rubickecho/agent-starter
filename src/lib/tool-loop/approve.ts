import { generateId } from "ai";

import type { TodoDraft } from "@/lib/agent/types";

export async function approveToolLoopDraft(draft: TodoDraft) {
  const timestamp = new Date().toISOString();

  return {
    ok: true,
    createdTask: {
      id: generateId(),
      ...draft,
      status: "created",
      createdAt: timestamp,
    },
  };
}
