# Tool Loop 01

## 主题

`agent = 模型 + 工具清单 + 循环决策 + 执行边界`

这是我当前阶段最重要的一条理解。只要这条不跑偏，后面再学 memory、workflow、multi-agent 时就不容易陷入“概念很多，但系统感很弱”的状态。

## 相关文档

- [OpenAI Agent SDK 排查记录](./openai-agent-sdk-debugging.md)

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

### 用状态机看 compat runner

如果把 `src/lib/agent/compat-runner.ts` 单独拎出来看，它最像一个很小的状态机。

核心不是“模型一直在聊天”，而是：

- runner 先把当前上下文发给模型
- 模型返回“继续调工具”或“直接结束”
- runner 根据返回结构决定跳到下一个状态

可以画成下面这样：

```mermaid
stateDiagram-v2
    [*] --> BuildConversation
    BuildConversation --> RequestModel

    RequestModel --> ExecuteTools: message.tool_calls 存在
    RequestModel --> Finalize: 无 tool_calls 且有最终 content
    RequestModel --> Error: assistant message 为空

    ExecuteTools --> AppendAssistantToolCall
    AppendAssistantToolCall --> RunEachTool
    RunEachTool --> AppendToolResult
    AppendToolResult --> RequestModel

    Finalize --> ParseStructuredOutput
    ParseStructuredOutput --> ReturnAgentReply
    ReturnAgentReply --> [*]

    Error --> [*]
```

这张图对应代码里的含义是：

- `BuildConversation`
  - 组装 `systemPrompt + 历史 messages`
- `RequestModel`
  - 调 `chat.completions.create(...)`
- `ExecuteTools`
  - 说明模型这一轮没有结束，而是请求外部工具
- `AppendAssistantToolCall`
  - 把 assistant 的 `tool_calls` 先写回 `conversation`
- `RunEachTool`
  - 服务端逐个执行工具
- `AppendToolResult`
  - 把每个工具结果作为 `tool` message 回填
- `Finalize`
  - 说明模型认为当前上下文已经足够
- `ParseStructuredOutput`
  - 按 `outputSchema` 解析最终 JSON
- `ReturnAgentReply`
  - 返回前端可消费的 message、steps、debug

我现在会把 `compat-runner` 的 loop 记成一句更工程化的话：

`runner 不是在做任务本身，而是在驱动一个“请求模型 -> 执行工具 -> 回填上下文 -> 再请求模型”的状态机。`

### 为什么最终输出必须经过 output schema

这是我在理解 `compat-runner.ts` 时非常重要的一点。

在真实 agent 工程里：

- 模型输出的内容，不等于系统可以直接消费的数据
- prompt 里要求“返回 JSON”，不等于返回值真的稳定

所以 `compat-runner.ts` 里这层：

- 定义 `outputSchema`
- 调 `parseStructuredContent(...)`
- 最终执行 `outputSchema.parse(...)`

不是“再谨慎一点”，而是工程上必须要有的收口层。

我现在把这层理解为：

`模型输出是建议，schema 校验后的结果才是系统协议。`

#### 为什么不能直接相信模型内容

因为模型即使大方向正确，也仍然可能发生结构漂移：

- 字段缺失
- 字段名变化
- 类型错误
- 额外包一层 markdown 或 code fence
- 本来应该是 `null` 的字段，变成字符串或布尔值

也就是说：

“看起来像对的” 不等于 “程序可以稳定消费”。

#### output schema 解决的不是美观，而是稳定性

