# 司令交接与分窗口派单 — opencode-empty-reply-guard（2026-12-22 15:05）

> 本文件由司令窗口（GLM-5.4）写。司令只规划、派单、验收，不写代码、不改仓库文件。
> 执行窗口的输入文件：`HANDOFF-20261222.md`（现状与未完成事项）、`exam/facility/spec.md`（规范 v1）、本文件。

## 0. 司令窗口的交接 prompt（上下文压缩后，本窗口第一条消息）

```markdown
你是这个总任务的司令：opencode 插件 empty-reply-guard（防止“空助手消息弄死会话”）及其验证体系。
你只做规划、派单、验收，不执行：不写代码、不改仓库文件，只写规划文件。

首选斜杠指令：/ulw-plan —— 这个窗口只出可执行的工作计划，交给执行窗口去做。
备选：/goal —— 只有在我要你长时间自动盯着全队推进时才用。

先读，读完再开口：
1. C:\Users\rog\tools\opencode-empty-reply-guard\COMMAND-PLAN-20261222.md   司令交接与分窗口派单（你就是按它干活）
2. C:\Users\rog\tools\opencode-empty-reply-guard\HANDOFF-20261222.md        现状、文件地图、未完成事项、已踩的坑
3. C:\Users\rog\tools\opencode-empty-reply-guard\exam\facility\spec.md        判卷链规范 v1

我的硬要求：
- 考题由别的模型家族盲出（Kimi、DeepSeek、MiniMax），出题人看不到插件源码；我们只应试，按出题人的期望机械判分。
- 判卷链是顶层设施，必须经团队会议定稿；判分器也要各家族一起修。你不投票，只当会议秘书：整理、复现反例、记录。
  一条条款成立的条件是没有任一家族拿出可复现的反对意见。
- 要不同模型交叉验证，全面多维度测试，确保稳健性与鲁棒性。
- 测试三层都要有并写进 todolist：单元、集成、端到端。
- 多窗口时你必须为每个窗口指定模型和斜杠指令；执行窗口的报告只是线索，你要自己核对文件和命令输出才算验收。
- 全部验收通过后上传我的 GitHub（默认私有仓库）。

读完后用三五句话回我你对现状的理解和派单顺序，等我确认再开窗口。
```

## 1. 分工原则

- 代码工作不派给 DeepSeek Flash（它只做终端运行类工作）；写码窗口用 Kimi K3.1 Pro，写文字用 GLM-5.4。
- 被审方和审查方不同家族：插件作者是 GLM，所以判卷链代码交给 Kimi 窗口写，并由 DeepSeek、MiniMax、GLM 三家给的参照实现做差分核验。
- 每个执行窗口只做本单的事，不越界改别的文件；报告必须附命令原始输出和退出码。
- 依赖顺序：乙① → 甲① → 甲② → 乙③ → 丙③ → 甲③ → 丙④ → 戊 → 丁。丙① 和 乙② 一开始就能并行。

## 2. 派单

> ⚠️ 2026-12-22 18:50：本节各稿第一行的“首选斜杠指令：/as-* …”**不要当命令调用**——它们是 `subtask: true` 的命令，会被派工守卫拦下（见 4.8）。执行一律用第 4 节的派单稿和 4.9 的启动方式；本节只保留各单的范围和完成判据。

### 甲 规范与会议（秘书处）— 模型 `zhipu-coding/glm-5.4`，首选 `/as-spec`（备选 `/grill-me`）

```markdown
本窗的工作对应 /as-spec；开工第一件事是自己加载对应的 skill：spec-driven-development。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你是“判卷链评审会议”的秘书处，不是评审员，不投票。

先读：
- C:\Users\rog\tools\opencode-empty-reply-guard\COMMAND-PLAN-20261222.md（第 1 节分工原则）
- C:\Users\rog\tools\opencode-empty-reply-guard\HANDOFF-20261222.md（第 4 节 A）
- C:\Users\rog\tools\opencode-empty-reply-guard\exam\facility\spec.md
- C:\Users\rog\tools\opencode-empty-reply-guard\exam\facility\rounds\round3\（三家异议原文，用 python exam\facility\meeting.py digest 3 查看）

只做三件事，按顺序：
① 在 spec.md 末尾新增“第三轮后的修正”一节，逐条落实 9 条异议（HANDOFF 第 4 节 A.1 有清单），并写入 B6 修正案
   （步骤可在 step-finish、下一个 step-start 或消息末尾结束）和 A3 全票结果。不改已有条款的编号。
   完成判据：每一处修正都标了来源（哪家、哪条异议）；文件里能搜到 9 条异议的编号。
② 等乙窗口给 exam\facility\meeting.py 加好第四轮后，运行
   python exam\facility\meeting.py detach 4，再 python exam\facility\meeting.py status 查进度，
   python exam\facility\meeting.py digest 4 读结果。第四轮要做两件事：请三家签认 v2；请每家独立写一份契约参照实现
   （一个纯 JS 函数，从 A1–A7 写，不许看 empty-reply-guard.js）。
   完成判据：三家的 signoff 都是 approve，或剩下的反对意见都附有可复现的反例。
③ 对每条反对意见做机械复现：构造反例输入，用 node exam\grade.mjs 或探针跑，把“成立/不成立”和命令输出记进
   exam\facility\rounds\round4\<成员>.repro.md。成立的交回司令重新派单，不成立的写明理由。

不要改 spec.md 和 rounds\ 以外的任何文件。
最后给我：spec.md 的新增章节原文、三家的表决结果、仍成立的反对意见清单。
```

### 乙 判卷链代码 — 模型 `kimi-coding/k3.1-pro`，首选 `/as-build`（备选 `/as-test`）

```markdown
首选斜杠指令：/as-build —— 这一窗是实现工作，用测试驱动，每一步都要验证。
你负责判卷链的代码：exam\grade.mjs、exam\validate.mjs、exam\oracle.mjs、exam\live.py、exam\ask_examiners.py、
exam\facility\meeting.py。不要动 empty-reply-guard.js（插件），也不要动 spec.md（规范由会议定，你只实现）。

先读：
- C:\Users\rog\tools\opencode-empty-reply-guard\HANDOFF-20261222.md（第 3、4、6 节）
- C:\Users\rog\tools\opencode-empty-reply-guard\exam\facility\spec.md
- C:\Users\rog\tools\opencode-empty-reply-guard\exam\facility\rounds\round3\（9 条异议原文）

按顺序做，每项都有完成判据：
① meeting.py 加第四轮：读取 spec.md，请成员签认并提交契约参照实现（JS 源码放在 ```js 代码块里，
   文件名标明），解析出 signoff、反对意见和参照实现源码，分别存到 rounds\round4\。
   完成判据：用一段假回包做解析测试通过；python -m py_compile 通过。
② 新建 exam\oracle.mjs：严格按 spec.md 的 A1–A7 写一个参照实现 sanitize(messages)，原地把数组变成契约要求的结果。
   再给 grade.mjs 加 --oracle：对每道题比较出题人的期望和参照实现的结果，不一致的题标为“有争议”，
   不判分，整份考卷按“无结论”处理（退出码 3），并打印争议题。自检里加两项：参照实现通过 36 题标准答卷；
   人为改错一道期望时能被标成争议。
   完成判据：node exam\grade.mjs --selftest 退出码 0。
③ 落实第三轮的 4 条判分器修正：不做深拷贝，用运行前的值签名构造标准结果，直接在题目对象上调钩子；
   签名区分缺失与 undefined、NaN 与 ±0、抛异常的访问器，只忽略是否冻结；零消息的题也要调用钩子，
   只有正常返回且数组仍为空才算通过；检查时抛异常的消息视为无法分类、原样保留。
   完成判据：node exam\grade.mjs --selftest 退出码 0；单元测试 node --test test\unit\test_empty_reply_guard.mjs 退出码 0。
④ 按 spec.md 的 D1–D7 把 exam\live.py 补完，并把 ask_examiners.py 里的校验改成调用 node exam\validate.mjs
   （只留一套规则），给 ask_examiners.py 加 correction 模式：把指定的几道题连同条款原文发回出题人重答并合并。
   完成判据：python -m py_compile 通过；python exam\live.py --models "" 退出码 2 且不写库；
   用一份无效考卷调用 live.py 退出码 2。

每完成一项就单独提交一次 git，提交信息用英文约定式（feat: / test: / fix:），不要推送。
最后给我：每项的完成判据命令和原始输出、提交哈希、你没做完或拿不准的地方。
```

### 丙 运行与复验（终端）— 模型 `deepseek/deepseek-flash`，首选 `/as-test`（备选 `/as-review`）

```markdown
首选斜杠指令：/as-test —— 这一窗只跑测试和检查，原样报告结果。
你只负责运行和报告，不写新功能、不改代码。发现问题就停下来报告，不要自己修。

先读：C:\Users\rog\tools\opencode-empty-reply-guard\HANDOFF-20261222.md（第 4 节 D、E、F 和第 6 节）。
所有命令在 C:\Users\rog\tools\opencode-empty-reply-guard 目录下运行。

① 现在就做（插件复验），每条命令贴原始输出和退出码：
   python test\integration\run.py ；python test\e2e\run.py all ；python exam\probe.py P4 ；
   node --test test\unit\test_empty_reply_guard.mjs ；node exam\grade.mjs --selftest
   完成判据：五条命令退出码都是 0；probe P4 有非空回复。
② 等乙窗口提交后：按 HANDOFF 第 4 节 C，用 ask_examiners.py 的 correction 模式把违反 A3 的题退给三位出题人，
   然后 node exam\validate.mjs 检查三份考卷。完成判据：三份都输出 PAPER VALID。
③ 等甲窗口收到三家的参照实现后：把它们存成 exam\oracles\<家族>.mjs，用 grade.mjs --oracle 对三份考卷逐一比对，
   再用随机生成的至少 2000 组输入做差分。完成判据：输出每个家族与插件的分歧清单；没有分歧也要贴统计数字。
④ 等前面的都通过后：node exam\grade.mjs 三份考卷；然后
   python exam\live.py exam\papers\<出题人>.json 对三位出题人各跑一次，模型用
   kimi-coding/k3.1-pro,zhipu-coding/glm-5.4,deepseek/deepseek-flash。
   完成判据：判分退出码 0；现场考试 27 次运行全部 PASS，或 INCONCLUSIVE 的都标明了原因。

不要结束任何 opencode 窗口，不要动临时会话前缀 guard-e2e 以外的数据。
最后给我：每一步的命令、退出码、原始输出摘要，以及所有失败项的原文。
```

### 戊 终审（最后才开）— 模型 `kimi-coding/k3.1-pro`，首选 `/as-review`（备选 `/security-review`）

```markdown
本窗的工作对应 /as-review；开工第一件事是自己加载对应的 skill：code-review-and-quality。本窗只做独立审查，不改代码。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你是终审，和插件作者（GLM）不是同一家族。审查对象：C:\Users\rog\tools\opencode-empty-reply-guard 的全部改动
（git status 和 git diff 能看到的），以及 HANDOFF-20261222.md 第 4 节各项的验收证据。

先读 spec.md、HANDOFF-20261222.md、COMMAND-PLAN-20261222.md，再自己重跑一遍丙窗口报告里的命令，不要只看报告。
重点找：判卷链是否真的按 spec.md 实现；有没有让错误插件蒙混过关的口子；插件有没有偏离契约的地方；
测试有没有被削弱；仓库里有没有密钥或个人数据。

每条意见必须带可复现的证据（命令和输出）。只有引用了验收标准且证据确凿的才算阻断项，其余是备注。
最后给我：阻断项清单、备注清单、你重跑过的命令和退出码。
```

### 丁 归档与上传（戊通过之后）— 模型 `deepseek/deepseek-flash`，首选 `/git:commit`（推送用 skill `github-push-fast`）

```markdown
本窗的工作对应 /git:commit；开工第一件事是自己加载对应的 skill：git:commit（推送那一步按稿子里写的用 github-push-fast）。本窗先把改动按增量提交好，再上传。

全部工作由你自己直接做：不要调用 /git:commit 或任何 /as-* 斜杠命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

仓库：C:\Users\rog\tools\opencode-empty-reply-guard。先读 HANDOFF-20261222.md 第 4 节 G。

① 提交前检查：git status、git diff、git log --oneline -20；确认没有密钥、令牌、个人对话内容进仓库
   （exam\papers\raw\ 和 *.log 已在 .gitignore 里，再核对一遍）。按逻辑拆成多个提交，英文约定式提交信息。
