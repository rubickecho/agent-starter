export default function Page() {
  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 lg:px-10">
      <div className="grain" />
      <div className="mx-auto max-w-6xl">
        <section className="card-surface rounded-[2rem] p-6 sm:p-8">
          <p className="mb-3 text-xs uppercase tracking-[0.32em] text-[var(--accent-strong)]">
            学习入口
          </p>
          <h1 className="display-face max-w-3xl text-4xl leading-tight sm:text-6xl">
            把 agent 的每个层次拆开学，而不是一开始就堆复杂概念
          </h1>
          <p className="mt-5 max-w-3xl text-base leading-7 text-[var(--muted)]">
            当前项目会把不同主题拆到独立路由里，方便你逐步学习，也方便后面回溯复习。
            第一站先把 tool loop 和 human in the loop 看透。
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <article className="rounded-[1.5rem] border border-[var(--border)] bg-[var(--panel-strong)] p-5">
              <p className="text-xs uppercase tracking-[0.26em] text-[var(--accent-strong)]">
                Demo 01
              </p>
              <h2 className="display-face mt-2 text-3xl">Tool Loop</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                观察模型如何看到工具、决定是否调用工具、接收工具结果，并最终结束 loop。
              </p>
              <a
                href="/learn/tool-loop"
                className="mt-5 inline-flex rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm text-white transition hover:bg-[var(--accent)]"
              >
                进入当前 Demo
              </a>
            </article>

            <article className="rounded-[1.5rem] border border-[var(--border)] bg-[var(--panel-strong)] p-5">
              <p className="text-xs uppercase tracking-[0.26em] text-[var(--accent-strong)]">
                Demo 02
              </p>
              <h2 className="display-face mt-2 text-3xl">Coding Agent</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                用 OpenAI Agents SDK 跑一个最小 coding agent，直接观察 bash、read_file、write_file、edit_file 的多工具分发。
              </p>
              <a
                href="/learn/coding-agent"
                className="mt-5 inline-flex rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm text-white transition hover:bg-[var(--accent)]"
              >
                进入 Coding Demo
              </a>
            </article>

            <article className="rounded-[1.5rem] border border-dashed border-[var(--border)] bg-[rgba(255,255,255,0.45)] p-5 md:col-span-2">
              <p className="text-xs uppercase tracking-[0.26em] text-[var(--accent-strong)]">
                Notes 01
              </p>
              <h2 className="display-face mt-2 text-3xl">学习笔记</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                当前阶段的核心理解已经整理成第 1 篇中文笔记，后续会继续按编号扩展。
              </p>
              <p className="mt-5 text-sm leading-6 text-[var(--ink)]">
                文件：`docs/tool-loop-01.md`
              </p>
            </article>
          </div>
        </section>
      </div>
    </main>
  );
}
