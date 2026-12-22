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

2026-11-26 到 2026-12-22 之间，至少有 9 个会话死在这上面。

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

## 测试（三层）

| 层 | 命令 | 验证什么 | 需要什么 | 耗时 |
|---|---|---|---|---|
| 单元测试 | `node --test test/unit/test_empty_reply_guard.mjs` | 插件自己的每个函数：什么算内容、整条空的删除、半截步骤的裁剪、正常消息一个字节不变、畸形输入不抛错、导出约定 | Node 22+ | 秒级 |
| 集成测试 | `python test/integration/run.py` | 插件和 opencode 的加载器、启动流程能否配合：新进程里能加载、不破坏启动，并与“不放插件”的对照逐项一致 | 本机 opencode，不需要密钥 | 约 3.5 分钟 |
| 端到端测试 | `python test/e2e/run.py all` | 模拟真实使用：真实命令行、真实模型、带着毛病消息的会话能正常得到回复；全新正常会话不受影响 | 本机 opencode + 一个会拒绝空助手消息的真实模型（默认 Kimi） | 约 1.5 分钟 |

三层都用退出码表示结果，`0` 为通过。

**单元测试**的夹具 `test/unit/fixtures/real.json` 是那 9 个真实事故消息的**结构副本**（文字、思考、工具输入输出全部换成占位符，只保留部件类型、空与非空、步骤边界），外加约 800 条真实正常消息作为反例。

**集成测试**把配置、数据、缓存目录全部重定向到临时目录，并去掉所有 `*API_KEY*` / `*TOKEN*` / `*SECRET*` 环境变量，不会读写你的真实会话。它跑三个版本做对照：不放插件、本仓库的插件、以及现场生成的坏版本（多导出一个函数）。

**端到端测试**会在 opencode 的数据库里建两个只含一句问候和一条带毛病消息的临时会话（没有任何任务内容），跑完后只删除带这些前缀的记录：`python test/e2e/seed_scratch.py show` 可以随时查看。

## 改插件时必须知道的两条约定

1. **模块只能默认导出插件函数本身，不能有其它导出。** opencode 1.19.5 会把每个导出的函数都当成插件入口去调用。2026-12-22 的一个草稿多导出了几个辅助函数，新进程启动即崩。辅助函数挂在插件函数的 `__test` 属性上供测试使用。
2. **必须用 ESM 写法**（`export default …`）。2026-11-30 的草稿用了 CommonJS，opencode 报 `Plugin export is not a function`，从未生效。

改动之后请把三层测试都跑一遍，再用 `python install.py` 安装并 `--check`。

## 已知局限

- 它消除的是“一条空步骤弄死整个会话”这个后果；**流为什么会在开头断掉**没有查明（日志里没有记录）。
- 拒绝空助手消息这个行为只在 Kimi 上观察到过；插件对所有模型都生效，对不拒绝的模型无影响。
- 只作用于经过该钩子的请求。opencode 内部不经过这个钩子的模型调用不在覆盖范围内。
- 钩子契约是在 1.19.5 的二进制里核实的；opencode 升级后如果钩子名或调用方式变了，插件会静默失效。升级后请重跑集成测试和端到端测试。

## 仓库结构

```
empty-reply-guard.js          插件本体（唯一需要安装的文件）
install.py                    安装 / 校验
test/unit/                    单元测试 + 真实事故的结构夹具
test/integration/run.py       集成测试（隔离环境，三版本对照）
test/e2e/                     端到端测试（造临时会话、真实命令行跑、自动清理）
docs/incident-2026-12-22.md   事故记录：证据、时间线、两版草稿失败的原因
```