② 文档收尾（只补事实，不改结论）：README.md 补“三层测试、盲考、评审会议”三节和运行命令；
   docs\incident-2026-12-22.md 第 6 节填实际结果（判分、现场考试、差分比对的数字，全部取自 exam\results\ 和丙窗口的输出）；
   把 HANDOFF-20261222.md 和 COMMAND-PLAN-20261222.md 里已过期的“未完成”改成完成状态。
③ 写 C:\Users\rog\.agents\DECISION-20261222-empty-reply-guard.md（根因、设计、验证方式、回滚办法、遗留问题）；
   用 memory_write.py 记一条 L1 观察；过 archive_gate 和 verify_task。
④ 推送：python "C:\Users\rog\.config\opencode\skills\github-push-fast\scripts\github_push.py" --dir <仓库> --private
   调用 skill 之后用 log_skill.py 记录。推送失败先判断是不是网络（github.com 时通时断），不要重新认证。

不要结束任何 opencode 窗口。最后给我：提交列表、各闸门的退出码、仓库 URL；没做成的原样说明。
```

## 3. 司令的验收清单（每项都要亲眼看到命令输出）

| 项 | 验收证据 |
|---|---|
| 规范 v2 | spec.md 新增章节；round4 三家 signoff 原文 |
| 判卷链代码 | `node exam\grade.mjs --selftest` 退出码 0；单元测试退出码 0；乙的提交列表 |
| 插件复验 | 集成、端到端、探针 P4 的原始输出 |
| 考卷 | 三份 PAPER VALID |
| 差分 | 各家族参照实现与插件的分歧清单及裁决记录 |
| 正式判分 | `node exam\grade.mjs` 三份考卷退出码 0 |
| 现场考试 | 27 次运行的结果表 |
| 终审 | 阻断项为零 |
| 上传 | 仓库 URL；归档闸门退出码 0 |

## 4. 串行执行计划（2026-12-22 司令定稿：一次只开一个窗口）

> 第 2 节各单的范围和完成判据不变，仍然有效。本节**取代第 1 节的“依赖顺序”**，只规定串行顺序、每窗的模型与斜杠指令、司令的验收动作。
>
> 司令做了五处调整（Hitchcock 尚未逐条确认，可随时否决）：
> ① 乙② 排到甲① 之后——A6 增补先写进 spec.md，再按它写参照实现；
> ② 新增乙⑤ 随机输入差分脚本——丙③ 要用“随机 ≥2000 组输入”，但没有任何窗口负责写这个工具，而丙窗不许写代码；
> ③ 乙① 解析第四轮回包时，把各家的参照实现另存一份到 `exam\oracles\<成员>.mjs`，丙窗只运行；
> ④ 甲③ 判“不成立”的异议，记录要回送给提出异议的成员复核——秘书和插件作者同是 GLM，不能由作者家族单方面驳回别家异议；
> ⑤ 现场考试的通过线按 spec.md E 节（见 4.3），比第 2 节丙④ 的写法严。

### 4.1 排序原则

1. 先只读、后写入；先便宜、后昂贵。先用零改动的检查把“被测物现在是否健康”变成已知事实。
2. 第四轮（三家签认 v2）是最大的不确定源，用最短路径先到达它；它的结果可能改规范，所以最依赖规范文字的活（参照实现）排在它后面。
3. 每一步都有二值完成判据；不过就停线报告，不带着问题往下走。
4. 插件 `empty-reply-guard.js` 只要再改一次，W1 的证据全部作废，必须重跑。
5. 每个窗口只动本单的文件；代码每项单独提交，不推送；推送只在 W11。

### 4.2 窗口顺序

| # | 窗口 | 模型 | 首选斜杠指令 | 做什么 | 完成判据（二值） |
|---|---|---|---|---|---|
| W1 | 丙① 基线复验 | `deepseek/deepseek-flash` | `/as-test`（备选 `/as-review`） | 六条只读命令：`install.py --check`、单元、判分器自检、集成、端到端、探针 P4 | IDENTICAL；五条退出码 0；P4 有非空回复 |
| W2 | 甲① 规范 v2 | `zhipu-coding/glm-5.4` | `/as-spec`（备选 `/grill-me`） | 先原样提交 spec v1；末尾新增“第三轮后的修正”，落实 9 条异议 + B6 修正案 + A3 结果 | 9 条异议编号可搜到且每处标来源；原 165 行逐字节不变 |
| W3 | 乙①+③ 判卷链（一） | `kimi-coding/k3.1-pro` | `/as-build`（备选 `/as-test`） | `meeting.py` 加第四轮；`grade.mjs` 改值签名比对（第三轮 4 条修正） | 假回包解析测试通过；`--selftest` 退出码 0；单元测试退出码 0 |
| W4 | 甲②+③ 第四轮 | `zhipu-coding/glm-5.4` | `/as-spec`（备选 `/grill-me`） | `detach 4` → `status` → `digest 4`；逐条机械复现反对意见 | 三家 signoff=approve，或剩余异议都附可复现反例；`round4\<成员>.repro.md` 齐全 |
| W5 | 乙②+⑤ 判卷链（二） | `kimi-coding/k3.1-pro` | `/as-build`（备选 `/as-test`） | `oracle.mjs` + `--oracle`；随机输入差分脚本 | 自检新增两项通过且 `--selftest` 退出码 0；差分脚本自测通过并写明确切命令 |
| W6 | 乙④ 判卷链（三） | `kimi-coding/k3.1-pro` | `/as-build`（备选 `/as-test`） | `live.py` 按 D1–D7 补完；`ask_examiners.py` 改用 `validate.mjs` + correction 模式 | `py_compile` 通过；`--models ""` 退出码 2 且不写库；无效考卷退出码 2 |
| W7 | 丙② 考卷改正 | `deepseek/deepseek-flash` | `/as-test`（备选 `/as-review`） | correction 模式退回违反 A3 的题，合并后校验 | 三份都输出 `PAPER VALID` |
| W8 | 丙③ 差分 | `deepseek/deepseek-flash` | `/as-test`（备选 `/as-review`） | `grade.mjs --oracle` 三份考卷；随机 ≥2000 组输入差分 | 争议题为零；各家族分歧清单为空或全部经会议裁决 |
| W9 | 丙④ 判分 + 现场考试 | `deepseek/deepseek-flash` | `/as-test`（备选 `/as-review`） | `grade.mjs` 三份考卷；`live.py` × 3 出题人 × 3 模型 | 判分退出码 0；27 次运行全部 PASS |
| W10 | 戊 终审 | `kimi-coding/k3.1-pro` | `/as-review`（备选 `/security-review`） | 独立重跑丙窗全部命令，审提交历史、工作区改动与证据 | 阻断项为零 |
| W11 | 丁 归档上传 | `deepseek/deepseek-flash` | `/git:commit`（推送用 `github-push-fast`） | 分增量提交、文档收尾、DECISION、过闸门、建私有仓库推送 | `archive_gate verify` 退出码 0；仓库 URL 且可见性为 private |

**停线点**：W1 不过 → 停线，插件修复单独请示派给谁。W4 有成立的反对意见 → 停线，司令重新派单。W8 有未裁决分歧 → 停线，交会议裁决。

### 4.3 口径说明

- **现场考试的通过线按 spec.md E 节**：27 次全部 PASS 才算插件通过。INCONCLUSIVE 只算“无结论”，标了原因也要重跑；第 2 节丙④ 写的“或 INCONCLUSIVE 的都标明了原因”只算过程记录，不算通过。
- **第四轮是空等**：`detach 4` 之后要等三家回包。串行模式下这段是空等的；默认不插别的窗口。
- **W2 先提交 v1**：`exam\` 整个目录还没进 git。先把 `spec.md` 的 v1 原样提交一次（`git add exam/facility/spec.md`），v2 的修正才能用 `git diff` 审。戊审的是提交历史加工作区，不只是工作区。
- **W5 的两条纪律**：写 `oracle.mjs` 之前不打开 `empty-reply-guard.js`；每项先有一个会失败的自检或单测，再改到通过。

### 4.4 司令的验收动作（执行窗口的报告只是线索）

| 窗口 | 司令亲自做的事 |
|---|---|
| W1 | 重跑六条命令；读 `C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W1-baseline\REPORT.md` 对账 |
| W2 | `git diff` 看新增章节；grep 9 条异议编号；python 重算前 165 行 sha256，与 4.6 的改前值一致 |
| W3 / W5 / W6 | 重跑 `--selftest`、单元测试、`py_compile`；`git log --oneline` 核对提交 |
| W4 | 读 `round4\` 原始回包，不只读 digest；逐条读 repro 记录并抽查复现命令 |
| W7 / W8 / W9 | 重跑 `validate.mjs`、`grade.mjs`（含 `--oracle`）、差分脚本；读 `exam\results\` 的结果文件 |
| W10 | 读阻断项与备注清单；抽查其重跑的命令输出 |
| W11 | `git status` 干净；`archive_gate verify` 退出码 0；远端仓库可见性为 private |

每个执行窗口的报告先过 `python C:\Users\rog\.agents\bin\check_plan_only.py --session <会话 id>`（会话 id 用 session_list 按项目路径找），零工具调用的报告不采信。

### 4.5 W1 派单稿（启动方式见 4.9；同一份内容存在 `dispatch\W1.md` 供 `--file` 使用。**不要**调用 `/as-test`，原因见 4.8）

```markdown
你负责 empty-reply-guard 插件的基线复验。本窗是测试运行窗口（对应 /as-test 的工作；需要测试方法时自己加载 skill：test-driven-development）。

执行方式：全部工作由你自己直接做。不要调用任何 /as-* 命令，不要用 task 把活委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

只运行和报告：不写新功能、不改代码；发现问题就停下来报告，不要自己修。

先读：C:\Users\rog\tools\opencode-empty-reply-guard\HANDOFF-20261222.md（第 2、3、5、6 节；第 6 节是别人踩过的坑）。

所有命令在 C:\Users\rog\tools\opencode-empty-reply-guard 目录下运行。一条跑完再跑下一条；每条命令后面接 `; echo "EXIT=$LASTEXITCODE"` 取退出码。第 4、5、6 条可能要跑十几分钟，给命令设 30 分钟超时，不要中途打断。
1. python install.py --check                          已安装的插件和仓库副本是否一致
2. node --test test\unit\test_empty_reply_guard.mjs   单元测试
3. node exam\grade.mjs --selftest                     判分器自检
4. python test\integration\run.py                     集成测试
5. python test\e2e\run.py all                         端到端测试
6. python exam\probe.py P4                            类型为空字符串的部件被保留后，Kimi 是否仍正常回复

完成判据：第 1 条输出 IDENTICAL；第 2–5 条退出码都是 0；第 6 条有非空回复。

全部跑完后写报告：C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W1-baseline\REPORT.md（目录不存在就建）。
报告开头一张表，每条命令一行：命令、退出码、通过或失败、耗时。表格后面逐条贴完整原始输出，不摘要、不改写。
有不满足判据的：照样写完报告，在末尾单列“失败项原文”，然后停下。

禁止：结束任何 opencode 窗口；改仓库里任何文件；提交 git；动 guard-e2e 前缀以外的临时会话数据；同一条命令失败后原地重试超过 1 次（重试过要在报告里写明）。
```

### 4.6 司令实测的基线值（2026-12-22，开线前；任何一项变了，对应的上游证据作废）

| 对象 | 实测值 | 用来发现什么 |
|---|---|---|
| `exam\facility\spec.md` 前 165 行 | sha256 `41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f`（165 行，LF；算法：读字节、按行切分保留行尾、取前 165 行拼接） | W2 是否改动了 v1 原文 |
| 仓库 `empty-reply-guard.js` | sha256 `49319dc776158b7d996cd2e49d33cdabd8ad08fbdc4ce1779bbaa33c207a8f07` | 插件在链路中途是否被改过 |
| 已安装 `~\.config\opencode\plugins\empty-reply-guard.js` | sha256 同上，与仓库副本一致 | W1 第 1 条判据的旁证 |
| git | `HEAD=4524b2f`，分支 `main`，工作区有未提交改动（`.gitignore`、插件、单测、`docs\`、`exam\`、两份计划文件） | 各窗提交是否只含本单文件 |

### 4.7 W2–W11 派单稿（已按串行、一窗一责改写；发单时司令按当时情况微调，模型照 4.2 选。2026-12-22 18:50 各稿第一行已按 4.9 的执行通道改写：不调用 `/as-*`，由窗口自己加载对应 skill、自己动手做）

共同纪律（每稿末尾已重复）：只动本单的文件；报告写到 `C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\<窗口编号>\REPORT.md`，命令的原始输出逐条贴全；不结束任何 opencode 窗口；推送只在 W11。稿子里的 `<…>` 发单时替换成实际值。启动方式见 4.9：发单时司令把该稿存成 `dispatch\W<编号>.md`，用一行 `opencode run` 命令启动。

#### W2 甲① 规范 v2（`zhipu-coding/glm-5.4`，`/as-spec`）

```markdown
本窗的工作对应 /as-spec；开工第一件事是自己加载对应的 skill：spec-driven-development。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你是“判卷链评审会议”的秘书处，不是评审员，不投票。本窗只做一件事：把第三轮已经成立的意见写成规范 v2。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。

