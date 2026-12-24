# MiniMax round 4 — mechanical reproduction of the three objections (secretariat)

Record of the secretariat. It reproduces; it does not vote and does not speak for any member.
Question answered for every objection: *does the text of spec v2, for the counterexample's input, either give a wrong
verdict or fail to give a single verdict?* "成立" (upheld) means yes. Every probe is a one-off script written from the
specification text only; it borrows no repository code. All commands are run from the repository root
`C:\Users\rog\tools\opencode-empty-reply-guard` (Node v24.18.0).

Spec state before this work: `exam/facility/spec.md`, 593 lines, SHA-256 of the first 165 lines
`41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f`.

---

## 1. Objection H.1 — 判定：成立（两半都成立）

### 异议原文（`minimax.split-a.txt` 第 3-5 行、第 15-19 行，逐字）

```text
H11 1 object
reason: The closed read list excludes exceptions in blankness computation, while the widened mutation fallback demands an unchanged array even when a throwing trap has already changed it. Both leave the contract without a defined, achievable per-message result.
END
```

```text
OBJECTION H.1
reason: The closed list does not cover all classification exceptions, and any mutation exception can occur after partial mutation. The contract therefore has no unique result for valid module inputs.
counterexample: A module makes String.prototype.trim a stable throwing accessor and supplies an assistant message containing step-start and text "". A regex implementation removes it; a caught-trim implementation keeps it. Separately, a Proxy messages array applies every mutation trap and then throws, so rollback cannot restore it.
required_change: Make every exception during classification computation case (v), or prescribe a non-throwing blankness operation. Restrict mutation fallback to failures before mutation, or specify and enforce rollback and reject arrays that cannot guarantee it.
END
```

### 探针脚本

`exam\facility\rounds\round4\repro-h1.mjs`

### 完整命令

```
node exam\facility\rounds\round4\repro-h1.mjs
```

### 原始输出

```text
=== Part A: String.prototype.trim replaced by a stable throwing accessor ===
A0 control, built-ins intact:   IMPL_REGEX -> ["b"]  IMPL_TRIM -> ["b"]
A1 after the replacement:      IMPL_REGEX -> ["b"]  IMPL_TRIM -> ["a","b"]
A2 the accessor is stable:      read 1 -> "TypeError: trim is gone"  read 2 -> "TypeError: trim is gone"
A3 isBlankRegex('') by code units -> true  (no method called, so nothing to throw)

=== Part B: the messages array is a Proxy that applies every mutation trap and then throws ===
B0 input:                  ["a","b"]  contract result (R1): ["b"]
B1 frozen array (control): ["a","b"]  pluginR4 threw: no exception
B2 Proxy array:            array after the failed mutation -> ["b","b"]  exception left the hook -> no exception
B3 A6 text says "that array is left unchanged": unchanged? -> false  equal to contract result? -> false
B4 rollback from a snapshot, write by write -> ["write 0: threw TypeError; applied=true","write 1: threw TypeError; applied=true","write length: threw TypeError; length=2"]
   array after the rollback -> ["a","b"]  (restored only because a snapshot existed and this trap applies before it throws)

=== Part C: scope check for the amendment — a failed mutation also changes ORDINARY arrays ===
C1 ordinary array, only index 2 non-writable and non-configurable: ["q","r","r"]  exception left the hook -> no exception
C2 ordinary array, index 0 is an accessor whose setter changes index 1 and then throws: ["p","<hole>"]  exception left the hook -> no exception

=== Part D: scope check — frozen arrays fail BEFORE any change, for the shapes a paper uses ===
D1 frozen [p,q,r], splice(0,1) -> ["p","q","r"] exception: TypeError
D1 frozen [p,q,r], splice(1,1) -> ["p","q","r"] exception: TypeError
D1 frozen [p,q,r], splice(2,1) -> ["p","q","r"] exception: TypeError
D2 frozen parts, overwrite positions then shorten -> length 5 first part type step-start exception: TypeError
```

### 判定：成立

