# OpenAI Agent SDK 排查记录

## 主题

这份文档记录了我在 `agent-starter` 里为 `coding-agent` 接入 OpenAI Agents SDK 时，遇到问题、排查问题、修复问题并最终跑通的一次完整过程。

这不是单纯的 bug 记录，而是一次很典型的 agent 工程学习案例。

我希望把这次经验沉淀成一句话：

`Agent 跑不通时，不要先怀疑“模型不行”，要先把 provider、tool schema、tracing、loop 上限、output 协议一层层拆开。`

---

## 1. 这次要做什么

目标很明确：

- 基于 OpenAI Agents SDK
- 在 `agent-starter` 中实现一个最小 coding agent
- 提供 4 个工具：
  - `bash`
  - `read_file`
  - `write_file`
  - `edit_file`
- 用它来学习 `Tools & Execution` 这一层

也就是说，这次不是在做一个生产级 coding agent，而是在做一个**学习型标准 SDK demo**。

---

## 2. 一开始遇到的表面问题

最早在页面里看到的是：

```text
POST /api/learn/coding-agent/chat 400
```

前端最初只显示：

```text
Coding agent request failed.
```

这类报错信息很弱，几乎没有排查价值。

所以第一步得到的结论是：

`学习型 agent demo 必须把真实错误透传出来，否则根本不知道卡在哪一层。`

---

## 3. 第一层问题：模型 provider 配置不可用

一开始 `.env` 里使用的是第三方 provider + 不可访问模型。

当时真实错误不是代码错误，而是：

```text
403 您无权访问 glm-5.1
```

这说明：

- 前端看到的 `400`
- 实际只是 route 对内部异常的统一包装
- 根因是 provider 侧没有模型权限

这一层得到的经验是：

`先确认 provider + model + api key 本身可用，再讨论 agent loop。`

如果这一层不通，后面的 agent 排查都没有意义。

---

## 4. 第二层问题：tracing 噪音误导判断

后来改成 OpenRouter 后，日志里又出现了：

```text
[non-fatal] Tracing client error 401
Incorrect API key provided ...
You can find your API key at https://platform.openai.com/account/api-keys
```

这非常容易误导人，让人误以为：

- 请求一定打到了官方 OpenAI
- `baseURL` 可能没生效
- `Agent` 实例化可能忽略了 provider

但后来结合官方文档和本地类型定义确认：

- OpenAI Agents SDK 支持自定义 client
- 也支持自定义 `OpenAIProvider`
- tracing 默认在服务端是开启的
- tracing export 使用的是 OpenAI 平台的逻辑，不等于主模型请求一定走官方 OpenAI

所以这条报错的真正含义是：

`tracing exporter 在用 OpenAI 平台凭证逻辑，而我当前拿的是 OpenRouter key。`

这不是主故障，而是噪音。

最终处理方式是：

- `setOpenAIAPI("chat_completions")`
- `setTracingDisabled(true)`
- `Runner({ tracingDisabled: true, ... })`

这一层得到的经验是：

`非 OpenAI 官方 key 场景下，先关 tracing，再排主链路。`

---

## 5. 第三层问题：compat 能跑，标准 SDK 跑不通

这次最重要的对比，是 `compat-runner` 和 `openai-runner` 的区别。

### compat 为什么能跑

`compat-runner` 里，我自己控制了：

- message 拼接
- tool schema 格式
- tool_calls 判断
- 工具执行
- tool result 回填
- 最终 JSON parse

它只要求第三方 provider 支持：

- `chat.completions`
- 基本的 `tool_calls`

所以兼容要求低。

### 标准 SDK 为什么更容易出问题

换成 OpenAI Agents SDK 之后，更多东西交给了 SDK：

- `Agent`
- `Runner`
- `tool()`
- `outputType`
- provider 适配层

这条路更标准，但也更依赖：

- provider 对 chat completions 协议的兼容度
- tool schema 的兼容度
- structured output 的兼容度
- SDK 和 provider 之间的细节匹配

这次我最终确认：

`不是标准 SDK 不能用，而是它比 compat 模式更敏感。`

---

## 6. 第四层问题：不是 baseURL 问题，而是 tool schema 问题

这次最容易误判的地方，是怀疑：

`new Agent({ ... })` 会不会忽略自定义 baseURL？

后来通过两种方式确认不是：

1. 本地类型定义和源码里，`OpenAIProvider` 明确支持：
   - `apiKey`
   - `baseURL`
   - `openAIClient`

2. 官方文档也明确支持：
   - `setDefaultOpenAIClient(new OpenAI({ baseURL, apiKey }))`
   - 或自定义 `modelProvider`

也就是说：

`Agent 本身不是根因。`

真正的突破点来自“最小复现”：

- 只给 `bash` 工具时，标准 SDK + OpenRouter 可以正常运行
- `bash + read_file + write_file + edit_file` 一起时，就会 `400 Provider returned error`

再继续二分后发现：

- `bash + write_file` 可以
- `bash + edit_file` 可以
- `bash + read_file` 不行

再继续缩小后，最终定位到：

