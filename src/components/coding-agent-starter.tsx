"use client";

import { generateId } from "ai";
import { startTransition, useState } from "react";

import { CODING_TOOLS } from "@/lib/coding-agent/tool-registry";
import type { AgentStep, ChatMessage } from "@/lib/agent/types";

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: generateId(),
    role: "assistant",
    text: "这个专题会让你观察一个基于 OpenAI Agents SDK 的最小 coding agent：模型如何在 bash、read_file、write_file、edit_file 之间做决策。",
  },
];

const SUGGESTIONS = [
  "读取 package.json 并总结当前项目依赖。",
  "用 bash 查看 git status，并告诉我当前工作区状态。",
  "读取 src/lib/agent/openai-runner.ts 的前 80 行。",
  "创建一个 docs/coding-agent-notes.md，写入 3 条学习要点。",
  "把 README 里一段英文标题改成中文。",
];

export function CodingAgentStarter() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

    try {
      const response = await fetch("/api/learn/coding-agent/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: nextMessages,
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof payload?.error === "string" ? payload.error : "Coding agent request failed.",
        );
      }

      startTransition(() => {
        setMessages((current) => [...current, payload.message as ChatMessage]);
      });
    } catch (requestError) {
      const message =
        requestError instanceof Error ? requestError.message : "Unknown coding agent error";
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
            Coding Agent
          </p>
          <h1 className="display-face max-w-xl text-4xl leading-tight sm:text-6xl">
            OpenAI Agents SDK coding agent
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[var(--muted)]">
            这里不再演示审批流，而是聚焦 Tools & Execution 这一层：模型怎样选择工具，服务端怎样真正执行工具。
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            <InfoCard eyebrow="Loop" title="Agents SDK" body="用官方 Agent + tool 机制跑最小 coding loop。" />
            <InfoCard eyebrow="Tools" title="4 个 Coding Tools" body="bash、read_file、write_file、edit_file。" />
            <InfoCard eyebrow="Boundary" title="Workspace Only" body="文件工具只允许访问当前项目工作区。" />
          </div>

          <div className="mt-8 rounded-[1.5rem] border border-[var(--border)] bg-[var(--panel-strong)] p-5">
            <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
              观察重点
            </p>
            <ul className="mt-4 space-y-3 text-sm leading-6 text-[var(--muted)]">
              <li>1. 模型什么时候更偏向用 read_file，而不是 bash + cat。</li>
              <li>2. 为什么工具说明和执行 handler 必须分层。</li>
              <li>3. 为什么 write_file 和 edit_file 虽然都能改文件，但边界不同。</li>
              <li>4. 为什么工具结果要先回到模型，而不是直接拼成最终答复。</li>
            </ul>
          </div>

          <ToolRegistryPanel />
        </section>

        <section className="card-surface flex min-h-[720px] flex-col rounded-[2rem] p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-2 pb-4">
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-[var(--accent-strong)]">
                Coding 控制台
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                如果没有 API key，会退回 mock 说明；有 key 后会进入真实多工具 agent。
              </p>
            </div>
            <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-xs text-[var(--accent-strong)]">
              Tools & Execution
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
                {message.steps && message.steps.length > 0 ? <LoopTrace steps={message.steps} /> : null}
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
                  onClick={() => void sendMessage(suggestion)}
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
                void sendMessage(input);
              }}
              className="rounded-[1.6rem] border border-[var(--border)] bg-[var(--panel-strong)] p-3"
            >
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="让 coding agent 读文件、改文件或执行命令，然后观察它如何在多个工具之间做选择。"
                rows={4}
                className="w-full resize-none border-0 bg-transparent px-1 py-1 text-sm leading-7 text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs tracking-[0.14em] text-[var(--muted)]">
                  {isSending ? "处理中..." : "先观察工具选择，再分析执行边界。"}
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
          </div>
        </section>
      </div>
    </main>
  );
}

function InfoCard({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return (
    <article className="rounded-[1.4rem] border border-[var(--border)] bg-[var(--panel-strong)] p-4">
      <p className="text-xs uppercase tracking-[0.25em] text-[var(--accent-strong)]">{eyebrow}</p>
      <h2 className="display-face mt-2 text-2xl">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{body}</p>
    </article>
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
              {index < steps.length - 1 ? <div className="mt-2 h-full min-h-6 w-px bg-[var(--border)]" /> : null}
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
              {/* {step.reason ? (
                <p className="mt-2 rounded-[0.9rem] bg-[rgba(196,95,45,0.08)] px-3 py-2 text-xs leading-6 text-[var(--accent-strong)]">
                  为什么这样做：{step.reason}
                </p>
              ) : null}
              {step.turnEndReason ? (
                <p className="mt-2 rounded-[0.9rem] bg-[rgba(32,95,74,0.08)] px-3 py-2 text-xs leading-6 text-[var(--success)]">
                  为什么这一轮结束：{step.turnEndReason}
                </p>
              ) : null} */}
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
        <p className="text-xs text-[var(--muted)]">{CODING_TOOLS.length} 个工具</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
        这里展示的是当前 coding agent 会暴露给模型的工具定义。模型只看见名字、描述和参数 schema，
        真正执行 bash、读写文件和精确编辑的逻辑仍然在服务端。
      </p>
      <div className="mt-4 max-h-[38rem] space-y-4 overflow-y-auto pr-1">
        {CODING_TOOLS.map((tool) => (
          <article key={tool.name} className="rounded-[1.25rem] border border-[var(--border)] bg-white/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="display-face text-2xl">{tool.name}</h3>
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                function tool
              </span>
            </div>
            <p className="mt-2 text-sm leading-6 text-[var(--ink)]">{tool.purpose}</p>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">模型描述：{tool.description}</p>
            <p className="mt-2 rounded-[0.9rem] bg-[rgba(196,95,45,0.08)] px-3 py-2 text-xs leading-6 text-[var(--accent-strong)]">
              什么时候用：{tool.whenToUse}
            </p>
            <div className="mt-3 rounded-[1rem] border border-[var(--border)] bg-[rgba(255,255,255,0.72)] p-3">
              <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">参数 Schema</p>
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
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--muted)]">Conversation Snapshot</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-6 text-[var(--ink)]">
{JSON.stringify(message.debug.conversationSnapshot, null, 2)}
          </pre>
        </div>
      </div>
    </details>
  );
}