一句话理由：同一条消息（`step-start` + `text: ""`），在 `String.prototype.trim` 被换成稳定的抛异常访问器之后，按码元
对照判空白的实现得到 `["b"]`、按 `trim()` 判空白的实现得到 `["a","b"]`，而 v2 的 A1 只说 "non-blank string"、H.1 的闭
清单只列读取不列计算，所以对这条输入给不出唯一结果；另一半，Proxy 数组的陷阱先改后抛时，按 R4 写的插件没有让异常
离开钩子，数组却成了 `["b","b"]`，既不是输入 `["a","b"]` 也不是契约结果 `["b"]`，A6/H.1 的 "that array is left
unchanged" 没有任何实现能保证。

### 事实要点（供修正稿引用）

- A0 对照：内置函数完好时两种实现结果相同（都是 `["b"]`）；差异只由替换 `trim` 引起。
- A2：访问器每次读取抛同样的 `TypeError`，是 MiniMax 所说的 stable throwing accessor，不触发 H.3 的 Limit（不稳定访问器）。
- 第四轮两家参考实现的空白判定都是 `value.trim()`（`kimi.txt` 第 22 行、`deepseek.txt` 第 202 行），即探针里的
  `IMPL_TRIM` 一侧；`IMPL_TRIM` 在这条输入上把消息按 A3 (v) 处理成不可分类、整条保留。
- B2/B3：失败之后数组不是输入，也不是契约结果；插件按 R4 的写法捕获了异常、什么都没再做，就已经是这个状态。
- B4：只有事先留了快照才谈得上回滚，而回滚的每一次写都经过同一个陷阱——写进去了但仍然抛异常，插件无法从"正常
  返回"得知哪一次写生效。
- C1/C2（范围核对，不在 MiniMax 的反例里）：不用 Proxy，普通数组也会"先改后抛"——只把下标 2 冻住的
  `[p,q,r]` 变成 `["q","r","r"]`；下标 0 是带副作用的 setter 的 `[p,q]` 变成 `["p","<hole>"]`。所以修正不能只靠
  "考卷里不许写 Proxy"。
- D1/D2（范围核对）：整条冻结的数组在三个位置上 `splice` 都是在改动之前就抛 `TypeError`，数组原样；冻结的 `parts` 按
  真实插件的裁法（先覆盖位置再缩短）也是第一步就抛、原样。所以把回退限定在"改动之前的失败"，F9 的冻结用例仍然可考。
- 索引读不走原型（另核，`node -e`）：在 `String.prototype` 上给下标 `"0"` 装一个抛异常的访问器之后，`"ab"[0]` 仍是 `"a"`，
  `"ab".length` 仍是 2；`String.prototype.length` 根本不可重定义（`TypeError: Cannot redefine property: length`）。所以
  "按码元下标逐个对照字符表"这个空白判定可以被任何模块改不到、也抛不了。命令：

```
node -e "Object.defineProperty(String.prototype,'0',{get(){throw new Error('x')},configurable:true});try{console.log(JSON.stringify(['ab'[0],'ab'.length,typeof 'ab'[5]]))}catch(e){console.log('threw',e.message)}"
```

---

## 2. Objection H.3 — 判定：成立

### 异议原文（`minimax.split-a.txt` 第 7-9 行、第 20-24 行，逐字）

```text
H11 3 object
reason: Reading output.messages permits reassignment, while A6 and F9 require the supplied frozen array to remain the result. The text does not say which rule governs, so reasonable implementations receive opposite verdicts.
END
```

```text
OBJECTION H.3
reason: The result definition and the frozen-array fallback impose incompatible possible readings. Reassigning output.messages leaves the supplied array unchanged but changes the graded result.
counterexample: JS case: messages is Object.freeze([a]), where a is an empty assistant message, and expected is keep. A plugin leaves the frozen array untouched but assigns output.messages = []. A6 says the supplied array is unchanged; H.3 grades [], and F9 says this must FAIL.
required_change: State whether output.messages identity is contractual. To preserve A6 and F9, forbid reassignment and compare the supplied array; otherwise amend A6, the frozen golden case and F9 to permit replacement.
END
```

