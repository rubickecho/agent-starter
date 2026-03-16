# Agent Starter

一个用于学习 `Next.js + Vercel AI SDK + OpenAI Agents SDK` 的最小 starter。

## 你会学到什么

- UI 如何把用户输入送到 agent
- agent 如何决定要不要调用工具
- 为什么“创建草案”和“最终执行”要拆成两步
- 没有 API Key 时，如何先用 mock agent 把流程跑通

## 目录结构

- `src/app/page.tsx`：页面入口
- `src/components/agent-starter.tsx`：聊天 UI 和确认流
- `src/app/api/agent/chat/route.ts`：agent 聊天接口
- `src/app/api/agent/approve/route.ts`：人工确认后的执行接口
- `src/lib/agent/openai-runner.ts`：真实 OpenAI Agents SDK 入口
- `src/lib/agent/compat-runner.ts`：第三方 OpenAI 兼容模型的稳定 runner
- `src/lib/agent/mock-runner.ts`：本地 mock，用来理解流程

## 快速开始

1. 进入目录：

```bash
cd /Users/tangliangcheng/workspace/github/2026/agent-starter
```

2. 安装依赖：

```bash
npm install
```

3. 复制环境变量：

```bash
cp .env.example .env.local
```

4. 可选：填入以下环境变量

- `OPENAI_API_KEY`
- `OPENAI_BASE_URL`
- `OPENAI_MODEL`

不填也能运行，但会走 mock agent。兼容 OpenAI API 的第三方模型也可以直接接进来。

说明：

- 官方 OpenAI 端点默认走 `OpenAI Agents SDK`
- 第三方 OpenAI 兼容端点默认走 `compat runner`

这样做是为了降低兼容层在 `tool calling + structured output` 组合上的不稳定性。

5. 启动：

```bash
npm run dev
```

## 学习顺序

1. 先读 `src/components/agent-starter.tsx`
2. 再读 `src/app/api/agent/chat/route.ts`
3. 然后看 `src/lib/agent/mock-runner.ts`
4. 最后看 `src/lib/agent/openai-runner.ts`

这个顺序是故意的：先理解交互，再理解 agent，再理解真实 SDK。
