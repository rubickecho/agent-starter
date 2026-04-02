import { NextResponse } from "next/server";
import { z } from "zod";

import { runCodingAgent } from "@/lib/coding-agent/server";

const messageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
});

const requestSchema = z.object({
  messages: z.array(messageSchema).min(1),
});

export async function POST(request: Request) {
  try {
    const body = requestSchema.parse(await request.json());
    const reply = await runCodingAgent(body.messages);
    return NextResponse.json(reply);
  } catch (error) {
    const message =
      error instanceof Error
        ? [error.message, error.cause instanceof Error ? error.cause.message : ""]
            .filter(Boolean)
            .join(" | caused by: ")
        : "Unknown error";

    return NextResponse.json({ error: message }, { status: 400 });
  }
}