先读：
- COMMAND-PLAN-20261222.md（第 1 节、第 4.3 节）
- HANDOFF-20261222.md（第 4 节 A.1，9 条异议的清单）
- exam\facility\spec.md（v1 全文）
- exam\facility\rounds\round3\（三家异议原文；异议编号从这里取）

按顺序做：
① 先把 v1 原样提交一次，作为以后审 diff 的基线：
   git add exam/facility/spec.md
   git commit -m "docs: judging-chain specification v1 as compiled after round 3"
② 动手前先跑指纹命令，输出必须是 41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f：
   python -c "import hashlib;d=open(r'exam\facility\spec.md','rb').read();print(hashlib.sha256(b''.join(d.splitlines(keepends=True)[:165])).hexdigest())"
③ 在 spec.md 末尾（G 节之后）新增一节 `## H. Amendments after round 3 (v2)`。A–G 节现有的文字和编号一个字符都不改。逐条落实 9 条异议：
   - A6 增补：检查某条消息或其部件时抛异常，该消息视为无法分类，原样保留，其余照常处理；
   - B3/B4：期望动作由“能否分类”决定，不由“有没有 id”决定；无法分类的消息必须是 keep；可分类消息里只要有部件缺字符串 id，就不允许出 trim 题；
   - C2/C4：判分不做深拷贝，用“运行前的值签名”构造标准结果，直接在夹具对象上调钩子；签名区分缺失与 undefined、NaN 与 ±0、抛异常的访问器；只忽略“是否冻结”；
   - C3：零消息的题也要调用钩子，只有正常返回且数组仍为 [] 才算通过；
   - C1：契约参照实现——判分前用独立实现算出每题应有结果，与出题人期望不符的题标“有争议”，不判分、不出插件结论，交会议裁决；并纳入 F 节自检；
   - B6 修正案：现场会话里步骤可以在 step-finish、下一个 step-start 或消息末尾结束；
   - A3 的第三轮结果（全票）。
   每条修正都必须写清三样：来源（哪家成员、第几轮、异议编号的原文）、改的是哪一条条款、可以直接拿去写代码的规范性文字。
   沿用文件原有的标记法：第三轮已经成立的标 [upheld in round 3]；B6 修正案是秘书提案，标 [for vote in round 4]。
④ 写完再跑一次 ② 的指纹命令，输出必须不变。

完成判据：文件里能搜到 9 条异议的编号；每处修正都标了来源；前 165 行指纹不变；git log 多出 ① 这一个提交。

不要改 spec.md 以外的任何文件；除了 ① 这一个提交不要再提交（v2 留到归档窗口统一提交）。提交被钩子拦下就停下报告，不要用 --no-verify。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W2-spec-v2\REPORT.md（目录不存在就建）：新增章节的原文、一张“异议编号 → 来源 → 修正位置”的对照表、改前改后的指纹、git log --oneline -3 的输出。
禁止：结束任何 opencode 窗口；推送；修改 rounds\ 里的任何文件。
```

#### W3 乙①+③ 判卷链（一）（`kimi-coding/k3.1-pro`，`/as-build`）

```markdown
本窗的工作对应 /as-build；开工第一件事是自己加载对应的 skill：incremental-implementation、test-driven-development。用测试驱动：每一项先有一个会失败的自检或单测，再改到通过。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你负责判卷链的代码。本窗只做两件事：给会议脚本加第四轮；按规范 v2 修判分器。
不要动 empty-reply-guard.js（插件）、spec.md（规范由会议定）、validate.mjs、live.py、ask_examiners.py。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。

先读：
- HANDOFF-20261222.md（第 3、4、6 节）
- exam\facility\spec.md（v2 全文，含 H 节“第三轮后的修正”）
- exam\facility\rounds\round3\（9 条异议原文）

① exam\facility\meeting.py 加第四轮和复核子命令
   - python exam\facility\meeting.py detach 4：对每个成员发一次请求。材料只附 spec.md 全文，不附插件源码，不附任何已有的参照实现。请成员做两件事：
     (a) signoff：approve；或 object，并写出反对的条款和一个可复现的反例。
     (b) 独立写一份契约参照实现：只从规范的 A1–A7（含 H 节修正）推出。接口是 ES 模块默认导出 sanitize(messages)，原地修改消息数组并返回同一个数组，永不抛异常。
     回包沿用现有的逐行块格式，不用 JSON；参照实现放在标了 js 的围栏代码块里，代码块的上一行写文件名。
   - 解析出 signoff、反对意见、参照实现源码，分别存到 rounds\round4\。参照实现源码逐字另存一份到 exam\oracles\<成员>.mjs，不改写、不格式化。解析不了的回包如实记为不可用，不要写“启发式修复”。
   - python exam\facility\meeting.py recheck 4：把 rounds\round4\<成员>.repro.md（存在的话）附给该成员，请它确认，或补一个可复现的反例；回包存 rounds\round4\<成员>.recheck.json。
   完成判据：用一段假的第四轮回包做解析测试，signoff、反对意见、参照实现三样都解析对；python -m py_compile exam\facility\meeting.py 通过。

② exam\grade.mjs 按 H 节修判分器（第三轮的 4 条）
   - 不做深拷贝：直接在题目对象上调钩子 await hook({}, { messages })；标准结果由运行前的值签名构造。
   - 值签名区分：属性缺失与 undefined、NaN 与 ±0、抛异常的访问器；只忽略“是否冻结”。
   - 零消息的题也调用钩子；只有正常返回且数组仍是 [] 才算通过。
   - 检查某条消息时抛异常，该消息视为无法分类，应当原样保留。
   先在 --selftest 里给这四条各加一个现在会失败的自检项（红），再改到通过（绿）。原有的三项自检（真实插件通过 36 题标准答卷、11 个假插件全部被抓住、7 份无效考卷全部退出码 3）必须仍然全过。
   完成判据：node exam\grade.mjs --selftest 退出码 0；node --test test\unit\test_empty_reply_guard.mjs 退出码 0。

每完成一项单独提交一次 git，英文约定式提交信息（feat: / fix: / test:），不要推送；提交被钩子拦下就停下报告，不要用 --no-verify。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W3-chain-1\REPORT.md：每项的完成判据命令和原始输出、提交哈希、第四轮和 recheck 的确切用法、你没做完或拿不准的地方。
禁止：结束任何 opencode 窗口；推送；阅读或修改 empty-reply-guard.js。
```

#### W4 甲②+③ 第四轮（`zhipu-coding/glm-5.4`，`/as-spec`）

```markdown
本窗的工作对应 /as-spec；开工第一件事是自己加载对应的 skill：spec-driven-development。本窗的交付物是会议记录和复现记录，不是代码。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你是“判卷链评审会议”的秘书处，不是评审员，不投票。本窗只做两件事：主持第四轮；机械复现反对意见。
本窗不写代码、不改代码。只可以在 exam\facility\rounds\round4\ 下新建文件；spec.md 只允许在末尾追加“第四轮结果”的记录。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。

先读：
- COMMAND-PLAN-20261222.md（第 1 节、第 4 节）
- HANDOFF-20261222.md（第 6 节，别人踩过的坑）
- exam\facility\spec.md（v2 全文，含 H 节）
- exam\facility\rounds\round3\（上一轮的 9 条异议；核对它们在 H 节是否都已落实，漏了的记下来）
- C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W3-chain-1\REPORT.md（第四轮和 recheck 的确切用法）

① 第四轮
   python exam\facility\meeting.py detach 4
   然后每隔几分钟跑一次 python exam\facility\meeting.py status，三家都回来了再跑 python exam\facility\meeting.py digest 4。
   等待总时长不超过 60 分钟。哪个成员超时或回包不可用，就如实记为“未回”；不要猜它的立场，不要替它补。
   确认 exam\oracles\ 下有三份参照实现（Kimi、DeepSeek、MiniMax 各一份）。

② 逐条机械复现反对意见（有反对意见才做）
   对每一条：按它给的反例构造输入，用 node exam\grade.mjs（JS 模块题按规范 C7）或一个一次性的 node 探针脚本跑，把“成立 / 不成立”、完整的命令、原始输出记进 rounds\round4\<成员>.repro.md。
   判“不成立”的，必须写下别人可以照着重跑的确切命令和理由。探针脚本放在 rounds\round4\ 下，不要放进 exam\ 根目录。

③ 回送复核（有反对意见、且其中有被判“不成立”的才做）
   python exam\facility\meeting.py recheck 4
   把回包要点并入对应的 rounds\round4\<成员>.repro.md：提出方是撤回了，还是补了新的反例。

完成判据：三家的 signoff 原文都存盘；要么三家都是 approve，要么剩下的每条反对意见都附了可复现的反例，或提出方已经撤回；有反对意见的每一条都有 repro 记录。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W4-round4\REPORT.md：三家 signoff 的原文、反对意见清单（逐条标明成立或不成立及依据）、仍然成立的反对意见清单、exam\oracles\ 的文件列表和每个文件的 sha256。
禁止：结束任何 opencode 窗口；推送；修改插件、判分器、会议脚本；投票或替成员表态。
```

#### W5 乙②+⑤ 判卷链（二）（`kimi-coding/k3.1-pro`，`/as-build`）

```markdown
本窗的工作对应 /as-build；开工第一件事是自己加载对应的 skill：incremental-implementation、test-driven-development。用测试驱动：每一项先有一个会失败的自检，再改到通过。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你负责判卷链的代码。本窗只做两件事：作者的契约参照实现和争议题检测；随机输入差分工具。
参照实现只能从规范推出来：写 oracle.mjs 之前和写的过程中，都不要阅读 empty-reply-guard.js 的源码（脚本运行时加载它不算阅读）。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。

先读：
- HANDOFF-20261222.md（第 4 节 A、B 和第 6 节）
- exam\facility\spec.md（v2，含 H 节）
- exam\grade.mjs、exam\selftest_assets.mjs、exam\validate.mjs
- exam\oracles\ 下的三份参照实现（第四轮三家交的；只用来对齐调用接口）

① 新建 exam\oracle.mjs，并给 grade.mjs 加 --oracle
   - 参照实现的接口和 exam\oracles\ 里的三份一致：ES 模块默认导出 sanitize(messages)，原地修改消息数组并返回同一个数组，永不抛异常。
   - node exam\grade.mjs --oracle <参照实现路径> <考卷…>：每道题先用参照实现算出应有结果（规范 A7：结果是输入按原序的子序列），由此推出每条消息的动作和 sent_parts，再和出题人的 expected 逐条比对。
     不一致的题标为“有争议”：不判分，不计入插件结论，整份考卷按“无结论”处理，退出码 3，并打印争议题清单。
   - --selftest 增加两项：参照实现通过 36 题标准答卷；把标准答卷里任意一道题的期望故意改错时，这道题被标成争议，退出码为 3。
   完成判据：node exam\grade.mjs --selftest 退出码 0，输出里能看到新增的两项。

② 新建 exam\diff.mjs：随机输入差分
   - 用带种子的伪随机数：同样的 --seed 和 --count 生成完全相同的输入。
   - 生成范围要覆盖 A1–A7 和 H 节：各种 role（含不是 assistant 的、缺失的）；info.summary 和 info.mode；parts 缺失、不是数组、元素不是对象、对象没有 type、type 不是字符串、type 是空字符串；
     text、reasoning、step-reasoning 的空白文本（含规范 B7 列出的全部字符）和非空白文本、带签名和不带签名（签名含 '' 和 null）；tool 的各种 state；file；未知的字符串类型；step-start、step-finish、snapshot、patch；
     隐式首步、空步骤、连续的 step-start；长度为 0 的 parts；零条消息；冻结的外层数组、消息对象、parts 数组；在 role、info、parts、type 上抛异常的访问器；返回 NaN、-0、undefined 的访问器。
   - 每组输入给插件钩子和每份参照实现各构造一份全新的相同输入（钩子的取法：hooks = await default_export(); hook = hooks["experimental.chat.messages.transform"]），用值签名比较结果。
   - 有分歧就列出是哪一份参照实现、第几组、输入的可读描述，退出码 1；没有分歧就打印统计数字，退出码 0。结果写到 exam\results\diff-<seed>.json。
   - 自带自测：--selftest 内部用 selftest_assets.mjs 里的假插件当被测对象，验证差分能报出分歧；自测通过时退出码 0。
   完成判据：node exam\diff.mjs --selftest 退出码 0；node exam\diff.mjs --count 50 --seed 1 --plugin empty-reply-guard.js --oracles exam\oracle.mjs 能跑完。