`outputSchema.parse(...)`` 解决的是：

- 拒绝不符合约定的数据结构
- 尽早暴露协议错误
- 避免前端或执行层建立在漂移输出上
- 强制模型在最终交付阶段收口到固定结构

所以我现在会区分：

- prompt 是软约束
- schema 是硬约束

两者都要有。

如果只有 prompt，没有 schema：

- 模型偶尔漂移时，错误会延迟到后面的渲染层、执行层甚至业务层才爆炸

如果只有 schema，没有 prompt：

- 模型更容易频繁生成不符合结构的输出

所以更稳的做法是：

`先用 prompt 引导，再用 schema 校验收口。`

#### 这层对高风险系统尤其重要

这一点在交易 agent、自动化执行 agent 里尤其重要。

如果没有结构化收口，常见的问题包括：

- 汇总字段漂移
- 数值和字符串混用
- 风险指标被模型“合理化改写”
- 同一份报告每次结构都不稳定

这类问题往往不是模型“不会做”，而是系统把“稳定协议”这件事错误地交给了模型。

所以我现在的一个重要工程结论是：

`不要让模型直接充当最终业务事实的定义者。`

更稳的方式是：

- 让代码定义结构
- 让模型在结构里填充内容
- 让 schema 负责验收最终结果

这样 agent 才更像一个可控系统，而不是一段偶尔成功的生成逻辑。

### 为什么 tool 参数也必须经过 input schema

如果说 `outputSchema.parse(...)` 是在保护“模型输出给应用”的边界，
那么 `toolArgsSchema.parse(...)` 保护的就是“模型调用工具”的边界。

在 `compat-runner.ts` 里，这层主要体现在：

- 定义 `toolArgsSchema`
- 在 `runTool(...)` 中先 `JSON.parse(rawArgs)`
- 再执行 `toolArgsSchema.xxx.parse(...)`

我现在把这层理解为：

`模型生成的 tool arguments，本质上仍然是不可信输入。`

也就是说：

- 模型说“我要调用这个工具”
- 不等于它给出的参数就一定合法

常见漂移包括：

- 缺字段
- 字段名拼错
- 类型错误
- 多传无关字段
- 把自然语言混进参数里

所以工具参数 parse 的意义不是“代码写得更整齐”，而是：

- 在工具执行前做最后一道协议校验
- 避免把模型文本直接当成函数输入
- 尽早暴露参数错误
- 防止工具层去猜测模型真正想表达什么

这在高风险系统里非常关键。

比如一个交易工具如果期望的是：

- `symbol`
- `side`
- `size`

那就不应该在执行层默默接受：

- `"btc"`
- `"long"`
- `"all in"`

然后再去“猜”它真正的意思。

更稳的做法是：

- 不符合 schema 就直接拒绝
- 让模型重试或让上层流程处理错误

所以我现在会把这两层放在一起记：

- `toolArgsSchema.parse(...)`
  - 保护“模型 -> 工具执行”的输入边界
- `outputSchema.parse(...)`
  - 保护“模型 -> 应用消费”的输出边界

也就是说：

`一个收口输入，一个收口输出。`

### 和 MCP 里的 inputSchema / outputSchema 是同一类概念

这一点也帮助我把当前 starter 和更大的 agent/tool 生态接起来。

在 MCP tool 里，常见的是：

- `inputSchema`
- `outputSchema`

在当前 starter 里，对应关系其实是一样的：

- `toolArgsSchema`
  - 本质上对应 tool 的 `inputSchema`
- `outputSchema`
  - 本质上对应 agent 最终输出的 `outputSchema`

所以我现在更统一地理解：

`schema 不是某个框架的语法细节，而是系统边界的协议定义。`

不管是：

- MCP tool
- OpenAI function calling
- Agents SDK
- LangChain / LangGraph tools
- 自己写的内部 agent service

只要一个模块要把结构化数据交给另一个模块，就应该先明确：

- 输入 schema 是什么
- 输出 schema 是什么

这也是我现在越来越认同的一点：

`agent 工程的稳定性，很多时候不取决于 prompt 写得多花，而取决于边界有没有被 schema 钉死。`

### tool description、system prompt、schema 各自负责什么

这是我现在必须刻意区分清楚的三层。

它们都和“让模型更稳定”有关，但职责并不一样，不能互相替代。

#### tool description

tool description 负责回答：

`这是什么工具，它解决什么问题，需要什么参数。`

它更像工具说明书。

在当前 starter 里，主要对应：

- `src/lib/agent/tool-registry.ts`

它负责把“可用能力”暴露给模型。

如果没有这层，模型连有哪些工具可以调用都不清楚。

但它不负责定义全局策略，也不负责硬约束输出结构。

#### system prompt

system prompt 负责回答：

`在这个具体产品里，模型应该以什么角色、按什么策略来工作。`

它更像全局工作原则。

在当前 starter 里，主要对应：

- `src/lib/agent/compat-runner.ts`
- `src/lib/agent/openai-runner.ts`

它负责定义：

- 这是一个 teaching agent
- 什么时候优先使用哪些工具
- 最终回答应该采用什么交付方式
- draft 为什么不能直接执行

如果没有这层，模型即使知道工具说明，也未必会按当前产品预期来决策。

但它仍然只是软约束。

#### schema

schema 负责回答：

`什么样的数据才算合法输入，什么样的数据才算合法输出。`

它更像接口合同和验收标准。

在当前 starter 里，主要对应：

- `toolArgsSchema`
- `outputSchema`

它不解释工具用途，也不定义产品角色。
它只定义边界上的合法结构。

所以我现在会把三者压缩成一句话：

`tool description 定义能力，system prompt 定义策略，schema 定义边界。`

#### 为什么三者不能互相替代

如果只有 tool description：

- 模型知道工具是什么
- 但不知道在这个产品里该采取什么整体策略

如果只有 system prompt：

- 模型知道你大概要它怎么做
- 但对单个工具的能力说明仍然不清晰

如果只有 prompt，没有 schema：

- 模型行为可能大方向正确
- 但输入输出仍然会发生结构漂移

如果只有 schema，没有 prompt：

- 协议可能稳定
- 但模型行为会更散、更笨、更不贴合产品意图

所以更稳的工程分工是：

- tool description：定义能力
- system prompt：定义策略
- schema：定义协议

这三层共同组成了当前 starter 里“可用但可控”的 agent 骨架。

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

## 10. 当前阶段还缺哪些知识点

对照 `START.md` 和 `learn-claude-code` 当前最相关的内容，我认为自己在 `tool loop` 阶段还应该继续补这些知识点。

### 1. 停止条件和 loop 控制

我现在已经理解：

- loop 要持续到模型不再请求工具
- runner 通过响应结构判断是否继续

但还需要继续补：

- 最大轮数为什么要限制
- tool call limit 为什么要限制
- 工具超时和失败后怎么处理

这部分对应：

- `START.md` 里的 guardrails
- `learn-claude-code` s01 里的 stop condition

### 2. tool dispatch 和工具注册解耦

我现在已经理解：

- 工具不是直接硬编码在 loop 里
- 更好的做法是“注册 + dispatch”

但还需要继续补：

- dispatch map 和 if/else 的差别
- 加工具时为什么 ideally 不该改 loop 主体
- 工具层如何做路径、安全和权限限制

这部分对应：

- `learn-claude-code` s02

### 3. tool result 回填后的上下文管理

我现在已经理解：

- `assistant(tool_calls)` 和 `tool(result)` 都要写回 conversation

但还需要继续补：

- 对话越来越长时，哪些内容必须保留
- 哪些内容可以压缩
- system prompt 被长上下文稀释时怎么办

这部分其实已经开始碰到 state / context management 的边界了。

### 4. 简单计划能力

当前 starter 已经有 draft 和 step timeline，
但还没有真正进入“带状态的任务计划”这一层。

下一步可以继续补：

- 多步任务为什么容易跑偏
- 为什么需要 todo / plan state
- 为什么同一时间只保留一个 `in_progress` 会更稳

这部分对应：

- `learn-claude-code` s03

### 5. 错误处理和失败分支

当前 starter 已经展示了主干 happy path，
但工程上还应该继续学：

- 工具参数不合法时怎么返回
- 工具执行失败时怎么反馈给模型
- 最终输出 parse 失败时怎么兜底
- 哪些错误应该重试，哪些应该直接终止

这部分是把 demo 推向真实系统前必须补的。

### 6. trace 和可观察性

当前 starter 已经有：

- steps
- debug payload
- tool calls snapshot
- conversation snapshot

但下一步还应该继续补：

- trace 应该记录哪些关键字段
- 什么样的 trace 才足够 debug 一个错误 loop
- 如何把 trace 和 eval 联系起来

这部分在 `START.md` 里已经被明确列为下一步重点。

### 7. guardrails 的最小实现

在当前阶段，我不需要马上学复杂 guardrails，
但应该先补最小的一组：

- max turns
- input schema
- output schema
- tool 参数校验
- 执行前人工确认

这其实就是当前 starter 可以继续强化的一条主线。

### 我现在对 tool loop 阶段的收敛理解

如果只看当前阶段，
我现在最值得继续补的不是 memory、multi-agent、MCP 编排，
而是下面这几个更扎实的工程点：

1. loop 停止条件
2. 工具 dispatch
3. 参数和输出 schema
4. context / state 管理
5. todo / plan state
6. trace / guardrails

只有这些先稳住，
后面再学 workflow、memory、multi-agent 才不会失去骨架。

## 11. 后续学习顺序

我后面适合按这个顺序继续学：

1. 先把 loop tool 看透
2. 再看 human in the loop
3. 再看 workflow 和 state
4. 再看 memory
5. 最后再碰 multi-agent

原因很简单：

如果单 agent 的 loop 都没看透，多 agent 只会把一个混乱拆成多个混乱。
