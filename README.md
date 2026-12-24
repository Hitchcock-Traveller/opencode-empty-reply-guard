# empty-reply-guard

一个 [opencode](https://opencode.ai) 插件：**每次调用模型之前，把“空的助手步骤”从请求里清出去**，防止整个会话因为一条空消息而永久卡死。

- 适用版本：opencode 1.19.5（钩子名和加载行为是从该版本二进制里核实出来的，换版本请先跑一遍测试）
- 零依赖：单个文件 `empty-reply-guard.js`
- 只改“发出去的请求”，不改任何已存盘的历史

## 它防的是什么

现象：某个会话突然**秒回空白**，之后在里面发什么都一样，界面或日志里是这一条错：

```
the message at position N with role 'assistant' must not be empty
```

成因（在 9 个真实会话里逐条核实过）：Kimi（`kimi-coding/k3.1-pro`）的流式请求有时刚发出一个空的思考段就断了。opencode 会在**同一条助手消息里重试**，但断掉的那半截（`step-start` + 空的 `reasoning`）被留了下来；如果没触发重试，整条消息就只有这半截。下一次请求把它当成一条“没有内容的助手消息”发出去，Kimi 接口直接拒绝（HTTP 400）。这条空消息永远留在会话历史里，所以之后每一次请求都被拒。

2026-11-26 到 2026-12-22 之间，至少有 9 个会话死在这上面。完整事故记录见 `docs/incident-2026-12-22.md`。

## 它怎么工作

opencode 在每次调模型前会触发 `experimental.chat.messages.transform` 钩子，把即将发送的消息数组交给插件（压缩上下文那条路也会经过它）。本插件在这个钩子里做两件事：

1. **整条没有内容的助手消息**：不放进请求。
2. **一条助手消息里，某个步骤没有内容**（断掉的半截）：把这个步骤去掉，保留其余步骤。

以下内容一律不动：有文字的步骤、有工具调用的步骤、有非空思考内容或带签名的思考的步骤、插件不认识的部件类型、压缩摘要消息、所有用户消息。清理只作用于即将发出的请求，**数据库里的原始记录一个字节都不改**。

插件从不抛错：遇到任何意料之外的输入，消息原样放行（fail open）。

## 安装

```bash
python install.py            # 复制到 opencode 全局插件目录；已有的不同版本会先备份成 .bak-<时间>
python install.py --check    # 校验：已安装的文件和仓库里的是否逐字节一致（一致则退出码 0）
```

默认目录是 `~/.config/opencode/plugins/`，可用环境变量 `OPENCODE_PLUGINS_DIR` 改。

当前仓库里的插件是 `empty-reply-guard.js`，sha256
`43eb48f30a2c2f4938ef168d02dee5dded93c5dac9d884dfe25ba01938d2816e`。
2026-12-24 在最终插件上运行 `python install.py --check`，退出码 0，输出 `IDENTICAL`。

**生效时间**：opencode 只在进程启动时读插件。已经在运行的窗口不受影响，需要由你自己重开窗口；本仓库的脚本不会结束任何进程。

**回滚**：在插件目录里新建一个空文件 `empty-reply-guard.off` 再重开窗口（插件加载后不注册任何钩子）；或者把 `empty-reply-guard.js` 改名。

## 怎么确认它在工作

日志文件：`~/.agents/logs/empty-reply-guard.log`（环境变量 `EMPTY_REPLY_GUARD_LOG` 可改）。写得很稀疏：

```
… LOADED session=- message=empty-reply-guard enabled v2 opencode-hook=experimental.chat.messages.transform
… CALL   session=- message=- first_transform messages=7
… TRIM   session=ses_xxx message=msg_xxx aborted_steps steps=1 parts=2      ← 去掉了一个断掉的步骤
… REMOVE session=ses_xxx message=msg_xxx empty_parts                        ← 一条空消息没放进请求
… STATS  session=- message=- calls=500 removed=3 trimmed=5                  ← 每 500 次调用一行
```

出现 `TRIM` 或 `REMOVE`，就说明它刚好拦下一次本来会被拒的请求。

## 测试（三层 + 探针）

以下结果都在**最终插件**（sha256 `43eb48f30a2c2f4938ef168d02dee5dded93c5dac9d884dfe25ba01938d2816e`）上重跑过，原始输出在
`C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\ZB-run\`（`1.out`–`9c.out`、`REPORT.md`）。

| 层 | 命令 | 验证什么 | 需要什么 | 当前结果 | 耗时 |
|---|---|---|---|---|---|
| 单元测试 | `node --test test/unit/test_empty_reply_guard.mjs` | 插件自己的每个函数：什么算内容、整条空的删除、半截步骤的裁剪、正常消息一个字节不变、畸形输入不抛错、导出约定 | Node 22+ | 35 tests / 35 pass / 0 fail，退出码 0（`2.out`） | 秒级 |
| 判分器自检 | `node exam/grade.mjs --selftest` | 判分设施本身：真实插件通过 36 题标准答卷、各种假插件被抓住、无效/争议考卷不给通过结论 | Node 22+ | `GRADER SELFTEST: PASS`，退出码 0（`3.out`） | 秒级 |
| 集成测试 | `python test/integration/run.py` | 插件和 opencode 的加载器、启动流程能否配合：新进程里能加载、不破坏启动，并与“不放插件”的对照逐项一致 | 本机 opencode，不需要密钥 | `INTEGRATION: PASS`，退出码 0（`4.out`） | 约 3.5 分钟 |
| 端到端测试 | `python test/e2e/run.py all` | 模拟真实使用：真实命令行、真实模型、带着毛病消息的会话能正常得到回复；全新正常会话不受影响 | 本机 opencode + 一个会拒绝空助手消息的真实模型（默认 Kimi） | `END-TO-END: PASS`，退出码 0（`5.out`：s1、s2、fresh 均 `reply='OK'`） | 约 3 分钟 |
| 探针 P4 | `python exam/probe.py P4` | 类型为空字符串的部件被保留并原样发出后，Kimi 是否仍正常回复 | 本机 opencode + Kimi | `P4 empty-type-step exit=0 55s reply='OK' fixes_logged=0`，退出码 0（`6.out`） | 约 1 分钟 |

三层测试和探针都用退出码表示结果，`0` 为通过。

**单元测试**的夹具 `test/unit/fixtures/real.json` 是那 9 个真实事故消息的**结构副本**（文字、思考、工具输入输出全部换成占位符，只保留部件类型、空与非空、步骤边界），外加约 800 条真实正常消息作为反例。

**集成测试**把配置、数据、缓存目录全部重定向到临时目录，并去掉所有 `*API_KEY*` / `*TOKEN*` / `*SECRET*` 环境变量，不会读写你的真实会话。它跑三个版本做对照：不放插件、本仓库的插件、以及现场生成的坏版本（多导出一个函数）。

**端到端测试**会在 opencode 的数据库里建两个只含一句问候和一条带毛病消息的临时会话（没有任何任务内容），跑完后只删除带这些前缀的记录：`python test/e2e/seed_scratch.py show` 可以随时查看。

## 盲考（JSON 考卷）

考题由另外三个模型家族出，**出题人看不到插件源码**：只给 `exam/exam_brief.md` 和契约说明，要求写出输入消息、期望的删除/裁剪/保留结果，以及两个“没有防护就会被拒”的会话和一个正常会话。三份考卷都是 JSON：

- `exam/papers/kimi-k3.1-pro-chunked.json`（30 题）
- `exam/papers/deepseek-v4-pro.json`（31 题）
- `exam/papers/minimax-m4-chunked.json`（30 题）

共 91 题。判分只按出题人写的期望机械比对，并先过 `exam/validate.mjs` 校验考卷本身是否符合契约（A3 等条款）；不符合契约的题记为“无效”并跳过，不当作插件失败，也不算通过。

最终判分命令：

```bash
node exam\grade.mjs --exclude-invalid-cases --oracle exam\oracles\kimi\index.mjs --oracle exam\oracles\round4\deepseek.mjs --json exam\papers\kimi-k3.1-pro-chunked.json exam\papers\deepseek-v4-pro.json exam\papers\minimax-m4-chunked.json
```

结果（退出码 0，`ZB-run\7.out`）：**85 PASS / 0 FAIL / 6 excluded / 0 disputed（共 91 题）**，结论行 `EXAM: ALL GRADED CASES PASS`。

| 考卷 | PASS | FAIL | excluded | disputed | 被跳过的题 |
|---|---:|---:|---:|---:|---|
| Kimi（30 题） | 29 | 0 | 1 | 0 | case 16 `p4-17-missing-and-nonstring-types` |
| DeepSeek（31 题） | 28 | 0 | 3 | 0 | case 15 `missing-type-nonstring-type-empty-assistant-removed`、case 16 `unknown-type-vs-missing-type-trim`、case 26 `c3-27-unknown-and-missing-type-parts` |
| MiniMax（30 题） | 28 | 0 | 2 | 0 | case 16 `p4-missing-and-nonstring-types-are-empty`、case 24 `p5-nonobject-parts` |
| 合计（91 题） | **85** | **0** | **6** | **0** | 6 题均违反 A3（无法分类的消息必须整条保留） |

**注意：不是 91 题全部通过。** 被跳过的是 6 道不符合契约的题（出题人的期望违反 A3），既不算插件通过也不算失败。逐题结果见 `exam/results/`。

用于交叉检查的两份参照实现（各自独立按契约写出，先过 36 题标准答卷闸门才被采用）：

- `exam/oracles/kimi/index.mjs`（第七轮）— 36/36 过闸，**采用**；
- `exam/oracles/round4/deepseek.mjs`（第四轮）— 36/36 过闸，**采用**；
- `exam/oracles/deepseek/index.mjs`（第七轮）— 只通过 **21/36**，被闸门拒绝，**未用于交叉检查**；
- MiniMax 没有交参照实现。

## 随机差分

用带种子的生成器构造随机 JSON 输入，分别交给插件和每份过闸参照实现，比较原地修改后的消息数组（值签名）：

```bash
node exam\diff.mjs --count 2000 --seed 20261224 --oracle exam\oracles\kimi\index.mjs --oracle exam\oracles\round4\deepseek.mjs
```

结果（退出码 0，`ZB-run\8b.out`，报告 `exam/results/diff-20261224-2000.json`）：

- 共 **2000 组**输入，seed `20261224`；
- 对 `exam/oracles/kimi/index.mjs`：**0 组分歧**；
- 对 `exam/oracles/round4/deepseek.mjs`：**0 组分歧**；
- 总分歧组 0 / 2000。

**范围仅限 JSON 输入。** 这个差分不宣称覆盖所有未知类型或 JavaScript 模块边界。

## 现场考试

把三份考卷里规定的会话（每份考卷 3 个会话，其中 2 个 poisoned、1 个 healthy）原样写进数据库，用真实命令行和 3 个真实模型跑：

```bash
python exam\live.py exam\papers\<考卷>.json --models kimi-coding/k3.1-pro,zhipu-coding/glm-5.4,deepseek/deepseek-flash
```

结果（退出码均为 0，`ZB-run\9a.out`、`9b.out`、`9c.out`）：

- 3 份考卷 × 3 个会话 × 3 个模型 = **27 个打分行全部 PASS**（0 FAIL、0 INCONCLUSIVE、0 BLOCKED），每行 `attempts=1`，无需重跑；
- 模型：`kimi-coding/k3.1-pro`、`zhipu-coding/glm-5.4`、`deepseek/deepseek-flash`；
- 每份考卷另有 3 个 `PREFLIGHT` 健康对照行（共 9 个），**不计入 27 个打分行**；
- 插件 sha256：`43eb48f30a2c2f4938ef168d02dee5dded93c5dac9d884dfe25ba01938d2816e`；
- 每次运行都删除了本次创建的临时会话（每份 `removed 12 session(s) created by this run`）。

## 没验证什么（已知限度）

- **JavaScript 模块考卷的判分没有设施支持。** 需要 JS 对象才能表达的情形——冻结数组、抛异常的访问器、带隐藏状态的值等——不由盲考判分设施覆盖，只由作者自己的单元测试和判分器自检覆盖。
- **规范评审开到第七轮没有定稿。** `exam/facility/spec.md` 是草稿（文件顶部标了 `DRAFT, not ratified by the review meeting`，其中 H–L 节都是草稿）；四到七轮均未过会，会议记录原样留档在 `exam/facility/rounds/`。
- **MiniMax 没有交参照实现。** 随机差分只对两份过闸参照实现（Kimi 第七轮 + DeepSeek 第四轮）做过。
- **现场考试只看回复与插件日志的修复计数，不比较保留下来的 part 内容。** 因此 27/27 PASS 说明真实会话能正常回复、插件日志计数与预期一致，**不等于所有契约都已证明**；契约层面的验证依赖单元测试、判分器自检、盲考判分和随机差分，且这些验证有上面列出的范围限制。

## opencode 升级之后要重跑什么

opencode 升级后如果钩子名或调用方式变了，插件会静默失效。升级之后至少重跑：

```bash
node --test test\unit\test_empty_reply_guard.mjs
node exam\grade.mjs --selftest
python test\integration\run.py
python install.py --check
```

如果改过插件或升级后行为不同，再跑 `python test\e2e\run.py all`、`python exam\probe.py P4`，并把三份盲考判分与随机差分重跑一遍。所有命令退出码都应为 0（`install.py --check` 应输出 `IDENTICAL`）。

## 改插件时必须知道的两条约定

1. **模块只能默认导出插件函数本身，不能有其它导出。** opencode 1.19.5 会把每个导出的函数都当成插件入口去调用。2026-12-22 的一个草稿多导出了几个辅助函数，新进程启动即崩。辅助函数挂在插件函数的 `__test` 属性上供测试使用。
2. **必须用 ESM 写法**（`export default …`）。2026-11-30 的草稿用了 CommonJS，opencode 报 `Plugin export is not a function`，从未生效。

改动之后请把三层测试都跑一遍，再用 `python install.py` 安装并 `--check`。

## 已知局限

- 它消除的是“一条空步骤弄死整个会话”这个后果；**流为什么会在开头断掉**没有查明（日志里没有记录）。
- 拒绝空助手消息这个行为只在 Kimi 上观察到过；插件对所有模型都生效，对不拒绝的模型无影响。
- 只作用于经过该钩子的请求。opencode 内部不经过这个钩子的模型调用不在覆盖范围内。
- 钩子契约是在 1.19.5 的二进制里核实的；opencode 升级后如果钩子名或调用方式变了，插件会静默失效。升级后请重跑上面列出的命令。
- 2026-12-23 起收窄了验证范围：不再继续打磨“JavaScript 模块考卷”的判分规范；规范的 H–L 节是草稿，未定稿。

## 仓库结构

```
empty-reply-guard.js          插件本体（唯一需要安装的文件）
install.py                    安装 / 校验
test/unit/                    单元测试 + 真实事故的结构夹具
test/integration/run.py       集成测试（隔离环境，三版本对照）
test/e2e/                     端到端测试（造临时会话、真实命令行跑、自动清理）
test/test_live.py             现场考试脚本的本地测试
test/facility/                会议脚本的本地测试
docs/incident-2026-12-22.md   事故记录：证据、时间线、两版草稿失败的原因、最终结果
exam/                         盲考与判卷链：考卷 papers/、判分器 grade.mjs / validate.mjs /
                              oracle.mjs / diff.mjs / live.py / probe.py、参照实现 oracles/、
                              会议脚本与七轮记录 facility/、结果 results/
HANDOFF-20261222.md           交接记录（含最终状态）
COMMAND-PLAN-20261222.md      分窗口派单计划与收尾计划
```
