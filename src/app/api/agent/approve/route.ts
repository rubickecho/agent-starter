import { NextResponse } from "next/server";
import { z } from "zod";

import { approveToolLoopDraft } from "@/lib/tool-loop/approve";

const requestSchema = z.object({
  title: z.string(),
  owner: z.string(),
  dueDate: z.string(),
  rationale: z.string(),
  requiresConfirmation: z.literal(true),
});

export async function POST(request: Request) {
  try {
    const draft = requestSchema.parse(await request.json());
    return NextResponse.json(await approveToolLoopDraft(draft));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