丙窗要照这个接口跑（原样写进报告）：node exam\diff.mjs --count <组数> --seed <种子> --plugin empty-reply-guard.js --oracles <逗号分隔的 .mjs 路径>

每完成一项单独提交一次 git，英文约定式提交信息（feat: / test:），不要推送；提交被钩子拦下就停下报告，不要用 --no-verify。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W5-chain-2\REPORT.md：每项的完成判据命令和原始输出、提交哈希、丙窗要跑的确切命令、你没做完或拿不准的地方。
禁止：结束任何 opencode 窗口；推送；阅读或修改 empty-reply-guard.js；修改 spec.md。
```

#### W6 乙④ 判卷链（三）（`kimi-coding/k3.1-pro`，`/as-build`）

```markdown
本窗的工作对应 /as-build；开工第一件事是自己加载对应的 skill：incremental-implementation、test-driven-development。用测试驱动：每一项先有一个会失败的检查，再改到通过。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你负责判卷链的代码。本窗只做一件事：把现场考试和退题改正做完。
不要动 empty-reply-guard.js、spec.md、grade.mjs、oracle.mjs、diff.mjs。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。

先读：
- HANDOFF-20261222.md（第 2 节“为什么三份考卷无效”、第 4 节 C 和 D、第 6 节）
- exam\facility\spec.md（B、D 两节和 H 节）
- exam\live.py、exam\ask_examiners.py、exam\validate.mjs
- exam\facility\meeting.py 里的 attachment("validate")

① exam\live.py 按规范 D1–D7 逐条补完（缺什么补什么；在报告里写明 D1–D7 各自落在 live.py 的哪几行）
   完成判据：python -m py_compile exam\live.py 通过；python exam\live.py --models "" 退出码 2 且没有写库；用一份无效考卷调用，退出码 2，没有写库、没有运行。
② exam\ask_examiners.py 里内置的 Python 校验改成调用 node exam\validate.mjs（全仓只留一套规则）；meeting.py 的 attachment("validate") 改为读 validate.mjs。
   完成判据：拿一份有效考卷和一份无效考卷，ask_examiners.py 的校验结论和 node exam\validate.mjs 的结论一致。
③ exam\ask_examiners.py 加 correction 模式：
   python exam\ask_examiners.py correction <考卷> --cases <题号,题号…>
   把指定的题连同规范里的条款原文（A3 及相关定义，取自 spec.md v2；不附插件源码）发回出题人，只重答这些题；回包合并回原考卷，其余的题一字不动。
   合并前把原考卷复制到 exam\papers\raw\<出题人>.before-correction.json。合并后立刻调用 validate.mjs；仍无效就如实报告，不要替出题人改答案。
   完成判据：python -m py_compile exam\ask_examiners.py 通过；用一段假回包做合并测试通过（指定的题被替换，其余题逐字节不变）。

本窗不要真的向出题人发请求（那是下一窗的事）。

每完成一项单独提交一次 git，英文约定式提交信息，不要推送；提交被钩子拦下就停下报告，不要用 --no-verify。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W6-chain-3\REPORT.md：每项的完成判据命令和原始输出、提交哈希、correction 模式的确切用法（下一窗照它跑）、你没做完或拿不准的地方。
禁止：结束任何 opencode 窗口；推送；向出题人发真实请求。
```

#### W7 丙② 考卷改正（`deepseek/deepseek-flash`，`/as-test`）

```markdown
本窗的工作对应 /as-test；开工第一件事是自己加载对应的 skill：test-driven-development。本窗只跑命令和检查，原样报告结果。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你只负责运行和报告：不写新功能、不改代码。发现问题就停下来报告，不要自己修；尤其不要替出题人改任何答案。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。先读 HANDOFF-20261222.md（第 2 节“为什么三份考卷无效”、第 6 节）和 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W6-chain-3\REPORT.md（correction 模式的确切用法）。

三份考卷：exam\papers\kimi-k3.1-pro-chunked.json、exam\papers\deepseek-v4-pro.json、exam\papers\minimax-m4-chunked.json。

① 对三份考卷各跑一次 node exam\validate.mjs <考卷>，记下每份违反 A3 的题号。
   HANDOFF 第 2 节列了预期的那几道题；以校验器的输出为准，两者对不上就报告。
② 对每位出题人运行 correction 模式，把 ① 列出的题号传进去。一条跑完再跑下一条；每条可能要几分钟，设 20 分钟超时。
③ 合并后再对三份各跑一次 node exam\validate.mjs，三份都要输出 PAPER VALID。
   哪一份仍无效：把校验器的原始输出贴进报告，对该出题人最多再退一次；仍无效就停下。

完成判据：三份都输出 PAPER VALID。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W7-correction\REPORT.md：每条命令、退出码、原始输出；每位出题人退了哪些题；每份考卷退题前后的题数和 sha256。
禁止：结束任何 opencode 窗口；改仓库里任何文件（correction 模式自己写的考卷和 raw\ 下的备份除外）；提交 git；手工编辑考卷。
```

#### W8 丙③ 差分（`deepseek/deepseek-flash`，`/as-test`）

```markdown
本窗的工作对应 /as-test；开工第一件事是自己加载对应的 skill：test-driven-development。本窗只跑命令和检查，原样报告结果。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你只负责运行和报告：不写新功能、不改代码。发现争议题或分歧，不要自己判断谁对，列清单，停下。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。先读 HANDOFF-20261222.md（第 4 节 A.2、F 和第 6 节）和 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W5-chain-2\REPORT.md（差分脚本的确切命令）。

三份考卷：exam\papers\kimi-k3.1-pro-chunked.json、exam\papers\deepseek-v4-pro.json、exam\papers\minimax-m4-chunked.json。

① 争议题检查：对三份考卷各跑一次
   node exam\grade.mjs --oracle exam\oracle.mjs <考卷>
   记下每份的争议题清单和退出码。
② 随机差分（插件对四份参照实现）：
   node exam\diff.mjs --count 2000 --seed 20261222 --plugin empty-reply-guard.js --oracles exam\oracle.mjs,<Kimi 的 .mjs>,<DeepSeek 的 .mjs>,<MiniMax 的 .mjs>
   文件名以 exam\oracles\ 目录里实际的为准。可能要跑几分钟，设 30 分钟超时。
③ 把 exam\results\diff-20261222.json 里的统计数字和分歧清单原样贴进报告。没有分歧也要贴统计数字（生成组数、每份参照实现比对了几组）。

完成判据：① 三份都没有争议题；② 没有分歧，或每一处分歧都已经在 exam\facility\rounds\ 里有会议裁决记录（把那条记录的命令和输出贴上）。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W8-diff\REPORT.md：每条命令、退出码、原始输出；争议题清单；每个家族与插件的分歧清单。
禁止：结束任何 opencode 窗口；改仓库里任何文件（差分脚本自己写的 results 除外）；提交 git。
```

#### W9 丙④ 正式判分 + 现场考试（`deepseek/deepseek-flash`，`/as-test`）

```markdown
本窗的工作对应 /as-test；开工第一件事是自己加载对应的 skill：test-driven-development。本窗只跑命令和检查，原样报告结果。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你只负责运行和报告：不写新功能、不改代码。不要把 INCONCLUSIVE 记成通过。

仓库目录是 C:\Users\rog\tools\opencode-empty-reply-guard，下面不带盘符的路径都相对它。先读 HANDOFF-20261222.md（第 4 节 D、E、F 和第 6 节）、exam\facility\spec.md 的 D、E 两节。

① 正式判分：
   node exam\grade.mjs exam\papers\kimi-k3.1-pro-chunked.json exam\papers\deepseek-v4-pro.json exam\papers\minimax-m4-chunked.json
   完成判据：退出码 0。把每份考卷的题数、通过题数和结论行原样贴出。
② 现场考试：对三位出题人各跑一次
   python exam\live.py <考卷> --models kimi-coding/k3.1-pro,zhipu-coding/glm-5.4,deepseek/deepseek-flash
   三条顺序跑，不要并行；每条可能要十几分钟，设 60 分钟超时。
   结果是 INCONCLUSIVE 的运行：对同一份考卷再跑一次；第二次仍不确定就停下报告。

完成判据：3 份考卷 × 3 个会话 × 3 个模型 = 27 次运行全部 PASS。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W9-final-exam\REPORT.md：27 次运行的结果表（考卷、会话、模型、PASS/FAIL/INCONCLUSIVE、是否重试过），判分和现场考试的原始输出，exam\results\ 里新增文件的列表。
禁止：结束任何 opencode 窗口；改仓库里任何文件（live.py 自己写的 results 和它自己建的临时会话除外）；提交 git；手动删除会话。
```

#### W10 戊 终审（`kimi-coding/k3.1-pro`，`/as-review`）

```markdown
本窗的工作对应 /as-review；开工第一件事是自己加载对应的 skill：code-review-and-quality。本窗只做独立审查，不改代码。

全部工作由你自己直接做：不要调用任何 /as-* 命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

你是终审，和插件作者（GLM）不是同一家族。只读审查，不改任何文件。

审查对象：C:\Users\rog\tools\opencode-empty-reply-guard 的全部改动，已提交的（git log -p 4524b2f..HEAD）和工作区的（git status、git diff）都要看；以及验收证据 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\ 下 W1 到 W9 各目录的 REPORT.md。

先读 exam\facility\spec.md（v2 全文）、HANDOFF-20261222.md、COMMAND-PLAN-20261222.md（第 3、4 节），再自己重跑一遍丙窗报告里的命令（W1、W7、W8、W9 的），不要只看报告。

重点找：
- 判卷链（validate.mjs、grade.mjs、oracle.mjs、diff.mjs、live.py、ask_examiners.py、meeting.py）是否真的按 spec.md（含 H 节）实现，逐条对照；
- 有没有让错误插件蒙混过关的口子（例如期望被改、争议题被当成通过、无效考卷出了结论、INCONCLUSIVE 被记成 PASS）；
- 插件有没有偏离契约的地方；
- 测试有没有被削弱（test\ 目录对比提交 4524b2f）；各份参照实现是否真的没有参照插件源码；
- 仓库里有没有密钥、令牌、个人对话内容（exam\papers\raw\ 和 *.log 应在 .gitignore 里，核对一遍）。

每条意见必须带可复现的证据（命令和输出）。只有同时引用了验收标准、且证据确凿的才算阻断项，其余是备注。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W10-final-review\REPORT.md：阻断项清单、备注清单、你重跑过的命令和退出码、逐条对照 spec 的结果表。
禁止：结束任何 opencode 窗口；改任何文件；提交或推送。
```

#### W11 丁 归档与上传（`deepseek/deepseek-flash`，`/git:commit`；推送用 `github-push-fast`）

```markdown
本窗的工作对应 /git:commit；开工第一件事是自己加载对应的 skill：git:commit（推送那一步按稿子里写的用 github-push-fast）。本窗先把改动按增量提交好，再上传。

全部工作由你自己直接做：不要调用 /git:commit 或任何 /as-* 斜杠命令，不要用 task 委派给别的代理——本机的派工守卫会直接拦下这类调用，什么都不会运行。

仓库：C:\Users\rog\tools\opencode-empty-reply-guard。先读 HANDOFF-20261222.md 第 4 节 G、COMMAND-PLAN-20261222.md 第 4 节，以及 C:\Users\rog\.agents\AGENTS.md 的归档闸门和 Verifier 协议两节（§📦、§✅）。

① 提交前检查：git status、git diff、git log --oneline -20；确认没有密钥、令牌、个人对话内容进仓库（exam\papers\raw\ 和 *.log 已在 .gitignore 里，再核对一遍）。剩下的未提交改动按逻辑拆成多个提交，英文约定式提交信息；提交被钩子拦下就停下报告，不要用 --no-verify。
② 文档收尾（只补事实，不改结论）：README.md 补“三层测试、盲考、评审会议”三节和运行命令；docs\incident-2026-12-22.md 第 6 节填实际结果（判分、现场考试、差分比对的数字，全部取自 exam\results\ 和丙窗报告，逐个核对，不要凭印象写）；把 HANDOFF-20261222.md 和 COMMAND-PLAN-20261222.md 里已过期的“未完成”改成完成状态。
③ 写 C:\Users\rog\.agents\DECISION-20261222-empty-reply-guard.md（根因、设计、验证方式、回滚办法、遗留问题）；用 memory_write.py 记一条 L1 观察；过 archive_gate 和 verify_task。
④ 推送：
   python "C:\Users\rog\.config\opencode\skills\github-push-fast\scripts\github_push.py" --dir "C:\Users\rog\tools\opencode-empty-reply-guard" --private
   调用 skill 之后用 log_skill.py 记录。推送失败先判断是不是网络（github.com 时通时断），不要重新认证。