`read_file` 里的可选数字参数 limit 会触发 provider error`

也就是：

```ts
{
  path: string,
  limit?: number
}
```

这份 schema 在 OpenRouter 这条兼容链路上不稳定。

最终修复方式：

- 在标准 SDK 路径下，把 `read_file` 的输入 schema 收缩成只保留 `path`
- 不再暴露 `limit`

这一层得到的经验是：

`provider 兼容问题经常不是“整个 SDK 不支持”，而是某一个具体 tool schema 触发了不兼容。`

---

## 7. 第五层问题：structured output 不是第一优先级

一开始 `openai-runner` 里还带了：

- `outputType`
- 最终结构化输出 parse

但在第三方兼容 provider 场景里，这会再增加一个变量。

所以这次选择的策略是：

- 先把主目标收缩成：`tool loop 跑通`
- 暂时不把 structured output 作为第一优先级
- 最终输出先回到纯文本

这并不是否定 schema，而是工程顺序问题：

`先跑通 loop，再补 structured output，比一开始同时卡在两个变量里更稳。`

---

## 8. 第六层问题：Max turns exceeded

当 agent 能正常跑后，新的问题出现了：

```text
Max turns (10) exceeded
```

这个错误出现在：

- 第一次问：`用 bash 查看 git status，并告诉我当前工作区状态。`
- 第二次继续问：`检查修改内容，生成 git commit message`

这里的关键认识是：

`这不是报错，而是 runner 的停止机制在生效。`

也就是说：

- 不是系统坏了
- 是 agent 在 10 轮内没有自行收敛
- runner 强制终止了 loop

这正好是学习 tool loop 最有价值的部分。

---

## 9. 关于 Max turns，我后来修错过一次

我曾经做过一次偏产品化的修复：

- 对 `git commit message` 场景做特判
- 收窄工具面
- 限制它只走轻量 git inspection 路径

这种做法对于产品稳定性是有帮助的，但不适合当前目标。

因为当前目标是：

`学习 agent loop，而不是把某个任务场景调成最省 token 的产品行为。`

所以后来我把这层特判撤掉了。

---

## 10. 学习模式下更合理的修法

后来我认同了这样一个区分：

### 产品模式

- `maxTurns` 可以比较保守
- 再加 task-specific guardrails
- 追求稳定、低成本、低波动

### 学习模式

- 不应该过早写大量场景特判
- 应该保留通用工具面
- 允许模型多走几轮
- 重点观察为什么它还在继续调用工具

因此最终调整为：

- 恢复统一工具面：
  - `bash`
  - `read_file`
  - `write_file`
  - `edit_file`
- 去掉 commit-message 特判
- 把：

```ts
runner.run(agent, input, { maxTurns: 50 })
```

显式写出来

这一层得到的经验是：

`学习型 demo 和产品型 agent，不应该用同一套“收口标准”。`

---

## 11. 这次最终保留下来的有效修复

这次最终保留的，不是所有尝试，而是这些真正有价值的修复：

1. `chat_completions`
   - 显式使用 `setOpenAIAPI("chat_completions")`

2. 关闭 tracing
   - `setTracingDisabled(true)`
   - `Runner({ tracingDisabled: true, ... })`

3. 使用 `OpenAIProvider`
   - `OpenAIProvider({ apiKey, baseURL, useResponses: false })`

4. 收缩 `read_file` 的 schema
   - 标准 SDK + OpenRouter 路径下，只保留 `path`

5. 暂时不用 `outputType`
   - 先把 loop 跑通

6. 放宽 `maxTurns`
   - 对学习模式更合理

---

## 12. 这次最重要的工程收获

如果让我把这次经验压缩成几条固定认知，我会记下面这些。

### 1. 排查 agent 要按层拆

顺序应该是：

1. provider / model / api key 是否可用
2. tracing 是否在制造噪音
3. 标准 SDK 路径还是 compat 路径
4. tool schema 是否有兼容问题
5. output schema 是否额外增加了变量
6. loop 是真的不收敛，还是上限太低

### 2. compat 能跑，不代表标准 SDK 不行

更准确的理解是：

`compat 更宽容，标准 SDK 更敏感。`

### 3. 不要一上来就怀疑“整个 SDK 不兼容”

很多时候真正的问题只是：

- 某个工具 schema
- 某个可选字段
- 某个 tracing 配置
- 某个 output 配置

### 4. 学习 demo 和产品 agent 目标不同

学习 demo 重点是：

- 观察 loop
- 观察工具选择
- 观察停止条件

产品 agent 重点才是：

- 稳定
- 成本
- 权限
- 收口

### 5. Max turns 不是 bug

它更像是：

`runner 在告诉你：这个 agent 还没有学会在合理轮数内收敛。`

---

## 13. 当前结论

到这一步，我对这条路线的判断是：

`OpenAI Agents SDK + OpenRouter + learning-mode coding agent 是可行的。`

但前提是要接受两件事：

1. 它不是官方 OpenAI 直连环境，所以兼容细节需要自己摸
2. 学习模式下，为了观察 loop，应该允许比产品模式更宽的探索空间

所以当前这个 demo 的意义不是：

“证明某个 provider 100% 完美兼容”

而是：

`让我真正看到：标准 SDK 的 agent loop 是如何在工具、provider、schema、turn limit 这些约束下工作的。`

---

## 14. 后续可以继续学什么

下一步我认为最值得继续补的，不是换 SDK，而是把这几个点做成可观察能力：

- 在 debug 里展示 `maxTurns`
- 展示这次实际用了多少轮
- 展示工具调用序列
- 对比“学习模式”和“产品模式”的不同配置

这样这个 coding-agent demo 就不只是“能跑”，而是真的能帮助理解 agent loop。
