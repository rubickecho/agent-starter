"use client";

import { generateId } from "ai";
import { startTransition, useState } from "react";

import { LEARNING_TOOLS } from "@/lib/agent/tool-registry";
import type { AgentStep, ChatMessage, TodoDraft } from "@/lib/agent/types";

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: generateId(),
    role: "assistant",
    text: "这个 starter 会让你直接看到 agent loop：用户输入、模型决策、工具调用、草案生成、人工确认和最终执行。",
  },
];

const SUGGESTIONS = [
  "解释一下为什么单 agent 更适合入门？",
  "帮我创建一个本周完成 agent demo 的任务草案。",
  "trace 和 eval 在入门阶段各自解决什么问题？",
  "请用 lookupGlossary 解释 agent 和 loop。",
  "请演示 createTodoDraft 工具，为学习 agent 制定一周计划。",
  "请演示 searchDocs 工具，看看本地笔记里有哪些关于 tool calling 的内容。",
];

export function AgentStarter() {
  return (
    <AgentStarterShell
      approveEndpoint="/api/learn/tool-loop/approve"
      chatEndpoint="/api/learn/tool-loop/chat"
    />
  );
}

export function AgentStarterShell({
  chatEndpoint,
  approveEndpoint,
}: {
  chatEndpoint: string;
  approveEndpoint: string;
}) {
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
      const response = await fetch(chatEndpoint, {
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
      const response = await fetch(approveEndpoint, {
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
        steps: [
          {
            id: generateId(),
            kind: "plan",
            title: "接收人工确认",
            detail: "用户明确点击确认，因此执行层现在被允许继续。",
            turn: 1,
            reason: "在确认之前，草案只能停留在建议层，不能直接变成真实动作。",
          },
          {
            id: generateId(),
            kind: "final",
            title: "执行已批准动作",
            detail: `通过审批接口创建“${payload.createdTask.title}”。`,
            turn: 2,
            reason: "系统已经拿到人工批准，现在可以从建议层进入执行层。",
            turnEndReason: "这一轮在动作完成后结束，因为审批链路已经闭合。",
          },
        ],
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
            边跑边学
          </p>
          <h1 className="display-face max-w-xl text-4xl leading-tight sm:text-6xl">
            一个把 loop 过程直接摊开给你看的最小 agent starter
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[var(--muted)]">
            先跑通单 agent、两个工具和确认流，再去碰记忆、多 agent 和浏览器自动化。
            这是刻意克制，不是功能不够。
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            <InfoCard
              eyebrow="界面层"
              title="Next.js"
              body="只负责应用壳、页面和 API route，不把框架神化。"
            />
            <InfoCard
              eyebrow="消息层"
              title="AI SDK"
              body="目前主要承担消息标识和交互层角色，后续可以继续接流式输出。"
            />
            <InfoCard
              eyebrow="推理层"
              title="Agents SDK"
              body="真正的 agent loop、tools 和 structured output 都围绕这里组织。"
            />
          </div>

          <div className="mt-8 rounded-[1.5rem] border border-[var(--border)] bg-[var(--panel-strong)] p-5">
            <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
              观察重点
            </p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-[var(--muted)]">
              <li>1. 输入发给 `/api/agent/chat` 后，服务端如何决定 mock 还是真实 agent。</li>
              <li>2. 为什么工具调用结果要先回到模型，而不是直接展示给用户。</li>
              <li>3. 为什么 `createTodoDraft` 只生成草案，而不是直接写数据库。</li>
              <li>4. 确认按钮触发 `/api/agent/approve` 后，职责边界为什么更清楚。</li>
            </ul>
          </div>

          <ToolRegistryPanel />
        </section>

        <section className="card-surface flex min-h-[720px] flex-col rounded-[2rem] p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-2 pb-4">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
                Agent 控制台
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                没有 API key 也能先跑通流程；有 key 后会自动切换到真实 runner。
              </p>
            </div>
            <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-xs text-[var(--accent-strong)]">
              先学单 Agent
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
                  {message.role === "assistant" ? "Agent" : "用户"}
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

                {message.steps && message.steps.length > 0 ? (
                  <LoopTrace steps={message.steps} />
                ) : null}

                {message.debug ? <MessageDebugger message={message} /> : null}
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
                  {isSending ? "处理中..." : "先提问，再观察 loop，最后再决定是否确认执行。"}
                </p>
                <button
                  type="submit"
                  disabled={isSending || !input.trim()}
                  className="rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm text-white transition hover:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  发送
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
      <p className="text-xs uppercase tracking-[0.26em] text-[var(--success)]">待确认草案</p>
      <h3 className="display-face mt-2 text-2xl">{draft.title}</h3>
      <div className="mt-3 grid gap-2 text-sm leading-6 text-[var(--muted)] sm:grid-cols-2">
        <p>负责人：{draft.owner}</p>
        <p>截止时间：{draft.dueDate}</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-[var(--ink)]">{draft.rationale}</p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => void onApprove(draft)}
        className="mt-4 rounded-full border border-[var(--success)] bg-[var(--success)] px-4 py-2 text-sm text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        确认并执行
      </button>
    </div>
  );
}

function LoopTrace({ steps }: { steps: AgentStep[] }) {
  return (
    <section className="mt-5 rounded-[1.35rem] border border-[var(--border)] bg-[rgba(255,255,255,0.72)] p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-[0.26em] text-[var(--accent-strong)]">
          Agent Loop
        </p>
        <p className="text-xs text-[var(--muted)]">{steps.length} 步</p>
      </div>
      <div className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <div key={step.id} className="grid grid-cols-[auto_1fr] gap-3">
            <div className="flex flex-col items-center">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-[11px] uppercase ${
                  step.kind === "tool-call"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : step.kind === "tool-result"
                      ? "border-[#205f4a33] bg-[#205f4a14] text-[var(--success)]"
                      : step.kind === "final"
                        ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]"
                        : "border-[var(--border)] bg-[var(--panel-strong)] text-[var(--muted)]"
                }`}
              >
                {index + 1}
              </div>
              {index < steps.length - 1 ? (
                <div className="mt-2 h-full min-h-6 w-px bg-[var(--border)]" />
              ) : null}
            </div>
            <div className="rounded-[1rem] border border-[var(--border)] bg-[var(--panel-strong)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-[var(--ink)]">{step.title}</span>
                <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                  第 {step.turn} 轮
                </span>
                {step.toolName ? (
                  <span className="rounded-full border border-[var(--border)] bg-white/70 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                    {step.toolName}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{step.detail}</p>
              {step.reason ? (
                <p className="mt-2 rounded-[0.9rem] bg-[rgba(196,95,45,0.08)] px-3 py-2 text-xs leading-6 text-[var(--accent-strong)]">
                  为什么这样做：{step.reason}
                </p>
              ) : null}
              {step.turnEndReason ? (
                <p className="mt-2 rounded-[0.9rem] bg-[rgba(32,95,74,0.08)] px-3 py-2 text-xs leading-6 text-[var(--success)]">
                  为什么这一轮结束：{step.turnEndReason}
                </p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ToolRegistryPanel() {
  return (
    <section className="mt-8 rounded-[1.6rem] border border-[var(--border)] bg-[var(--panel-strong)] p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
          工具注册面板
        </p>
        <p className="text-xs text-[var(--muted)]">{LEARNING_TOOLS.length} 个工具</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
        这里展示的是当前会暴露给模型的工具定义。模型能看见这些名称、用途、描述和参数 schema，
        但真正执行工具的代码仍然在服务端。
      </p>
      <div className="mt-4 max-h-[38rem] space-y-4 overflow-y-auto pr-1">
        {LEARNING_TOOLS.map((tool) => (
          <article
            key={tool.name}
            className="rounded-[1.25rem] border border-[var(--border)] bg-white/60 p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="display-face text-2xl">{tool.name}</h3>
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                function tool
              </span>
            </div>
            <p className="mt-2 text-sm leading-6 text-[var(--ink)]">{tool.purpose}</p>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              模型描述：{tool.description}
            </p>
            <p className="mt-2 rounded-[0.9rem] bg-[rgba(196,95,45,0.08)] px-3 py-2 text-xs leading-6 text-[var(--accent-strong)]">
              什么时候用：{tool.whenToUse}
            </p>
            <div className="mt-3 rounded-[1rem] border border-[var(--border)] bg-[rgba(255,255,255,0.72)] p-3">
              <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">
                参数 Schema
              </p>
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-[var(--ink)]">
{JSON.stringify(tool.parameters, null, 2)}
              </pre>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function MessageDebugger({ message }: { message: ChatMessage }) {
  if (!message.debug) {
    return null;
  }

  return (
    <details className="mt-5 rounded-[1.35rem] border border-[var(--border)] bg-[rgba(31,27,22,0.04)] p-4">
      <summary className="cursor-pointer list-none text-xs uppercase tracking-[0.26em] text-[var(--accent-strong)]">
        消息级调试抽屉
      </summary>
      <div className="mt-4 space-y-4">
        <div className="rounded-[1rem] border border-[var(--border)] bg-white/70 p-3">
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">System Prompt</p>
          <pre className="mt-2 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--ink)]">
{message.debug.systemPrompt}
          </pre>
        </div>

        <div className="rounded-[1rem] border border-[var(--border)] bg-white/70 p-3">
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">Tools Snapshot</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-[var(--ink)]">
{JSON.stringify(message.debug.toolsSnapshot, null, 2)}
          </pre>
        </div>

        <div className="rounded-[1rem] border border-[var(--border)] bg-white/70 p-3">
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">Raw Tool Calls</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-[var(--ink)]">
{JSON.stringify(message.debug.toolCalls, null, 2)}
          </pre>
        </div>

        <div className="rounded-[1rem] border border-[var(--border)] bg-white/70 p-3">
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">
            Conversation Snapshot
          </p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-[var(--ink)]">
{JSON.stringify(message.debug.conversationSnapshot, null, 2)}
          </pre>
        </div>
      </div>
    </details>
  );
}
