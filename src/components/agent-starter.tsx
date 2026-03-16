"use client";

import { generateId } from "ai";
import { startTransition, useState } from "react";

import type { ChatMessage, TodoDraft } from "@/lib/agent/types";

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: generateId(),
    role: "assistant",
    text: "这个 starter 会先让你看清 agent loop：用户输入、工具调用、草案生成、人工确认、最终执行。",
  },
];

const SUGGESTIONS = [
  "解释一下为什么单 agent 更适合入门？",
  "帮我创建一个本周完成 agent demo 的任务草案。",
  "trace 和 eval 在入门阶段各自解决什么问题？",
];

export function AgentStarter() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestDraft = [...messages].reverse().find((message) => message.draft)?.draft ?? null;

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    const nextMessages = [
      ...messages,
      {
        id: generateId(),
        role: "user" as const,
        text: trimmed,
      },
    ];

    startTransition(() => {
      setMessages(nextMessages);
      setInput("");
      setError(null);
    });

    setIsSending(true);

    // step2: 把用户输入的消息发给后端，后端会根据消息内容决定是返回一个简单回复，还是触发 agent 生成一个带草案的复杂回复。
    try {
      const response = await fetch("/api/agent/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: nextMessages,
        }),
      });

      if (!response.ok) {
        throw new Error("Agent request failed.");
      }

      const payload = await response.json();

      startTransition(() => {
        setMessages((current) => [...current, payload.message as ChatMessage]);
      });
    } catch (requestError) {
      const message =
        requestError instanceof Error ? requestError.message : "Unknown request error";
      setError(message);
    } finally {
      setIsSending(false);
    }
  }

  async function approveDraft(draft: TodoDraft) {
    setIsSending(true);
    setError(null);

    try {
      const response = await fetch("/api/agent/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(draft),
      });

      if (!response.ok) {
        throw new Error("Approval request failed.");
      }

      const payload = await response.json();
      const confirmation: ChatMessage = {
        id: generateId(),
        role: "assistant",
        text: `任务已创建：${payload.createdTask.title}。这一步刻意放在确认之后，避免 agent 直接越权执行。`,
      };

      startTransition(() => {
        setMessages((current) => [...current, confirmation]);
      });
    } catch (requestError) {
      const message =
        requestError instanceof Error ? requestError.message : "Unknown approval error";
      setError(message);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 lg:px-10">
      <div className="grain" />
      <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[0.92fr_1.08fr]">
        <section className="card-surface rounded-[2rem] p-6 sm:p-8">
          <p className="mb-3 text-xs uppercase tracking-[0.32em] text-[var(--accent-strong)]">
            Learn By Running
          </p>
          <h1 className="display-face max-w-xl text-4xl leading-tight sm:text-6xl">
            A minimal agent starter that keeps the loop visible.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[var(--muted)]">
            先跑通单 agent、两个工具和确认流，再去碰记忆、多 agent 和浏览器自动化。
            这是刻意克制，不是功能不够。
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            <InfoCard
              eyebrow="UI"
              title="Next.js"
              body="只做应用壳、页面和 API route，不把框架神化。"
            />
            <InfoCard
              eyebrow="Messages"
              title="AI SDK"
              body="先在 starter 里承担消息标识和交互层角色，后续再接入流式协议。"
            />
            <InfoCard
              eyebrow="Reasoning"
              title="Agents SDK"
              body="真正的 agent loop、tools 和 structured output 在这里。"
            />
          </div>

          <div className="mt-8 rounded-[1.5rem] border border-[var(--border)] bg-[var(--panel-strong)] p-5">
            <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
              What To Inspect
            </p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-[var(--muted)]">
              <li>1. 输入发给 `/api/agent/chat` 后，服务端如何决定 mock 还是真实 agent。</li>
              <li>2. 为什么 `createTodoDraft` 只生成草案，而不是直接写数据库。</li>
              <li>3. 确认按钮触发 `/api/agent/approve` 后，职责边界为什么更清楚。</li>
            </ul>
          </div>
        </section>

        <section className="card-surface flex min-h-[720px] flex-col rounded-[2rem] p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-2 pb-4">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
                Agent Console
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                没有 API key 也能先跑通流程；有 key 后自动切换真实 agent。
              </p>
            </div>
            <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-xs text-[var(--accent-strong)]">
              Single Agent First
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-2 py-5">
            {messages.map((message) => (
              <article
                key={message.id}
                className={`message-enter rounded-[1.4rem] border p-4 ${
                  message.role === "assistant"
                    ? "border-[var(--border)] bg-[var(--panel-strong)]"
                    : "ml-auto max-w-[88%] border-[var(--accent)] bg-[var(--accent-soft)]"
                }`}
              >
                <p className="mb-2 text-xs uppercase tracking-[0.26em] text-[var(--muted)]">
                  {message.role === "assistant" ? "Agent" : "You"}
                </p>
                <p className="text-sm leading-7 text-[var(--ink)]">{message.text}</p>

                {message.sources && message.sources.length > 0 ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {message.sources.map((source) => (
                      <span
                        key={source.id}
                        className="rounded-full border border-[var(--border)] px-3 py-1 text-xs text-[var(--muted)]"
                      >
                        {source.title}
                      </span>
                    ))}
                  </div>
                ) : null}

                {message.draft ? (
                  <DraftCard
                    draft={message.draft}
                    disabled={isSending}
                    onApprove={approveDraft}
                  />
                ) : null}
              </article>
            ))}

            {error ? (
              <div className="rounded-[1.2rem] border border-[#cf5b3d] bg-[#fff1ec] px-4 py-3 text-sm text-[#8c3412]">
                {error}
              </div>
            ) : null}
          </div>

          <div className="border-t border-[var(--border)] px-2 pt-4">
            <div className="mb-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => sendMessage(suggestion)}
                  disabled={isSending}
                  className="rounded-full border border-[var(--border)] px-3 py-2 text-left text-xs leading-5 text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--ink)] disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                // step1: 把输入的文本追加到 messages 里，触发 UI 更新，展示用户输入的消息。
                void sendMessage(input);
              }}
              className="rounded-[1.6rem] border border-[var(--border)] bg-[var(--panel-strong)] p-3"
            >
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="问一个概念，或者让 agent 先帮你生成一个待确认的行动草案。"
                rows={4}
                className="w-full resize-none border-0 bg-transparent px-1 py-1 text-sm leading-7 text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs tracking-[0.14em] text-[var(--muted)]">
                  {isSending ? "Working..." : "Ask, inspect, then confirm."}
                </p>
                <button
                  type="submit"
                  disabled={isSending || !input.trim()}
                  className="rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm text-white transition hover:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Send
                </button>
              </div>
            </form>

            {latestDraft ? (
              <p className="mt-3 text-xs leading-6 text-[var(--muted)]">
                当前存在一个待确认草案。故意保留这个显式状态，是为了让你看见 agent 和执行层之间的边界。
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  );
}