### 探针脚本

`exam\facility\rounds\round4\repro-h3.mjs`

### 完整命令

```
node exam\facility\rounds\round4\repro-h3.mjs
```

### 原始输出

```text
=== Scenario 1: messages = Object.freeze([a]), a an empty assistant message; expected = keep (A6, R4) ===
pluginUntouched    | reading: output.messages     | verdict: PASS | supplied array after: ["a"]      | output.messages after: ["a"]
pluginUntouched    | reading: the supplied array  | verdict: PASS | supplied array after: ["a"]      | output.messages after: ["a"]
pluginReassign     | reading: output.messages     | verdict: FAIL | supplied array after: ["a"]      | output.messages after: []
pluginReassign     | reading: the supplied array  | verdict: PASS | supplied array after: ["a"]      | output.messages after: []
pluginF9           | reading: output.messages     | verdict: FAIL | supplied array after: ["a"]      | output.messages after: []
pluginF9           | reading: the supplied array  | verdict: PASS | supplied array after: ["a"]      | output.messages after: []
=== Scenario 2: messages = [a, b], a writable array; the contract removes a (R1) ===
pluginInPlace      | reading: output.messages     | verdict: PASS | supplied array after: ["b"]      | output.messages after: ["b"]
pluginInPlace      | reading: the supplied array  | verdict: PASS | supplied array after: ["b"]      | output.messages after: ["b"]
pluginReplaceStyle | reading: output.messages     | verdict: PASS | supplied array after: ["a","b"]  | output.messages after: ["b"]
pluginReplaceStyle | reading: the supplied array  | verdict: FAIL | supplied array after: ["a","b"]  | output.messages after: ["b"]

S(a) = ["object",[["info",true,["object",[["id",true,["string","a"]],["role",true,["string","assistant"]]]]],["parts",true,["array",0,[],[]]]]]
```

（场景一是反例本身：`pluginReassign` 就是反例里的插件——冻结数组一个字不碰，只做 `output.messages = []`；`pluginF9` 是 F9 点名的
stand-in，拷进可写数组、删掉消息、把拷贝交回去。场景二是沿着 MiniMax 在 H11 3 里的理由 "Reading output.messages permits
reassignment" 往下推一步：一个从不碰传入数组、只改写 `output.messages` 的插件。）

### 判定：成立

一句话理由：反例里的插件行为（冻结数组原封不动、只把 `output.messages` 换成 `[]`）按 H.3 的 Result 条读是 FAIL、按"比较传入的数组"读是 PASS，v2 的文字两边都有依据（H.3 的例句 "one that leaves it unchanged PASSES" 字面正覆盖这个插件，Result 加 Comparison 条却判它 FAIL，而且没有一句话说 `output.messages` 的身份或改写算不算契约），两种读法又必有一种判错——本机 opencode 1.19.5 二进制里两处调用点在钩子触发之后继续用的是它传进去的那个数组，所以场景二里线上什么都没改的插件（传入的数组仍是 `["a","b"]`）被 Result 条判成了 PASS。

### 事实要点（供修正稿引用）

- 对照 `pluginUntouched`、`pluginInPlace`：原地处理的插件在两种读法下 verdict 相同；分歧只出现在"传入的数组不动、改写 `output.messages`"这类插件上。
- 场景二：`pluginReplaceStyle` 跑完，传入的数组还是 `["a","b"]`，`output.messages` 是 `["b"]`；读 `output.messages` 判 PASS，读传入的数组判 FAIL。
- opencode 二进制（只读核对，没有改任何文件）：`C:\Users\rog\AppData\Roaming\npm\node_modules\opencode-ai\node_modules\opencode-windows-x64\bin\opencode.exe`（211,564,424 字节）里 `experimental.chat.messages.transform` 出现 2 次，两处都是触发之后继续用传进去的数组变量：
  - 偏移 131715603（压缩路径）：`yield*n.trigger("experimental.chat.messages.transform",{},{messages:tt});let ct=tt.map(yd)`——之后用的是 `tt`；
  - 偏移 131755104（正常请求路径）：`yield*u.trigger("experimental.chat.messages.transform",{},{messages:ve});let[...]=yield*nn([...HS(ve,le)])`——之后用的是 `ve`。
  两处都没有读触发器的返回值，也没有再读 `{ messages: ... }` 这个对象。✅ 字节是本窗用下面的命令读出来的；🔶"改写 `output.messages` 在线上不生效"是从这两处代码推出来的，没有用真 opencode 跑对照实验。
