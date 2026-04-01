# Tool Loop 01

## 主题

`agent = 模型 + 工具清单 + 循环决策 + 执行边界`

这是我当前阶段最重要的一条理解。只要这条不跑偏，后面再学 memory、workflow、multi-agent 时就不容易陷入“概念很多，但系统感很弱”的状态。

## 1. 我现在怎么理解 agent

可以把 agent 看成一个新人。

但这个新人不是天然就会做事，他要同时拿到三类东西：

1. 角色和任务
2. 工具清单
3. 执行边界

如果缺少这些中的任意一个，他都很容易跑偏。

所以 agent 不是“一个更聪明的聊天机器人”，而是：

`一个带着角色说明、工具说明和执行边界的模型，在循环里不断做决策。`

## 2. 四个核心组成

### 模型

模型负责理解输入、做判断、决定下一步。

它会反复判断：

- 当前信息够不够？
- 要不要调用工具？
- 如果调用工具，调用哪个？
- 拿到工具结果后，是否还要继续？
- 现在能不能结束？

所以模型不是“直接完成任务”，而是在 loop 里不断决策。

### 工具清单

工具不是模型自己发现的，而是我们注册进去的。

工具至少要告诉模型：

- 工具名
- 这个工具解决什么问题
- 需要什么参数

模型能看见的是“说明书”，看不见你的真实实现。

真实执行逻辑仍然在服务端代码里。

所以我现在理解：

`工具注册 = 把可调用能力的说明书暴露给模型`

不是把执行权交给模型。

### 循环决策

agent loop 的核心不是“多轮聊天”，而是：

`模型输出 -> 判断是否调工具 -> 执行工具 -> 回填结果 -> 再判断`

如果模型认为信息不够，就继续调工具。
如果模型认为任务已经可以交付，就结束 loop。

所以 loop 的本质是：

`不断判断当前上下文是否足够完成任务`

### 执行边界

这是最容易被忽略，但对工程最关键的一层。

不是所有动作都应该让 agent 直接执行。

比如：

- 创建任务
- 发邮件
- 改数据库
- 调用真实业务 API

这类动作如果风险较高，应该先让 agent 生成草案，再由人确认。

这就是 human in the loop。

所以我现在把执行边界理解为：

`不是限制 agent 智能，而是限制 agent 直接落地动作的权限。`

## 3. 我现在怎么理解 tool loop

我目前的理解可以整理成下面这段：

把 agent 看作一个新人，我们先给他一套工具，再交给他一个任务。
他会在 loop 里反复思考：

- 当前信息够不够
- 要不要使用工具
- 用哪个工具
- 工具返回后是否还要继续

如果最后他认为任务已经完成，不再需要工具，就退出 loop，把结果返回给我。

这段理解是对的。

我现在补一个更精确的版本：

`tool loop 不是为了显得复杂，而是为了在信息不足时，允许模型借助外部能力补足上下文，然后继续决策。`

## 4. 我现在怎么理解 human in the loop

human in the loop 不是 agent loop 的内部逻辑，而是套在外面的一层控制。

agent loop 解决的是：

`怎么完成任务`

human in the loop 解决的是：

`哪些动作不能让 agent 自己直接完成`

所以这两者不要混在一起。

我的当前理解是：

- loop 是模型和工具之间的闭环
- human in the loop 是人类对关键动作的审批边界

## 5. 当前项目里的对应关系

在当前这个 starter 里：

- 首页是学习入口
- `/learn/tool-loop` 是当前的 tool loop demo
- loop 的主实现主要在：
  - `src/lib/agent/compat-runner.ts`
  - `src/lib/agent/openai-runner.ts`
- 当前专题的路由封装在：
  - `src/app/learn/tool-loop/page.tsx`
  - `src/app/api/learn/tool-loop/chat/route.ts`
  - `src/app/api/learn/tool-loop/approve/route.ts`
- 工具注册主要在：
  - `src/lib/agent/tool-registry.ts`
- 可观察界面主要在：
  - `src/components/agent-starter.tsx`