function InfoCard({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body: string;
}) {
  return (
    <article className="rounded-[1.4rem] border border-[var(--border)] bg-[var(--panel-strong)] p-4">
      <p className="text-xs uppercase tracking-[0.25em] text-[var(--accent-strong)]">{eyebrow}</p>
      <h2 className="display-face mt-2 text-2xl">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{body}</p>
    </article>
  );
}

function DraftCard({
  draft,
  disabled,
  onApprove,
}: {
  draft: TodoDraft;
  disabled: boolean;
  onApprove: (draft: TodoDraft) => Promise<void>;
}) {
  return (
    <div className="mt-4 rounded-[1.3rem] border border-[var(--border)] bg-white/70 p-4">
      <p className="text-xs uppercase tracking-[0.26em] text-[var(--success)]">Pending Approval</p>
      <h3 className="display-face mt-2 text-2xl">{draft.title}</h3>
      <div className="mt-3 grid gap-2 text-sm leading-6 text-[var(--muted)] sm:grid-cols-2">
        <p>Owner: {draft.owner}</p>
        <p>Due: {draft.dueDate}</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-[var(--ink)]">{draft.rationale}</p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => void onApprove(draft)}
        className="mt-4 rounded-full border border-[var(--success)] bg-[var(--success)] px-4 py-2 text-sm text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Confirm And Execute
      </button>
    </div>
  );
}