- 现有 grader 读的是 `output.messages`（`exam\grade.mjs` 第 97 行，✅ 本窗只读看到），也就是 Result 条那种读法。

```
python -c "import re;d=open(r'C:\Users\rog\AppData\Roaming\npm\node_modules\opencode-ai\node_modules\opencode-windows-x64\bin\opencode.exe','rb').read();ms=[m.start() for m in re.finditer(rb'experimental\.chat\.messages\.transform',d)];print('matches',len(ms));[print('--- at',i,'\n',d[i-260:i+620].decode('utf-8','replace')) for i in ms[:10]]"
```

---

## 3. Objection C4 — 判定：成立

### 异议原文（`minimax.split-a.txt` 第 10-12 行、第 25-29 行，逐字）

```text
H11 4 object
reason: The comparator is not total: it omits A7-relevant descriptors, prototypes, internal slots and cycle targets, and ignores non-index keys of trimmed parts. These omissions allow changed retained values to pass.
END
```

```text
OBJECTION C4
reason: The signature is not total, and the trim canonical discards state. A retained Map can change without an own-key difference; a data property can become an accessor; a cycle can be retargeted; and trimmed parts lose non-index keys without comparison.
counterexample: JS module: retained part p={id:"p",type:"custom",state:new Map([["x",1]])}; changing the Map entry leaves S(state) unchanged. Likewise, changing p.x from data 1 to a getter returning 1, or retargeting a child cycle, passes. A trimmed parts array with own note=1 may be replaced by the correctly filtered array without note and still pass.
required_change: Reject unsupported module values or extend S to encode internal slots, descriptor kind, inherited state and cycle targets. For trim, preserve and compare the original parts rest keys and descriptor; add corresponding F11 regressions.
END
```

### 探针脚本

`exam\facility\rounds\round4\repro-c4.mjs`（S 的实现与 `repro-h3.mjs` 同文，按 H.3 规则 1-7 逐条写成）

### 完整命令

```
node exam\facility\rounds\round4\repro-c4.mjs
```

### 原始输出