当前我已经可以在界面上看到：

- tool 注册面板
- agent loop 时间线
- 为什么调用工具
- 为什么这一轮结束
- system prompt
- tools snapshot
- raw tool calls
- conversation snapshot

这意味着我已经不只是“听别人解释 agent”，而是在直接观察一个最小 agent 系统的运行方式。

## 6. 用结构图看当前 starter

先看整个系统的流转关系：

```mermaid
flowchart TD
    U["用户输入 chat"] --> UI["AgentStarter UI<br/>sendMessage"]
    UI --> CHAT["/api/learn/tool-loop/chat"]
    CHAT --> TL[runToolLoopDemo]
    TL --> RL[runLearningAgent]

    RL --> DECIDE{是否有 OPENAI_API_KEY}
    DECIDE -- 否 --> MOCK[runMockAgent]
    DECIDE -- 是 --> BASE{是否官方 OpenAI 端点}
    BASE -- 是 --> OA[runOpenAIAgent]
    BASE -- 否 --> COMPAT[runCompatAgent]

    MOCK --> RESP["返回 message + steps + debug"]
    OA --> RESP
    COMPAT --> RESP
    RESP --> UI

    UI --> APPROVE{用户是否确认草案}
    APPROVE -- 是 --> API2["/api/learn/tool-loop/approve"]
    API2 --> EXEC[approveToolLoopDraft]
    EXEC --> UI
    APPROVE -- 否 --> WAIT[停留在建议层]
```

这张图里最关键的不是“有几个文件”，而是两条边界：

- `chat` 链路负责“理解任务并生成建议”
- `approve` 链路负责“拿到人工确认后再执行动作”

也就是说：

`agent 负责产出建议，执行层负责落地动作。`

这正是当前 starter 最值得学的地方。

## 7. 用结构图看 mock runner 的 loop

`mock-runner.ts` 里的 loop 不是一个真正由模型驱动的循环，而是一个**被代码显式写出来的最小决策循环**。

可以先把它理解成下面这样：

```mermaid
flowchart TD
    A[读取最新用户消息] --> B[判断是否命中 glossary 术语]
    B -- 是 --> C[记录 step: 调用 lookupGlossary]
    C --> D[生成 glossary 结果]
    D --> E[记录 step: 收到 tool result]

    B -- 否 --> F[记录 step: 调用 searchDocs]
    F --> G[从本地 DOCS 里匹配片段]
    G --> H[记录 step: 收到 tool result]

    E --> I{是否是动作型请求}
    H --> I
    I -- 是 --> J[buildDraft]
    J --> K[记录 step: 调用 createTodoDraft]
    K --> L[记录 step: 收到 draft 结果]
    I -- 否 --> M[直接准备最终回答]

    L --> N[记录 final step]
    M --> N
    N --> O[返回 message + draft + steps + debug]
```

这个图有一个非常重要的点：

`mock runner 里的“调用工具”大多是在模拟调用，而不是把工具注册给真实模型后让模型决定。`

所以它不是在展示“模型的真实自主性”，而是在展示：

- 一次输入进来后，系统会经过哪些判断
- 哪些步骤应该出现在 loop timeline 里
- 工具结果为什么要先回到 agent 上下文
- 为什么动作类请求最后会停在草案，而不是直接执行

## 8. 我此刻最稳的总结

当前阶段，我最认同这句总结：

`agent = 模型 + 工具清单 + 循环决策 + 执行边界`

展开就是：

- 模型负责判断
- 工具清单负责暴露可用能力
- 循环决策负责不断补足上下文直到可交付
- 执行边界负责确保高风险动作不会被直接越权执行

## 9. 用四个工程维度重新看当前 starter

如果我要从工程角度看当前项目，我会先强制自己按下面四层拆：

1. 工具决策
2. 审批机制
3. 权限边界
4. 执行责任

它们分别不是一个意思。

### 工具决策

工具决策回答的问题是：

`当前任务要不要调工具，如果要，调哪个工具。`

在当前 starter 里，主要对应这些位置：

