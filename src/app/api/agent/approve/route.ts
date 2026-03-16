import { generateId } from "ai";
import { NextResponse } from "next/server";
import { z } from "zod";

const requestSchema = z.object({
  title: z.string(),
  owner: z.string(),
  dueDate: z.string(),
  rationale: z.string(),
});

export async function POST(request: Request) {
  try {
    const draft = requestSchema.parse(await request.json());
    const timestamp = new Date().toISOString();

    return NextResponse.json({
      ok: true,
      createdTask: {
        id: generateId(),
        ...draft,
        status: "created",
        createdAt: timestamp,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
