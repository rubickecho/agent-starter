# Agent Loop Flow

这份文档对应当前 `agent-starter` 的真实代码路径，重点解释：

- chat 之后消息如何流动
- loop 在哪里发生
- 什么时候调用工具
- 为什么“生成草案”和“执行动作”要拆开

## 1. 普通对话主流程

```mermaid
sequenceDiagram
    participant U as "User"
    participant UI as "agent-starter.tsx"
    participant API as "/api/agent/chat"
    participant S as "server.ts"
    participant R as "compat-runner.ts"
    participant M as "DashScope Chat Completions"
    participant T as "Local Tools"

    U->>UI: 输入消息
    UI->>UI: 追加 user message 到本地 messages
    UI->>API: POST messages
    API->>S: runLearningAgent(messages)
    S->>S: 判断使用 mock / openai / compat runner
    S->>R: runCompatAgent(messages)

    R->>R: 组装 system message 和 conversation
    loop 最多 5 轮
        R->>M: chat.completions.create(conversation, tools)
        M-->>R: assistant message

        alt 模型返回 tool_calls
            R->>T: 执行本地工具
            T-->>R: 返回工具结果
            R->>R: 把 assistant tool_calls 和 tool result 追加回 conversation
        else 模型返回最终内容
            R->>R: 解析 JSON 内容
            R-->>S: AgentReply
            S-->>API: AgentReply
            API-->>UI: JSON response
            UI->>UI: 追加 assistant message 到本地 messages
        end
    end
```

## 2. 普通对话的原理

这个 starter 里，真正的 loop 不在前端，而在 [`compat-runner.ts`](/Users/tangliangcheng/workspace/github/2026/agent-starter/src/lib/agent/compat-runner.ts)。

核心点是：

1. 前端只负责收集输入和展示输出。
2. 后端 runner 负责维护 `conversation`。
3. 模型每一轮都只有两个选择：
   - 继续调用工具
   - 结束并返回最终答案
4. 工具结果不会直接显示给用户，而是先回到模型，供下一轮决策使用。

所以 loop 的本质不是“模型一直思考”，而是：

`模型输出 -> 判断是否要工具 -> 执行工具 -> 把结果喂回模型 -> 再输出`

## 3. 工具调用分支

```mermaid
flowchart TD
    A["runner 收到完整 messages"] --> B["构造 conversation"]
    B --> C["请求模型"]
    C --> D{"是否有 tool_calls"}

    D -- "否" --> E["解析最终 JSON"]
    E --> F["生成 AgentReply"]

    D -- "是" --> G["读取 tool name 和 arguments"]
    G --> H{"工具名"}
    H -- "searchDocs" --> I["在本地 DOCS 中检索"]
    H -- "createTodoDraft" --> J["生成 TodoDraft"]
    I --> K["把 tool result 作为 tool message 追加回 conversation"]
    J --> K
    K --> C
```

## 4. 草案确认执行流程

这条路径和普通问答的区别是：模型不会直接做高风险动作，只会先产出草案。

```mermaid
sequenceDiagram
    participant U as "User"
    participant UI as "agent-starter.tsx"
    participant API1 as "/api/agent/chat"
    participant R as "compat-runner.ts"
    participant M as "Model"
    participant T as "createTodoDraft"
    participant API2 as "/api/agent/approve"

    U->>UI: 请求创建一个任务
    UI->>API1: POST messages
    API1->>R: runCompatAgent(messages)
    R->>M: 发送 conversation 和 tools
    M-->>R: 请求调用 createTodoDraft
    R->>T: 执行 createTodoDraft
    T-->>R: 返回 draft
    R->>M: 把 draft 结果回填给模型
    M-->>R: 返回最终 JSON, 包含 suggestedDraft
    R-->>API1: AgentReply with draft
    API1-->>UI: assistant message + draft
    UI->>UI: 渲染 Pending Approval 卡片

    U->>UI: 点击 Confirm And Execute
    UI->>API2: POST draft
    API2-->>UI: createdTask
    UI->>UI: 追加确认后的 assistant message
```

## 5. 为什么这也算 loop

“生成草案并确认执行”其实是两层 loop：

- 第一层是 agent loop
  - 用户请求
  - 模型决定调工具
  - 工具返回草案
  - 模型输出最终建议

- 第二层是 human-in-the-loop
  - 用户审查草案
  - 用户确认
  - 系统才执行

这就是 agent 工程里常说的 `human approval`。重点不是让模型更自由，而是把动作边界切清楚。

## 6. 当前代码里的关键文件

- [`agent-starter.tsx`](/Users/tangliangcheng/workspace/github/2026/agent-starter/src/components/agent-starter.tsx)
  - 前端消息状态
  - `sendMessage()`
  - `approveDraft()`

- [`chat/route.ts`](/Users/tangliangcheng/workspace/github/2026/agent-starter/src/app/api/agent/chat/route.ts)
  - chat API 入口
  - 参数校验
  - 错误返回

- [`server.ts`](/Users/tangliangcheng/workspace/github/2026/agent-starter/src/lib/agent/server.ts)
  - 根据环境决定走哪个 runner

- [`compat-runner.ts`](/Users/tangliangcheng/workspace/github/2026/agent-starter/src/lib/agent/compat-runner.ts)
  - 当前你实际在跑的 loop
  - 工具调用
  - 最终 JSON 解析

- [`approve/route.ts`](/Users/tangliangcheng/workspace/github/2026/agent-starter/src/app/api/agent/approve/route.ts)
  - 人工确认后的执行入口

## 7. 一句话总结

当前这套 starter 的 loop 可以概括为：

`前端收集消息 -> 后端 runner 驱动模型 -> 模型按需调工具 -> 工具结果回填给模型 -> 模型产出最终结构化结果 -> 前端渲染 -> 用户决定是否确认执行`