- `src/lib/agent/tool-registry.ts`
  - 定义模型“看得见”的工具说明书
  - 包括工具名、描述、参数、何时使用
- `src/lib/agent/openai-runner.ts`
  - 通过 system prompt + tools 把决策空间交给真实模型
- `src/lib/agent/compat-runner.ts`
  - 在每一轮请求模型后，判断是否返回 `tool_calls`
- `src/lib/agent/mock-runner.ts`
  - 用显式规则模拟“模型会如何决定是否调用工具”

所以我现在更精确地理解：

`工具决策层 = 决定是否借助外部能力补足上下文`

### 审批机制

审批机制回答的问题是：

`哪类动作必须先停下来，让人确认后才能继续。`

在当前 starter 里，主要对应这些位置：

- `src/lib/agent/mock-runner.ts`
  - 先生成 `draft`
  - 不直接创建真实任务
- `src/lib/agent/openai-runner.ts`
  - `createTodoDraft` 只产出草案
- `src/lib/agent/compat-runner.ts`
  - 最终结构化输出里允许出现 `suggestedDraft`
- `src/components/agent-starter.tsx`
  - `approveDraft()` 单独走确认链路
- `src/app/api/learn/tool-loop/approve/route.ts`
  - 只有进入 approve route 才算进入执行阶段

所以审批机制不是“多一个按钮”，而是：

`把建议层和执行层断开，再由人工把它们重新接上。`

### 权限边界

权限边界回答的问题是：

`模型到底能做到哪一层，不能越过哪一层。`

在当前 starter 里，最核心的边界就是：

- agent 可以：
  - 解释概念
  - 查询资料
  - 生成草案
- agent 不可以：
  - 在没有确认时直接创建真实任务

对应代码位置主要是：

- `src/lib/agent/tool-registry.ts`
  - `createTodoDraft` 的 purpose 就已经写明“生成草案，而不是直接执行”
- `src/components/agent-starter.tsx`
  - 前端只有拿到 draft 后，才展示确认入口
- `src/app/api/learn/tool-loop/chat/route.ts`
  - chat 链路只负责拿建议，不负责真实执行
- `src/app/api/learn/tool-loop/approve/route.ts`
  - approve 链路才是越过执行边界的入口

所以我现在会把权限边界理解成：

`不是工具有没有能力，而是系统允不允许模型直接落地动作。`

### 执行责任

执行责任回答的问题是：

`真正做动作的是谁，这个责任落在哪一层代码。`

在当前 starter 里，真正执行动作的不是 agent，而是服务端执行层：

- `src/lib/tool-loop/approve.ts`
  - 真正把 draft 变成 `createdTask`
- `src/app/api/learn/tool-loop/approve/route.ts`
  - 作为执行入口接收已批准数据
- `src/components/agent-starter.tsx`
  - 只是发起确认请求和展示结果，不负责真正执行

所以我现在能明确区分：

- agent 负责“提出建议”
- approve route 负责“接收授权”
- 执行函数负责“真正做事”

### 一张对照图

```mermaid
flowchart TD
    A["用户请求"] --> B["工具决策层<br/>是否调工具、调哪个"]
    B --> C["建议输出层<br/>解释 / 检索结果 / draft"]
    C --> D{"是否涉及高风险动作"}
    D -- "否" --> E["直接返回结果"]
    D -- "是" --> F["审批机制<br/>等待人工确认"]
    F --> G["执行入口"]
    G --> H["执行责任层<br/>真正调用后端动作"]
```

这张图帮助我强制区分：

- 工具决策不等于执行
- draft 不等于执行
- approve 不等于模型继续思考
- 真正执行动作的责任必须落在明确的后端代码里

## 10. 后续学习顺序

我后面适合按这个顺序继续学：

1. 先把 loop tool 看透
2. 再看 human in the loop
3. 再看 workflow 和 state
4. 再看 memory
5. 最后再碰 multi-agent

原因很简单：

如果单 agent 的 loop 都没看透，多 agent 只会把一个混乱拆成多个混乱。