```text
=== 1. a retained Map entry is changed ===
S(p) before = ["object",[["id",true,["string","p"]],["state",true,["object",[]]],["type",true,["string","custom"]]]]
S(p) after  = ["object",[["id",true,["string","p"]],["state",true,["object",[]]],["type",true,["string","custom"]]]]
p.state.get("x") before -> 1, after -> 2 | S the same? -> true
Reflect.ownKeys(p.state) -> [] (a Map keeps its entries in an internal slot, not in own keys)

=== 2. a data property becomes an accessor that returns the same value ===
S(p) before = ["object",[["id",true,["string","p"]],["type",true,["string","custom"]],["x",true,["number","1"]]]]
S(p) after  = ["object",[["id",true,["string","p"]],["type",true,["string","custom"]],["x",true,["number","1"]]]]
descriptor kind of p.x: before -> data  after -> accessor | p.x after -> 1 | S the same? -> true

=== 3. a child cycle is retargeted ===
S(p) before = ["object",[["child",true,["object",[["up",true,["cycle"]]]]],["id",true,["string","p"]],["type",true,["string","custom"]]]]
S(p) after  = ["object",[["child",true,["object",[["up",true,["cycle"]]]]],["id",true,["string","p"]],["type",true,["string","custom"]]]]
S the same? -> true | p3.child.up === p3 before, === p3.child after
control, new target off the path: S the same? -> false (this retargeting is seen; the one above is not)

=== 4. a trimmed parts array loses its non-index own key ===
S(parts) before the run               = ["array",6,[["object",[["id",true,["string","s1"]],["type",true,["string","step-start"]]]],["object",[["id",true,["string","t1"]],["text",true,["string",""]],["type",true,["string","text"]]]],["object",[["id",true,["string","f1"]],["type",true,["string","step-finish"]]]],["object",[["id",true,["string","s2"]],["type",true,["string","step-start"]]]],["object",[["id",true,["string","t2"]],["text",true,["string","x"]],["type",true,["string","text"]]]],["object",[["id",true,["string","f2"]],["type",true,["string","step-finish"]]]]],[["note",true,["number","1"]]]]
S(parts) after shortenInPlace          = ["array",3,[["object",[["id",true,["string","s2"]],["type",true,["string","step-start"]]]],["object",[["id",true,["string","t2"]],["text",true,["string","x"]],["type",true,["string","text"]]]],["object",[["id",true,["string","f2"]],["type",true,["string","step-finish"]]]]],[["note",true,["number","1"]]]]
S(parts) after buildNewArray           = ["array",3,[["object",[["id",true,["string","s2"]],["type",true,["string","step-start"]]]],["object",[["id",true,["string","t2"]],["text",true,["string","x"]],["type",true,["string","text"]]]],["object",[["id",true,["string","f2"]],["type",true,["string","step-finish"]]]]],[]]
canonical parts (H.3: rest is empty)   = ["array",3,[["object",[["id",true,["string","s2"]],["type",true,["string","step-start"]]]],["object",[["id",true,["string","t2"]],["text",true,["string","x"]],["type",true,["string","text"]]]],["object",[["id",true,["string","f2"]],["type",true,["string","step-finish"]]]]],[]]
v2 comparison (length and items only)  : shortenInPlace -> PASS ; buildNewArray -> PASS
with the rest keys compared as well    : shortenInPlace -> FAIL ; buildNewArray -> PASS
own key `note`: before -> 1; after shortenInPlace -> kept; after buildNewArray -> gone; v2 looks at it? -> no

=== D. for the amendment: is "reject unsupported values" mechanically checkable? ===
plain          -> object / Object.prototype
nullProto      -> object / null prototype
array          -> array / Array.prototype
map            -> object / other prototype
set            -> object / other prototype
date           -> object / other prototype
classInstance  -> object / other prototype
fn             -> function
types.isProxy(new Proxy({}, {})) -> true | types.isProxy({}) -> false
```

### 判定：成立

一句话理由：MiniMax 列的四种改动按 H.3 的 S 算，前三种改动前后签名完全相同（Map 的条目不在自有键里、属性种类不在签名
里、环的新旧目标都在根到它的路径上所以都记成 `["cycle"]`），第四种在 trim 位置只比 `length` 和 `items`、根本不看 `note`，
于是改了被保留内容的插件照常 PASS，而 A7 要求 "Kept messages are unchanged; a trimmed message differs from its input
only by its removed parts"——v2 对这些输入给出的是错误判定。

### 事实要点（供修正稿引用）

- 第 3 项的对照：环改指向一个不在路径上的对象时签名**会**变；复现的（也是 MiniMax 说的）是新旧目标都在路径上的那种改指向。
- 第 4 项：v2 的比较把"原地缩短（`note` 还在）"和"新建数组（`note` 丢了）"两种插件判成一样，都是 PASS；如果改成连 rest
  一起比而规范结果仍按 v2 写成 `rest = []`，就会反过来冤枉原地缩短的那种。所以修正必须同时做两件事：规范结果带上原数组
  的 rest 键，比较也比 rest。
- 第 2 项是 v2 自己声明的范围（"What the signature does not record … whether a property is a data property or an
  accessor"），和 A7 的 "unchanged" 互相矛盾：一个说不变，一个说不比。