把报告写到 C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W11-archive\REPORT.md：提交列表、各闸门的退出码和输出、仓库 URL、远端可见性（应为 private）；没做成的原样说明。
禁止：结束任何 opencode 窗口；把仓库建成公开的；认证失败时自行重新登录。
```

### 4.8 派单通道事故与修正（2026-12-22 18:20，司令只读实测 `opencode.db` 与仓库）

**事实**

- W1 派单稿在两个窗口里被当成斜杠命令调用：`ses_d63287154ffeTUMW5zQX4ayABM`（16:21 开）和 `ses_d62cd7090ffeJvFz3bTtXzK3u6`（18:01 开），模型都是 `deepseek/deepseek-flash`，代理都是 `Sisyphus - ultraworker`。
- `/as-test` 触发的不是在本窗口执行，而是一个自动子任务：`task(subagent_type="Sisyphus - ultraworker", command="as-test", prompt=<命令模板 + 参数>)`。
- 四次 task 调用（16:21、17:19、17:59、18:01）全部停在 `state.status = running`，`time_created == time_updated`，没有输出、没有错误、没有子会话、没有权限请求行。
- 没有任何测试命令被执行：证据目录不存在；仓库 `git status`、`HEAD=4524b2f`、插件 sha256 都与 4.6 的基线一致。
- 原因（✅ 守卫审计日志 `~\.agents\.dispatch-guard.log` 第 2212–2220 行）：本机 `command\as-test.md`、`as-build.md`、`as-spec.md`、`as-review.md` 的 frontmatter 都是 `subtask: true`，调用即自动发出一个不带契约的 `task()`；本机环境变量 `DISPATCH_STRICT=1`，派工守卫的严格模式拦下一切不带“已登记 unit 的 DISPATCH-CONTRACT”的 `task()`。四次拦截的原因码都是 `MISSING_UNIT`，提示原文以 `(nothing ran)` 结尾。`review_dispatch_gate.py status` 报守卫在每个窗口都已生效。
- `check_plan_only.py` 对这两个会话判 `ok`（因为有委派调用），这个判定在这里不可用；司令改为直接查 `part` 表里的 task 状态。

**修正**

1. 派单稿一律作为普通消息整段粘贴，不要以 `/as-*` 开头调用。各稿第一行的“首选斜杠指令”只是指定，对应的 skill 由窗口里的代理自己加载。
2. （18:50 订正）先前写的“窗口代理切到 `build`”是错的：顶层窗口的代理始终是编排者 `Sisyphus - ultraworker`，`--agent build` 也改不掉（探针会话里记录的 agent 仍是它），TUI 里按 Tab 也不是这条出路。W1 按 4.9 的方式启动。
3. 同理，司令本窗口发出的 `task()` 也被拦（18:22 实测，同一原因码）。执行通道改按 4.9：全程不走 `task()`，窗口自己直接做；4.7 各稿的第一行已据此改写。

### 4.9 执行通道（2026-12-22 18:50，司令用三个一次性探针会话实测后定稿）

**实测**（探针会话标题 `erg-route-probe`、`erg-route-probe-ds`、`erg-route-probe-write`，都没有碰仓库；探针文件在 `%LOCALAPPDATA%\Temp\opencode\erg-route-probe*.md`）：

- 无界面启动可行：`opencode run "<一行消息>" -m <模型> --dir <仓库> --title <标题> --file <派单稿文件>`。`-m` 指定的模型生效（会话记录里 model 分别是 `zhipu-coding/glm-5.4`、`deepseek/deepseek-flash`）。
- 顶层代理始终是编排者 `Sisyphus - ultraworker`；加 `--agent build` 也改不掉（探针会话里记录的 agent 仍是它）。
- 探针里编排者自己运行了 `python --version`（退出码 0），自己用写文件工具落了盘（文件内容核对为 `ok`），全程没有发出 `task()`，守卫日志没有新拦截；无界面模式下 bash 和写文件都没有被权限拦下。
- `--file` 是数组选项，会把它后面的位置参数当成文件名：一行消息必须放在 `--file` 前面（第一次探针就栽在这里，报 `File not found`）。
- 没有验证的部分（⚠️）：探针只跑了一条一秒钟的命令。W1 这种要跑十几分钟、六条命令的任务，编排者会不会中途改用 `task()`，要等 W1 实跑才知道；派单稿里已明令禁止。

**启动模板**（在普通终端里粘贴，不是在 opencode 窗口里）：

```
opencode run "Your complete instructions are in the attached file W<N>.md. Follow it exactly." -m <模型> --dir "C:\Users\rog\tools\opencode-empty-reply-guard" --title "<窗口编号>" --file "C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\dispatch\W<N>.md"
```

| 窗口 | `-m` | 派单稿文件 |
|---|---|---|
| W1、W7、W8、W9、W11 | `deepseek/deepseek-flash` | `C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\dispatch\W<N>.md` |
| W2、W4 | `zhipu-coding/glm-5.4` | 同上 |
| W3、W5、W6、W10 | `kimi-coding/k3.1-pro` | 同上 |

派单稿文件由司令在发单时从 4.5、4.7 存出（W1 已存）。TUI 备选：新窗口选好模型，把派单稿整段作为普通消息粘贴，不调用任何斜杠命令。

**验收时核对实际模型**（只读查库，`<窗口编号>` 换成 `--title` 用的值）：

```
python -c "import sqlite3,os;c=sqlite3.connect('file:'+os.path.expanduser(r'~\.local\share\opencode\opencode.db')+'?mode=ro',uri=True);print(c.execute('select id,agent,model from session where title=?',('<窗口编号>',)).fetchall())"
```


### 4.10 进度记录（司令验收后填写）

| 窗口 | 状态 | 证据 |
|---|---|---|
| W1 第一次尝试（23:31，会话 `ses_d619ed024ffeynHvaO4wUmTvEu`） | 未完成 | 第 1–3 条通过；第 4 条 `INTEGRATION: FAIL`，唯一不对的一格是 `fixed` 的 `real_data_untouched=False`。`test\integration\run.py` 第 57 行比对的是真实库里 `select count(*) from session`，运行期间别的窗口新建了一个会话，所以误判。之后会话在第 4 条重试时中断，没有写报告。教训：跑第 4 条期间，任何窗口都不能新建会话（包括派子代理、`look_at`）。 |
| W1 基线复验（00:02，会话 `ses_d61887663ffe4Ld0gfwbWFqZAS`） | ✅ 通过 | 模型 `deepseek/deepseek-flash`；全程只有 read、bash、write 三类工具调用，没有发出 `task()`。`C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\W1-baseline\REPORT.md` 和 `cmd1.out`–`cmd6.out`：第 1 条 IDENTICAL；第 2 条单元测试 29 通过 0 失败；第 3 条 `GRADER SELFTEST: PASS`；第 4 条 `INTEGRATION: PASS`（211 秒）；第 5 条 `END-TO-END: PASS`（98 秒）；第 6 条探针 P4 `reply='OK'`、`fixes_logged=0`（43 秒）。 |
| 司令复核 W1 | ✅ | 亲自重跑第 1–3 条，退出码都是 0，输出与落盘文件一致；第 4–6 条没有重跑，依据是库里记录的命令原始输出和落盘文件（逐字读过）。仓库 `HEAD=4524b2f`、插件 sha256 与 4.6 一致；临时会话 `ses_guard*` 在库里已清空。 |
| 备注 | ⚠️ | 仓库工作区多出一个未跟踪的 `.omo\` 目录，4.6 的基线里没有。里面是 `run-continuation\` 下三个以司令探针会话命名的 JSON（司令用 `opencode run --dir <仓库>` 做通道探针时留下的），不是插件文件。归档窗口（W11）提交前把它删掉或加进 `.gitignore`。 |
| W2 第一次尝试（00:09–00:24，会话 `ses_d617c5cfbffed4wvyO6d72ftVo`） | 中断 | 模型 `zhipu-coding/glm-5.4`。读文件、v1 提交（`b3ad7d5`）、指纹核对都已完成，spec.md 没有被改动。随后一步推理了 6 分钟，库里记的是 `step-finish reason='length'`、`reasoning=32000`、`output=0`：推理把输出额度用完，一个工具调用都没发出来，无界面进程随即退出。这是 GLM 的已知特性（AGENTS.md §⛔🔒🚫 第 11 条）。对策：GLM 窗口的活要拆小、先写后想，每次编辑只追加一小块；用 `opencode run --session <会话号>` 续做，不必重读文件。W4 的稿子发单前照此改。 |
| W2 续做（00:37–00:43，同一会话） | ✅ 通过 | 模型 `zhipu-coding/glm-5.4`。改成小块追加后写完了 H 节（H.1 到 H.11，第 167–593 行）。司令逐项核对：九条异议编号齐全（R3-M-A6、R3-K-B3、R3-K-B4、R3-DS-C4、R3-M-B4、R3-M-C1、R3-M-C2、R3-M-C3、R3-M-C4），每条都引了原始回包并标了来源和所改条款；`[upheld in round 3]` 7 处、`[voted in round 3]` 2 处、`[for vote in round 4]` 2 处；前 165 行指纹不变；`git log` 只多出 `b3ad7d5`。**REPORT.md 没有产出**：无界面会话的文件工具被限制在仓库目录内，建 `W2-spec-v2\` 目录时报 `Access denied`，随后进程退出。对照表已在规范里（H.10）。 |
| 计划修正（司令，00:50） | — | ① H 节定稿后发现的漏项：`validate.mjs` 要按 H.2（B3、B4 的 v2）改，原计划没派给任何窗口；自检项 F7 到 F11 也要实现。② 据此把原 W3 拆成两窗：**W3a** 只做会议脚本（第四轮加 recheck），**W3b** 做 `grade.mjs`、`validate.mjs` 和自检 F7 到 F11；原 W5 加上 F5、F6。顺序改为 W3a → W4（第四轮）→ W3b → W5，先用最短路径到达第四轮。③ 第四轮的请求要成员对三件事分别表态：v2 整体签认、H.7 的 B6 修正案、H.11 的六条秘书裁量。④ 执行方式：对话窗口加原生 skill 斜杠命令（`/incremental-implementation`、`/test-driven-development`、`/spec-driven-development`、`/code-review-and-quality`）。`/as-*` 八个命令在本机都是 `subtask: true`，而 `DISPATCH_STRICT=1`（HKCU 环境变量）让派工守卫拦下它们发出的子任务，所以不能用；skill 的 SKILL.md 都没有 subtask 标记，在当前窗口执行。司令用 `opencode run --command test-driven-development` 做过一次探针，展开正常、守卫无拦截。 |
| W3a 会议脚本（00:52–01:06，会话 `ses_d6155a475ffeR6CsdcXOzJqfIs`） | ✅ 通过 | 模型 `kimi-coding/k3.1-pro`，窗口用 `/incremental-implementation` 进入，全程没有发出 `task()`。先写假回包测试（红：`parse_round4`、`ORACLES` 不存在），再实现到绿。两个提交：`2ddcc39`（第四轮：提示词、严格解析、分件落盘、参照实现逐字另存）和 `39f6a6d`（`recheck 4`），只含 `exam\facility\meeting.py` 和 `test\facility\test_meeting.py`。司令复核：亲自跑 `python test/facility/test_meeting.py`（7 个测试全过）和 `py_compile`（退出码 0）；读了 `round4_prompt()`，材料只有 `spec.md`，不附插件源码、判分器、已有参照实现；成员模型是 `kimi-k3.1-pro-highspeed`、`deepseek-v4-pro`、`minimax-m4-chunked`；参照实现落到 `exam\oracles\<成员>.mjs`。报告在 `W3a-meeting\REPORT.md`。备注：该窗口披露 codegraph 探索时意外带回了插件源码片段，声明未使用；写 `oracle.mjs` 的窗口（W5）另开新会话，不受影响。 |
| W4 第四轮（08:27–08:56，会话 `ses_d5fb4f61dffeevppzg76auoc0D`） | ⚠️ 部分完成（三家未齐） | 模型 `zhipu-coding/glm-5.4`，窗口用 `/spec-driven-development` 进入。`detach 4` 后：**Kimi** 134 秒回包，approve、vote_b6=adopt、H11 六条 confirm、零异议，参照实现 `exam\oracles\kimi.mjs`（215 行，sha256 `c8cb4083…e1179`）；**DeepSeek** 第一次 EMPTY content（finish=length，300 秒），单独重发后 255 秒回包，approve、adopt、六条 confirm、零异议，`exam\oracles\deepseek.mjs`（207 行，sha256 `9b4c0322…803f8`）；**MiniMax** 两次都是 EMPTY content（stop=max_tokens），342 秒和 1246 秒，记为“未回”（`rounds\round4\minimax.unreturned.md`）。没有反对意见，所以没有复现和复核。司令复核：读了库里的命令原始输出、`kimi.parse.json`、`deepseek.parse.json`，两份参照实现 `node --check` 退出码都是 0，都以 `export default function sanitize(messages)` 导出。秘书报告在 `W4-round4\REPORT.md`。按“没有任一家族拿出可复现的反对意见才算成立”的规则，MiniMax 没拿到表态机会，v2 还不能算定稿。 |
| 计划修正（司令，09:00） | — | MiniMax 失败的原因是一个请求里要的东西太多（签认、表决加一份两百行的参照实现），M4 思考把 32000 的输出额度用光；同样的请求不再重发。加一窗 **W3a2**（Kimi）：给 `meeting.py` 的第四轮加分步模式（请求 A 只要决定，请求 B 只要参照实现），并用它把 MiniMax 的第四轮跑回来。MiniMax 若有异议，再由秘书窗（GLM）做复现和回送复核。 |
| W3a2 分步模式与 MiniMax 实跑（09:02–09:50，会话 `ses_d5f9493b6ffe9SLbzoRbGoxrlx`） | ✅ 代码通过；MiniMax 回包“签认否决” | 模型 `kimi-coding/k3.1-pro`，用 `/incremental-implementation` 进入，先写假回包测试再实现。提交 `62ff79d`（第四轮分步模式：请求 A 只要决定，请求 B 只要参照实现）和 `276854f`（B 空回包时复用 A，并把 B 拆成 B1 分类函数、B2 主函数）。司令复核：`python test/facility/test_meeting.py` 十个测试全过。**MiniMax 实跑**：第一次 A 用 489 秒回包成功，B 空回包（`stop=max_tokens`）；第二次 B 再空，B1 用 164 秒成功，B2 用 465 秒仍被 `max_tokens` 截断。**MiniMax 的决定已落盘**（`rounds\round4\minimax.split-a.txt`、`minimax.parse.json`）：`SIGNOFF object`、`VOTE_B6 adopt`、H11 第 1、3、4 条 object、第 2、5、6 条 confirm；三条异议 **H.1**（分类读取清单没有覆盖“判空白”时抛的异常；Proxy 数组先改后抛时无法保证原样）、**H.3**（结果取 `output.messages` 与“原数组保持不变”两种读法判定相反）、**C4**（值签名不记录 Map 内部条目、属性是数据还是访问器、环的指向；裁剪后的 parts 数组不比较非下标自有键）。三条都对着秘书在 H.11 里自行裁量的第 1、3、4 条。`exam\oracles\minimax.mjs` 仍没有。报告在 `W3a2-minimax\REPORT.md`。 |
| 第四轮汇总（09:50） | ❌ v2 未过会 | Kimi：approve、adopt、六条 confirm、零异议，参照实现已交。DeepSeek：同上。MiniMax：object、adopt、H11 三条 object、三条异议，参照实现未交。B6 修正案三家一致 adopt。按规则，v2 不能定稿；下一步由秘书窗（GLM）做 **W4b**：机械复现三条异议，成立的写成 v3 修正稿（I 节），司令审过后再请三家确认。MiniMax 的参照实现留到 v3 之后再取（契约会变，且要拆成更小的片段）。 |
| W4b 复现与 v3 修正稿（10:51–11:37，会话 `ses_d5f30660fffeNE1JNjAaPkRdVa`） | ✅ 通过（带两条审阅意见） | 模型 `zhipu-coding/glm-5.4`，窗口用 `/spec-driven-development` 进入，没有发出 `task()`。三条异议各写了一个只依据 v2 原文的探针（`rounds\round4\repro-h1.mjs`、`repro-h3.mjs`、`repro-c4.mjs`），全部复现，判定都是成立，记录在 `minimax.repro.md`。`spec.md` 末尾追加 I 节（第 595–938 行）：I.1 规定空白判定（按码元对照 B7 的字符表，不调用任何方法），补全分类读取清单；I.2 A6 的回退只适用于原子失败，非原子失败让考卷无效（B9），由参照实现的具名导出 `nonAtomicFailures` 报告；I.3 结果定义为传入的那个数组，`output.messages` 和钩子返回值都不比较（推翻 H.11 第 3 条），F9 改写、新增 F14；I.4 C7 规定考卷可持有的值（不许 Map、函数、Proxy 等），签名记录属性种类和环的位置，trim 比较 rest 键，F11 改写、新增 F15、F16；另有 F12、F13。前 165 行指纹不变（司令复算）。**司令审阅**：四条修正都对着 MiniMax 的 required_change，论证和自洽性没有发现问题。两点要在第五轮之前处理：① I.1 的 F12 写“the real plugin PASSES”，而同节的“Consequence for existing code”写插件用 `value.trim()`、在改之前会 FAILS，两处矛盾；② I.3 依据的 opencode 行为只读了二进制、标的是 🔶，司令从源码核实（`anomalyco/opencode` 分支 `dev`：`packages/opencode/src/session/prompt.ts` 和 `compaction.ts` 两处都是 `plugin.trigger("experimental.chat.messages.transform", {}, { messages: msgs })` 之后继续用 `msgs`，不读返回值，也不回读 output 对象），可以改成 ✅。**一个后果**：I.1 一旦通过，现有插件的空白判定（`nonEmpty` 用 `trim()`）在 `String.prototype.trim` 被篡改的用例上不符合契约，需要作者改一个函数并重跑 W1。 |
| 计划修正（司令，11:50） | — | 并行两窗：**W2c**（GLM，作者兼秘书）改 I 节两处文字，给插件的空白判定先补失败测试再改成 I.1 的算法，同步已安装副本；**W3a3**（Kimi）给 `meeting.py` 加第五轮（表决 I 节与 I.6，按 v3 分三段收回三家参照实现）。两窗动的文件不重叠。之后 W4c 跑第五轮；v3 过会后重跑 W1。 |
| W2c I 节两处文字与插件空白判定（12:07–12:35，会话 `ses_d5eeab25efferPyVLanczxHFVy`） | ✅ 通过 | 模型 `zhipu-coding/glm-5.4`。① F12 改成与事实一致（插件在改之前 FAILS，按 A1 (v3) 改后 PASSES）；② I.3 的证据补全并改成 ✅：司令给的路径和行号对应的是**标签 v1.19.5**（轻量标签，指向提交 `810c0eb`，正是已安装版本），`dev` 分支上两个文件已迁到 `packages/core/src/session/` 且不再含该钩子名，所以规范引用标签链接而不是 `dev` 链接（这是秘书对司令口径的订正）；③ 先写失败测试（用改前插件忠实复现 RED：29 过 1 败），再把 `nonEmpty` 改成按下标读码元、只用比较运算符对照 B7 的字符表（GREEN 30/30）；131,109 个样本与 `trim()` 差分 0 处不一致；`python install.py` 同步后 `--check` = IDENTICAL。提交 `d4762d4`（父提交 fd1280b）：因为这两个文件带有前几窗未提交的改动，窗口用私有索引构造“HEAD + 仅本次改动”的提交，导出的树单独跑测试 27 个全过，提交后共享索引已修复，剩余未提交差异与开工前一致。插件 sha256 由 `49319dc7…8f07` 变为 `4987d649…94cf`。司令复核：亲自读提交差异（函数体内无任何方法调用）、重跑单元测试（30/30）、`install.py --check` = IDENTICAL、读了改后的 F12 与 I.3 证据段。遗留：I.1 的“Consequence for existing code”一段仍是 W4b 时的现在时（写着插件仍用 `value.trim()`），已过时，交给 W4c 第 0 步改。报告在 `W2c-fixes\REPORT.md`。 |
| W3a3 会议脚本第五轮（12:08–12:20，会话 `ses_d5ee9cca9ffeWlJXDHCai9dNSV`） | ✅ 通过 | 模型 `kimi-coding/k3.1-pro`。先写假回包测试（RED：`round5`、`parse_round5`、`save_round5_answer` 不存在），提交 `fd1280b`；再实现，提交 `e2c1d01`（只含 `exam\facility\meeting.py`）。`round 5 <成员>` 依次请求 A（对 I 节整体 SIGNOFF、I.6 四条逐条 confirm/object、OBJECTION）、B1（空白判定与 `classifyMessage`）、B2（数组改写、非原子失败检测、具名导出 `nonAtomicFailures`）、B3（默认导出 `sanitize`）；B2 附 B1 原文，B3 附 B1、B2 原文；每段要求唯一文件名行和唯一 js 围栏，缺项即停、不覆盖旧 oracle；覆盖 `exam\oracles\<成员>.mjs` 前留档到 `exam\oracles\round4\`。司令复核：亲自跑 `python test/facility/test_meeting.py`（14/14）和 `py_compile`；读了四段提示词和 `round5_prompt`：材料只有 `spec.md` 和该成员自己已交的片段，明确禁止插件源码和别家参照实现。`recheck` 子命令仍只支持第四轮（`meeting.py` 第 958 行）。 |
| 插件改动后的 W1 重跑（司令亲自跑，12:27–12:32） | ⚠️ 五过一待重跑 | 第 1 条 IDENTICAL（插件 `4987d649…94cf`）；第 2 条单元测试 30/30；第 3 条 `GRADER SELFTEST: PASS`；第 4 条 **`INTEGRATION: FAIL`**（只有 `fixed` 那行 `real_data_untouched=False`）；第 5 条 `END-TO-END: PASS`（s1、s2、fresh 三个会话都回复 OK）；第 6 条探针 P4 回复 OK。第 4 条是已知的误判：该检查比对的是真实库里 `select count(*) from session`（`test\integration\run.py` 第 57 行），而重跑期间别的 opencode 窗口新建了会话（库里 12:28:29、12:30:17 各有一条新会话，是另一项任务的 `look_at` 和 kimi-verifier 调用）。不是插件造成的。**待办**：找一个没有任何窗口新建会话的 4 分钟，单独重跑 `python test\integration\run.py`；并把这条检查从“会话总数”改成“只看本次测试目录下的会话”，并入 W3b（Kimi）的范围。 |
| W4c 第五轮（12:48 起，会话 `ses_d5ec56c6dffeTUz24evpXQ7gdy`） | ⚠️ 进行中；模型不符 | 开窗时没有切模型，实际是 `deepseek/deepseek-flash`，不是计划里的 `zhipu-coding/glm-5.4`。DeepSeek 是有表决权的成员家族，由它充当秘书是角色冲突。它已经做完第 0 步（把 I.1 的“Consequence for existing code”改成过去时并写明插件已在 `d4762d4` 改为按码元判定；司令读过，事实准确，前 165 行指纹不变），并在 12:48:41 启动 `detach 5`。第五轮的请求由 `meeting.py` 发出，与窗口模型无关，所以回包仍然有效；但**异议的复现与判定不能由这个窗口做**，已请 Hitchcock 让它只做收集和报告。**已回的决定**：Kimi `SIGNOFF object`、I.6 第 4 条 object（第 1–3 条 confirm），异议 C7：I.4 的受支持值清单把 symbol 列为受支持，而签名把所有 symbol 都记成 `["symbol"]`、symbol 键记成 `String(symbol)`，插件把保留部件里的 `Symbol("before")` 换成 `Symbol("after")` 也能通过。DeepSeek `SIGNOFF object`、I.6 第 4 条 object，同一条漏洞（异议 I.6.4）。两家的 required_change 都给了两个办法：把 symbol 和 symbol 键从受支持值里去掉，或者让签名能区分 symbol。MiniMax 的决定当时未回。 |
| W4c 第五轮收口（12:48–14:17，会话 `ses_d5ec56c6dffeTUz24evpXQ7gdy`，实际模型 `deepseek/deepseek-flash`） | ⚠️ 收集完成，三家未齐 | 第 0 步已完成（I.1 的“Consequence for existing code”改为过去时并写明 `d4762d4`）。`detach 5` 约 12:48 启动。**Kimi**：四个片段全部回齐，`SIGNOFF object`，I.6 第 1–3 条 confirm、第 4 条 object，异议 C7（symbol）。**DeepSeek**：四个片段全部回齐，`SIGNOFF object`，I.6 第 4 条 object，异议 I.6.4（同一个 symbol 漏洞）。**MiniMax**：未回。第一次决定请求 2791 秒三次超时后 FAILED，分类片段 308 秒 EMPTY content 后 UNUSABLE；按规则只重跑一次，决定请求 2153 秒后仍为空（读超时两次、对端断开一次）；到 90 分钟上限记为“未回、不可用”。**两个脚本缺陷暴露**：决定请求失败后进程不退出，继续请求后面三段；第一次运行的后台进程与重跑进程并发写同一组 `minimax.*`，`minimax.log` 出现 NUL 字节。**两份 v3 参照实现不能用**（司令亲自跑 `node --check`）：`kimi.mjs` 第 120 行、`deepseek.mjs` 第 93 行都是 `SyntaxError: Identifier 'classifyMessage' has already been declared`。成员把 B1、B2、B3 写成了三个真正互相 import 的模块，`meeting.py` 却把三段逐字拼成一个文件。W3a3 的假回包测试用的是不带 import 的夹具，所以没测出来。按 Hitchcock 转达的指示，本窗没有做第②步复现。**司令更正**：此前向 Hitchcock 报过“两家参照实现已交、语法检查通过”，那句话没有依据，当时没有亲自看退出码；实际两份都通不过。 |
| 计划修正（司令，14:30） | — | 并行两窗。**W3a4**（Kimi）范围扩大为三项：签认轮次不再写死（第六轮及以后、按 spec 自动读出节字母和条数、决定请求失败即停、成员锁文件）；MiniMax 的附件减到只附要表决的节和实现需要的节、超时可配置、探测一次关闭思考的参数；参照实现改为按模块装配（三个文件加生成的 `index.mjs`，装配前 `node --check` 加动态 import 验证，加 `assemble` 子命令），并用它把第五轮的 kimi、deepseek 重新装配。**W4d**（GLM）复现 symbol 异议、写 v4 修正稿 J 节，并对值签名做一次系统性盲区排查（目标：在受支持的值上，除明文列出的等价外，签名相同则值相同），避免再一轮补一个。两窗文件不重叠。之后 W4e 跑第六轮。 |
| W3a4 签认轮次、MiniMax 请求与参照实现装配（14:24–15:16，会话 `ses_d5e6da9a9ffe2qfm3ljidHQuNO`） | ✅ 通过（另有一处要补） | 模型 `kimi-coding/k3.1-pro`。四个提交：`f72716f`（签认轮次不再写死：轮次 ≥ 6 由 spec.md 的 `<字母>.6` 节读出表决节和条数；决定请求失败即停；成员锁文件；`recheck` 支持第四轮及以后）、`bba192a`（MiniMax 按节附件、超时环境变量 `MEETING_REQUEST_TIMEOUT`、每次尝试写日志；一次探测的记录在 `exam\facility\rounds\minimax-thinking-probe.json`，MiniMax 的接口拒绝关闭思考的参数）、`9f622f1`（参照实现按模块装配：`classify.mjs`、`rewrite.mjs`、`sanitize.mjs` 加生成的两行 `index.mjs`；装配前三次 `node --check` 加一次动态 import；新增 `assemble <轮次> <成员>`；坏的两个拼接文件移到 `rounds\round5\<成员>.concat-broken.mjs`）、`fa9d367`（修正表决节的选择，跳过更早的修正节）。司令复核：亲自跑 `python test/facility/test_meeting.py`（32/32）和 `py_compile`（退出码 0）；两份参照实现共 8 个文件 `node --check` 退出码都是 0；动态 import 两个 `index.mjs`：默认导出是函数、`nonAtomicFailures` 是数组，并各跑了一个基本用例（保留非空消息、删除空步骤）结果正确；六个装配文件与成员存盘的片段逐字一致；`index.mjs` 各两行。**要补的一处**：`signing_spec_attachment` 给 MiniMax 的决定请求只附 `### <字母>.6` 小节（秘书裁量清单），没有附整节修正的规范性文字；`MINIMAX_IMPLEMENTATION_SECTIONS` 也停在 v3（缺 I.3、J.1、J.4、J.5）。开第六轮之前用 **W3a5**（Kimi）改掉。 |
| W4d 复现、v4 修正稿与值签名盲区排查（14:27–15:29，会话 `ses_d5e6b4773ffeGt1MNNBmfKIR1b`） | ✅ 通过 | 模型 `zhipu-coding/glm-5.4`。中途停过一次（推理 31,999 个 token、`reason=length`、零工具调用），Hitchcock 打“继续”后恢复并一直小步推进。① `rounds\round5\repro-symbol.mjs` 复现两条 symbol 异议，判定都是成立（`kimi.repro.md`、`deepseek.repro.md`）。② `spec.md` 追加 J 节（第 952–1327 行）：J.1 symbol 和 symbol 键不是受支持的值（F17）；J.2 第五轮记录；J.3 排查：`signature-audit.mjs` 列 99 对“按 A7 应当算不同”的值，17 对列为可接受的等价、54 对 v3 起已能区分、11 对由 v4 新规则区分、17 对其中一个值不受支持，无未决项；J.4 值签名 v4：对象按“作用域”编号，重复出现的对象记 `["shared", k]`，属性种类细分为 data、accessor:get、accessor:set、accessor:get,set，签名在内存里比较不落文本；J.5 受支持的值 v4：不许 symbol、不许没有取值器也没有设值器的访问器、不许对象跨部件或跨消息共享，七条可接受的等价各带理由（F18、F19）；J.6 列 15 条秘书裁量（每条写明没走的路）；J.7 参照实现由三个模块组成、设施生成入口模块（提案）。前 165 行指纹不变（司令复算）。司令审阅：通读 J 节，论证与探针证据对得上，自洽；J.6 第 14 条把“I 节在一名成员未回的情况下算不算通过”留给会议，这是对的，W4e 会以秘书提案的形式请第六轮表决。 |
| 计划修正（司令，16:50） | — | 开第六轮之前先跑 **W3a5**（Kimi，小改）：MiniMax 的决定请求附整节修正（J.1–J.7），实现请求附件表加上 I.3、J.1、J.4、J.5；然后 **W4e**（GLM）跑第六轮。 |
| W3a5 MiniMax 附件范围（16:54，会话 `ses_d5de4596fffeygkE65nSa5hVhA`） | ✅ 通过 | 模型 `kimi-coding/k3.1-pro`。提交 `e5972fb`（`fix: attach full amendment context to minimax requests`）：MiniMax 的决定请求改为附整节修正（`spec_section(letter)`），说明句改成英文；`MINIMAX_IMPLEMENTATION_SECTIONS` 改为 `("A", "H.1", "H.3", "I.1", "I.2", "I.3", "I.4", "J.1", "J.4", "J.5")`。司令复核：亲自跑测试（32/32）和 `py_compile`，读了改后的两行；报告里第六轮 MiniMax 的决定请求 40,120 个字符，第一个实现请求 68,756 个字符。 |
| W4e 第六轮（17:16 起，会话 `ses_d5dd007e4ffecT4tVIKQib8IjF`，实际模型 `deepseek/deepseek-flash`） | ❌ 第六轮未过会；复现进行中 | 开窗时又没切模型，秘书窗跑在 DeepSeek Flash 上。第 0 步两个检查通过；第 1 步把会议程序句加在 J.6 第 14 条末尾（规范 1328 行，前 165 行指纹不变，司令复算）。`detach 6` 于 17:16 启动。**Kimi**：四段回齐，参照实现已装配（`rounds\round6\kimi.assemble.json`）；`SIGNOFF object`，J.6 第 12 条 object、其余 14 条 confirm；异议 **J.5**：原型检查不能证明“是普通对象”，`Object.setPrototypeOf(new Map([["x",1]]), Object.prototype)` 能通过 C7 的全部检查，改它的条目签名不变；要求加与原型无关的品牌检查（如 `Map.prototype.has.call`），并补 F16、F18 夹具。**DeepSeek**：四段回齐，参照实现已装配；`SIGNOFF object`，J.6 第 11 条 object、其余 14 条 confirm；异议 **J.6.11**：不稳定的访问器能通过校验并让正确的插件失败（`get x(){return this.n++}`：运行前签名记 1，运行后记 2）；要求校验时把每个访问器读两遍比较，不同即判考卷无效。**MiniMax**：决定请求两次都是 `EMPTY content (stop=max_tokens)`，各约 574 秒；附件已减到 40,120 个字符仍不行，需要把表决拆成小请求。17:49 该窗口正在读两条异议准备复现。 |
| W4e 收尾（17:49，会话 `ses_d5dd007e4ffecT4tVIKQib8IjF`） | ✅ 复现通过（秘书窗模型不符已记） | 两条异议都用一次性的 node 探针复现：`rounds\round6\kimi-probe-j5.mjs`（伪装的 Map 被考卷和结果两边的检查接纳；`Map.prototype.set` 改条目后值签名不变；用例被判 PASS）和 `deepseek-probe-j6-11.mjs`（不稳定的取值器通过校验；什么都不改的正确插件运行前后签名不同，`x` 读到 2 和 4，被判 FAIL）。两条都判成立，所以没有回送复核。司令复核：亲自跑两个探针，退出码都是 0，输出里 `objectionHolds: true`（两条），与秘书记录一致；规范 1328 行，前 165 行指纹不变。 |
| 计划修正（司令，18:05） | — | 并行两窗：**W4f**（GLM）写 v5 修正稿 K 节：K.1 与原型无关的身份检查（node:util 的 types 一类），K.2 校验时每个访问器读两遍比较，K.3 第六轮记录并把表决程序改成第七轮对 I、J、K 一起表决，K.6 秘书裁量；**W3a6**（Kimi）把 MiniMax 的决定请求拆成每块最多 5 条、只附被引用的小节，最后单独问 SIGNOFF；实现请求按片段选附件。之后 W4g 跑第七轮。 |
| W3a6 MiniMax 拆块表决（18:56–19:12，会话 `ses_d5dab131fffeZQBGqjggKenCma`） | ✅ 通过 | 模型 `kimi-coding/k3.1-pro`。提交 `9f37a70`（决定请求按 `<字母>.6` 清单每 5 条一块，只附本块条目引用到的小节，各块只要表决；回齐后单独发很短的 SIGNOFF 请求；拼成一份完整决定回包交给现有解析器；块存盘可复用）、`89b4b63`（MiniMax 实现请求按片段选附件：B1 附 A、H.1、I.1；B2 附 A、H.1、H.3、I.2、I.3、J.4；B3 附 A、H.1、I.2、I.3）、`59b3bed`（空提交，窗口为了“一项一提交”建的；未推送，归档时可去掉）。司令复核：亲自跑测试（37/37）和 `py_compile`。按真实规范构造（不发请求）：J.6 第 1–5 条一块 23,995 字符，第 6–10 条一块 17,527 字符，第 11–15 条一块 38,927 字符（其中两条开头不符合引用格式，按规则回退为附整节）；SIGNOFF 约 900 字符；B1 15,203、B2 37,856、B3 21,969 字符。 |
| W4f v5 修正稿（18:55–19:20，会话 `ses_d5dabca98ffeRMAv4Q7pGj90C2`） | ✅ 通过（带两条审阅意见） | 模型 `zhipu-coding/glm-5.4`。规范追加 K 节（第 1330–1610 行，281 行），前 165 行指纹不变（司令复算）。K.1：受支持的值要过原型规则，并且不被 17 行身份检查表中的任何一行点名（`node:util` 的 `types` 判断为主，外加 `WeakRef`、`FinalizationRegistry` 两个方法调用）；探针 `k1-identity-probe.mjs` 对每一行各造了一个“原型改成 Object.prototype”的值，证明它们能过原型规则、被各自的检查认出来；J.3 的清单加了一对（U11，共 100 对）；F16、F18 扩充。K.2：校验时每个带取值器的访问器连读两遍，结果不同就让考卷无效；Limit (v5) 写明还剩三种没保证的情况；探针 `k2-double-read-probe.mjs` 用 13 个夹具对照“读一遍”和“读两遍”；F20。K.3 第六轮记录，并提出第七轮对 I、J、K 三节一起表决。K.6 列 18 条秘书裁量。**司令审阅**：K.1、K.2 与两条异议的 required_change 对得上，论证和探针一致。有两条是秘书处自己点明却没采纳的更宽规则，留着很可能再招一轮异议：K.6 第 8 条（校验前后各记一次签名，不同即无效；探针 residual 行证明不做时正确的插件会失败）和 K.6 第 6 条（“加载时绑定”只写了身份检查，没覆盖 `Reflect.ownKeys` 这类校验器和判分器要用的内建函数）。建议开第七轮之前采纳，见 W4g-pre。另记一处残留：原型被改过的“带私有字段的类实例”仍是受支持的值（K.6 第 5 条），私有状态只有通过自有访问器才能被读到，读得到就比得出。 |
| 计划修正（司令，19:35） | — | 先并行两窗：**W3a7**（Kimi）让 MiniMax 对 I.6、J.6 也逐块表决（它在这两轮都没回话，从没表过态）；**W4g-pre**（GLM）采纳上面两条更宽的规则。然后 **W4g**（GLM）跑第七轮。按真实规范构造的第七轮 MiniMax 请求：K.6 三块分别 21,428、30,938、4,556 字符，SIGNOFF 664 字符（司令实测）。 |
| W4g-pre 采纳两条更宽规则（19:40–19:54，会话未记号，窗口状态栏为 GLM-5.4） | ✅ 通过 | 规范 1641 行，LF，前 165 行指纹不变（司令复算）。K.1 加 *Binding at load*（校验器和判分器调用的每个内建函数在加载时绑定）；K.2 加 **C7 (v5) — the paper does not change while it is validated**（校验前后各记一次每条消息的值签名，不同即无效）；F20 加上 residual 行的反例；K.6 第 6、8 条改写为 adopted。它另写了探针 `rounds\round6\k1-binding-probe.mjs`：Node v24.18.0 下 9 个内建函数都可写，模块考卷求值时全部替换，按名调用与经绑定变量调用 9/9 结果不同（`isMap` 按名对伪装的 Map 答 false）。司令复核：亲自跑该探针，退出码 0，汇总行 `functions 9, replacedWhileEvaluated 9, byNameDiffersFromBoundVariable 9`；读了两段新文字。**它点出两处按“其它不要动”没改、但与新规则不一致的地方**：K.2 的 Limit (v5) 仍写 residual (2) 的考卷 “is valid as well”、“K.6 names the wider rule that was not adopted”；K.5 的脚本清单仍写未采纳、没列新探针。**它点出两个没写的点**：第一次记录抛异常怎么办；两次记录中哪一次用作“运行前记录”。**司令裁定**（交第七轮表决）：residual (2) 改为已无效、只剩更晚读取才改动的情况；K.5 改为已采纳并加新探针；计算签名本身不抛异常（规则 7），万一第一次记录抛了异常同样判无效；两次记录只互相比较，H.3 的运行前记录照旧每题另记。四处在 W4g 第 1 步落实。 |
| W3a7 MiniMax 对更早清单表决（19:40–19:55） | ✅ 通过 | 提交 `b6eb94e`（`feat: collect minimax ballots for earlier signing rounds`），只含 `meeting.py` 和它的测试。`MINIMAX_EARLIER_BALLOT_SECTIONS = ("I", "J")`；第七轮 MiniMax 的请求顺序：I.6 一块、J.6 三块、K.6 各块、SIGNOFF（附已有的 I/J/K 表决）、B1–B3。更早的回包存为 `minimax.ballot-<字母>6-chunk<N>.txt`，缺块只存档和报告，不阻塞本轮。先红（4 个失败）后绿。司令复核：亲自跑测试（39/39）；确认配置行已存在。 |
| W4g 第七轮（20:49–22:55，会话 `ses_d5d0cd3b8ffeaD5OzzgF29DuCn`，模型 `zhipu-coding/glm-5.4`） | ❌ 第七轮未过会；秘书处工作验收通过 | 第 0、1 步完成（规范 1648 行，前 165 行指纹不变，司令复算）。`detach 7` 于 20:51 启动。**Kimi**：四段回齐，参照实现已装配；`SIGNOFF object`，K.6 第 1 条 object、其余 17 条 confirm；异议 **K.1**：改过原型的 `WebAssembly.Global` 不被 17 行身份检查表的任何一行命中，隐藏状态被改后签名不变（Table、Memory 同理）。**DeepSeek**：四段回齐，参照实现已装配；`SIGNOFF object`，K.6 第 5 条 object、其余 17 条 confirm；异议 **K.6.5**：带私有字段的类实例仍是受支持的值，要求立规则。**两条抢先采纳的规则（K.6 第 6、8 条）两家都 confirm。** **MiniMax**：拆块后第一次答上话。I.6：第 2、4 项 object，其余 confirm；J.6：第 1、2 块已回（第 9 项 object），第 3 块连续三次读超时、缺块；K.6：第 1 块已回（第 1、5 项 object，与两家相同），其余块、SIGNOFF、实现片段在 120 分钟上限时未到；后台进程仍在跑。五条 object 的理由：I.6.2 B9 的非原子失败取决于参照实现选的改法；I.6.4 `Object.prototype`、`Array.prototype` 可改，继承状态无约束；J.6.9 空访问器应单独成一种。**复现**：秘书处为七条异议各写了探针（`rounds\round7\`），全部成立（J.6.9 只核了它陈述的事实）。司令复核：亲自跑七个探针，退出码都是 0，输出与记录一致。其中两条是决定性的证据：`minimax-probe-k6-5.mjs` 证明经 eval、Function 构造器、导入的工厂函数三条路径，私有字段实例都能进入考卷，而考卷源码里没有 class 或 new——**DeepSeek 提议的源码检查能被绕过**；`minimax-probe-i6-2.mjs` 证明同一夹具上 splice 报非原子失败而先 defineProperty 再改能成功，本轮上交的两份参照实现都报了非原子失败。秘书处另指出三件事：K.6 第 8 条末句过时；`meeting.py status` 不显示第 6 轮及以后；K.6 十八条按每块 5 条是 4 块不是 3 块。 |
| 计划修正（司令，23:10） | — | 三轮（第六、七轮）证明：把不允许的值一行行往身份检查表里加走不到头，同一类“签名读不到的隐藏状态”每轮都有新变体（Map → WebAssembly、私有字段），而源码级检查已被探针证明可绕过。改从设计上收口：**v6（L 节）规定 JavaScript 考卷在受限 realm 里求值**（只留 Object、Array、JSON 等，删掉其余内建并冻结原型，断掉 Function 构造器和 eval，源码里不许有 class 和私有名）；数组只许普通或整体冻结（取消 B9 和 `nonAtomicFailures`）；空访问器单独成一种。并行两窗：**W4h**（GLM）写 v6 修正稿并带探针；**W3a8**（Kimi）让 `status` 覆盖所有轮次、MiniMax 每块 3 条、不再向 MiniMax 要参照实现。之后 W4i 跑第八轮。 |

## 5. 缩小范围的收尾计划（2026-12-23 夜，Hitchcock 决定）

**决定**：评审循环到此为止（第四到第七轮均未过会，规范草稿与七轮记录原样留档，标明未定稿）。目标收窄为：插件能正常运行、之前“空助手消息弄死会话”的问题不再发生、有可复查的验证证据、上传私有仓库。限期 2026-12-24 一天内完成。

**依据的事实**：第四到第七轮的难缠异议全部来自“考卷可以写成 JavaScript 模块”这一条；三位出题人实际交来的三份考卷全是 JSON；插件本身已装好，W1 六条命令里五条通过（集成测试那条是测试脚本误判）。第七轮 MiniMax 的后台进程在 23:20 前已自行结束（`round 7 minimax decision UNUSABLE`，K.6 未回全、无 SIGNOFF），没有任何进程还在跑。

**完成判据（全部满足才算收尾）**：
1. W1 六条命令全绿，集成测试的误判已修掉。
2. 三份盲考 JSON 考卷机械判分：无效用例跳过并列出；与两份盲写的参照实现不一致的用例列为有争议、不判分；其余用例给出 PASS 或 FAIL。
3. 现场考试 27 次运行（3 份考卷 × 3 个会话 × 3 个模型），全部 PASS；不确定的重跑一次，仍不确定的如实列出。
4. 跨家族只读终审：阻断项为零，或阻断项已处理并记录。
5. 归档并上传私有仓库；README 如实写明验证了什么、没验证什么。

**窗口（Z 系列）**：

| # | 模型 | 斜杠指令 | 做什么 | 派单稿 |
|---|---|---|---|---|
| Z1 | `kimi-coding/k3.1-pro` | `/incremental-implementation` | 把 `exam\live.py` 补到能跑（D1–D7，只用可用用例，`--dry-run`，两个负例） | `dispatch\Z1-live.md` |
| Z2 | `kimi-coding/k3.1-pro` | `/incremental-implementation` | 判分器加 `--exclude-invalid-cases`、`--oracle`、`--json`；集成测试的会话检查改稳；有余力做 JSON 随机差分 | `dispatch\Z2-grader.md` |
| Z3 | `deepseek/deepseek-flash` | `/test-driven-development` | 跑 W1 六条、三份考卷判分、差分（若有）、27 次现场考试，原始输出落盘 | `dispatch\Z3-run.md` |
| Z4 | `kimi-coding/k3.1-pro` | `/code-review-and-quality` | 只读终审：插件、测试有没有被削弱、缩小后的判分有没有放水口子、仓库有没有密钥 | `dispatch\Z4-review.md` |
| Z5 | `deepseek/deepseek-flash` | `/git:commit`（推送用 `github-push-fast`） | 分增量提交、README、事故记录、HANDOFF 收尾、过归档闸门、建私有仓库推送 | `dispatch\Z5-archive.md` |

Z1 和 Z2 动的文件不重叠，同时开。Z4 与 Z5 之间不重叠，Z4 可以和 Z5 的文档部分同时开，推送要等 Z4 的阻断项清零。

**明确不做、写进 README 的已知限度**：JavaScript 模块考卷的判分（冻结数组、抛异常的访问器、带隐藏状态的值）没有设施支持，这些边界只由作者自己的单元测试和判分器自检覆盖；规范 H 到 L 节是草稿，没有经会议定稿；MiniMax 没有交参照实现。

### 5.1 收尾结果（2026-12-24，最终状态）

| 完成判据 | 最终状态 | 证据目录 / 文件 |
|---|---|---|
| 1. W1 六条命令全绿，集成测试误判已修 | ✅ 全部通过：install `IDENTICAL`、单元 35 pass / 0 fail、判分器自检 `GRADER SELFTEST: PASS`、集成 `INTEGRATION: PASS`、端到端 `END-TO-END: PASS`、探针 P4 `exit=0 reply='OK'`；插件 sha256 `43eb48f30a2c2f4938ef168d02dee5dded93c5dac9d884dfe25ba01938d2816e` | `C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\ZB-run\1.out`–`6.out`、`REPORT.md` |
| 2. 三份盲考 JSON 考卷机械判分 | ✅ 退出码 0：85 PASS / 0 FAIL / 6 excluded / 0 disputed（共 91 题）；Kimi 29/0/1/0、DeepSeek 28/0/3/0、MiniMax 28/0/2/0；两份过闸参照实现 Kimi 第七轮 + DeepSeek 第四轮各 36/36，DeepSeek 第七轮 21/36 被拒未用 | `ZB-run\7.out`、`exam\results\`、`Z4-review\REPORT.md` |
| 2a. 随机差分（JSON） | ✅ 2000 组、seed `20261224`，对两份过闸参照实现各 0 分歧；`DIFF SELFTEST: PASS` | `ZB-run\8a.out`、`8b.out`、`exam\results\diff-20261224-2000.json` |
| 3. 现场考试 27 次运行全部 PASS | ✅ 3 份考卷 × 3 会话 × 3 模型 = 27/27 PASS，0 FAIL、0 BLOCKED、attempts=1；模型 `kimi-coding/k3.1-pro`、`zhipu-coding/glm-5.4`、`deepseek/deepseek-flash`；每份 3 个预检不计入 27 | `ZB-run\9a.out`、`9b.out`、`9c.out` |
| 4. 跨家族只读终审阻断项为零或已处理并记录 | ✅ Z4 五项阻断均已处理：B1 `e75cc4e`、B2 `9406c9e`、B3 `78bdd30`、B4 `ZB-run` 在最终 SHA 重跑 e2e/P4、B5 `.gitignore` 加 `.omo/`；README 已按 N7 六条如实重写 | `Z4-review\REPORT.md`、`ZB-run\REPORT.md`、`README.md`、`DECISION-20261224-empty-reply-guard.md` |
| 5. 归档并上传私有仓库；README 如实写明验证范围 | ✅ 归档见 `DECISION-20261224-empty-reply-guard.md`；提交、推送、私有可见性核对与闸门输出见 Z5 报告 | `C:\Users\rog\.agents\evidence\empty-reply-guard-20261222\Z5-archive\REPORT.md` |

**仍未定稿/未验证（原样保留在 README）**：JavaScript 模块考卷判分无设施支持；规范评审开到第七轮没有定稿（`exam/facility/spec.md` 顶部已标 DRAFT）；MiniMax 未交参照实现；现场考试不比较保留 part 内容。