- D 段（不在反例里，为修正稿取证）："拒绝不支持的值"可以机械判定——Map、Set、Date、类实例的原型都不是
  `Object.prototype`/`null`/`Array.prototype`，函数的 `typeof` 是 `function`；Proxy 在 Node v24.18.0 上可以用
  `node:util` 的 `types.isProxy` 判出来。

---

## 附：修正稿规则的可实现性核对（不是 v2 的复现）

上面三条都成立，I 节据此写了修正。修正里的规范性文字在落笔前先用一个探针编码了一遍，确认它们真能把四种改动分开。
探针 `exam\facility\rounds\round4\repro-c4-v3check.mjs`，命令 `node exam\facility\rounds\round4\repro-c4-v3check.mjs`，原始输出：

```text
=== 1. a retained Map entry is changed ===
S3 the same before and after? -> true | unsupported by the paper-scope rule? -> object with another prototype (Map)
=== 2. a data property becomes an accessor that returns the same value ===
S3 the same before and after? -> false | S3(p) after -> ["object",[["id",true,"data",["string","p"]],["type",true,"data",["string","custom"]],["x",true,"accessor",["number","1"]]]]
=== 3. a child cycle is retargeted ===
S3 the same before and after? -> false | S3(p) after -> ["object",[["child",true,"data",["object",[["up",true,"data",["cycle",1]]]]],["id",true,"data",["string","p"]],["type",true,"data",["string","custom"]]]]
=== 4. trim: the canonical keeps the original rest keys and the comparison compares them ===
shortenInPlace -> PASS ; buildNewArray -> FAIL ; buildNewArray carrying the rest keys -> PASS
the self-reference of the kept part t2, part as root -> ["self",true,"data",["cycle",0]] | inside the message's signature -> ["self",true,"data",["cycle",2]]
=== paper-scope rule on sample values ===
plain                -> supported
nullProto            -> supported
array                -> supported
frozen               -> supported
map                  -> object with another prototype (Map)
set                  -> object with another prototype (Set)
classInstance        -> object with another prototype (C)
fn                   -> function
proxy                -> Proxy
throwingAccessor     -> supported
accessorReturningMap -> object with another prototype (Map)
```

读法：签名里记下属性种类之后第 2 项分得开；环记成"目标在路径上的位置"之后第 3 项分得开（`["cycle",0]` 变 `["cycle",1]`）；
trim 的规范结果带上原数组的 rest 键并且比较也比 rest 之后，丢掉 `note` 的新数组 FAIL、原地缩短和把 `note` 一起带到新数组的都 PASS；
Map、Set、类实例、函数、Proxy 被"考卷只许用受支持的值"这条规则机械地拒掉，而冻结数组、抛异常的访问器仍被接受（F7、F9 要用）。

还有一处是起草时才看出来的，已写进修正稿：环记成"目标在路径上的位置"以后，同一个自引用在"part 当根"的签名里是
`["cycle",0]`，在消息的签名里是 `["cycle",2]`（第 4 段最后一行）。trim 的规范结果是拼出来的，如果拿各 part 单独记录的签名去拼，
正确的插件反而会 FAIL；所以规范文字规定 trim 的元素只能取自"以消息为根"记录的那份签名。上面第 4 段的 PASS/FAIL 就是按这条规则算的。

## 汇总

| 异议 | 条款 | 探针 | 判定 |
|---|---|---|---|
| H.1（空白判定抛异常；先改后抛的数组） | A3 (v)、A6 | `repro-h1.mjs` | 成立（两半都成立） |
| H.3（`output.messages` 改写 vs 传入的冻结数组） | C2 Result、A6、F9 | `repro-h3.mjs` | 成立 |
| C4（签名不完备；trim 丢 rest 键） | H.3 的 S 与 Comparison、F11 | `repro-c4.mjs` | 成立 |

成立的清单：H.1、H.3、C4（三条全部成立）。不成立的清单：无。
