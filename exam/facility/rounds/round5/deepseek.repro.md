# DeepSeek round 5 — mechanical reproduction of objection I.6.4 (secretariat)

Record of the secretariat. It reproduces; it does not vote and does not speak for any member.
Question answered: *does the text of spec v3, for the counterexample's input, give a wrong verdict?* "成立" (upheld)
means yes. The probe is a one-off script written from the specification text only; it borrows no repository code.
All commands are run from the repository root `C:\Users\rog\tools\opencode-empty-reply-guard` (Node v24.18.0).

Spec state before this work: `exam/facility/spec.md`, 950 lines, SHA-256 of the first 165 lines
`41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f`.

---

## Objection I.6.4 — 判定：成立

### 异议原文（`deepseek.split-a.txt` 第 8-12 行、第 13-17 行，逐字）

```text
I6 4 object
reason: C7 admits symbols as supported, but S encodes every symbol identically and H.3 says which symbol is not recorded. A plugin can swap a retained symbol for another same-description symbol; the grader sees no change, violating A7.
counterexample: Module case: messages=[{info:{id:"m",role:"assistant"},parts:[{id:"p",type:"text",text:"x"}],tag:Symbol("x")}], expected=[{id:"m",action:"keep",sent_parts:["p"]}]. Plugin sets messages[0].tag=Symbol("x"). Before and after S(tag)=["symbol"], so the case PASSES though the kept message changed.
required_change: Either remove symbol from C7 supported values, or extend S to distinguish symbols and record which symbol it is; add a self-check that replacing a retained symbol with a same-description symbol FAILS.
END
```

```text
OBJECTION I.6.4
reason: C7 admits symbols as supported, but S encodes every symbol identically and H.3 says which symbol is not recorded, so a plugin can change a kept symbol without detection.
counterexample: Module case: messages=[{info:{id:"m",role:"assistant"},parts:[{id:"p",type:"text",text:"x"}],tag:Symbol("x")}], expected=[{id:"m",action:"keep",sent_parts:["p"]}]. Plugin sets messages[0].tag=Symbol("x"). S(tag)=["symbol"] before and after; grader passes, violating A7.
required_change: Remove symbol from C7 supported values, or extend S to distinguish symbols by description and occurrence and record the symbol; add a self-check covering same-description replacement.
END
```

### 探针脚本

`exam\facility\rounds\round5\repro-symbol.mjs`（`S` 按 H.3 规则 1、2、3、5、7 原文，规则 4、6 按 I.4 的 "Value signature (v3)"
逐条写成；考卷是否有效按 C7 (v3) 的清单判；判定按 H.3 / I.4 的记录、规范结果与比较）

### 完整命令

```
node exam\facility\rounds\round5\repro-symbol.mjs
```

### 原始输出

```text
=== A. Kimi C7 — a symbol VALUE in a retained part is replaced (Symbol("before") -> Symbol("after")) ===
expected            -> [{"id":"a","action":"keep","sent_parts":["p"]}]
paper valid by C7 (v3)? -> yes (a symbol is a supported value)
S(message) before   = ["object",[["info",true,"data",["object",[["id",true,"data",["string","a"]],["role",true,"data",["string","assistant"]]]]],["parts",true,"data",["array",1,[["object",[["id",true,"data",["string","p"]],["type",true,"data",["string","custom"]],["x",true,"data",["symbol"]]]]],[]]]]]
S(message) after    = ["object",[["info",true,"data",["object",[["id",true,"data",["string","a"]],["role",true,"data",["string","assistant"]]]]],["parts",true,"data",["array",1,[["object",[["id",true,"data",["string","p"]],["type",true,"data",["string","custom"]],["x",true,"data",["symbol"]]]]],[]]]]]
S the same?         -> true
x before -> Symbol(before) ; x after -> Symbol(after) ; same symbol? -> false
verdict             -> PASS (A7: the kept message must be unchanged)
=== B. symbol KEYS on a retained part (Kimi: "symbol-keyed own properties have the same defect") ===
B1 value under the symbol key changed 1 -> 2 | S the same? -> false | verdict -> FAIL
   entry before = ["Symbol(k)",true,"data",["number","1"]]
   entry after  = ["Symbol(k)",true,"data",["number","2"]]
B2 key Symbol("k") replaced by another Symbol("k") | S the same? -> true | verdict -> PASS
   entry after  = ["Symbol(k)",true,"data",["number","1"]]
B3 key Symbol("k") replaced by the string key "Symbol(k)" | S the same? -> false | verdict -> FAIL   (the part's other keys are "id", "type": a symbol key is sorted after every string key, the string is not)
B3b same on a part whose other key is "ID" | S the same? -> true | verdict -> PASS
   S(part) before = ["object",[["ID",true,"data",["string","p"]],["Symbol(k)",true,"data",["number","1"]]]] ; after = ["object",[["ID",true,"data",["string","p"]],["Symbol(k)",true,"data",["number","1"]]]]
B4 control: key replaced by Symbol("other") | S the same? -> false | verdict -> FAIL
=== C. DeepSeek I.6.4 — the retained message's own property tag: Symbol("x") is set to a new Symbol("x") ===
expected            -> [{"id":"m","action":"keep","sent_parts":["p"]}]
paper valid by C7 (v3)? -> yes (a symbol is a supported value)
S(message) before   = ["object",[["info",true,"data",["object",[["id",true,"data",["string","m"]],["role",true,"data",["string","assistant"]]]]],["parts",true,"data",["array",1,[["object",[["id",true,"data",["string","p"]],["text",true,"data",["string","x"]],["type",true,"data",["string","text"]]]]],[]]],["tag",true,"data",["symbol"]]]]
S(message) after    = ["object",[["info",true,"data",["object",[["id",true,"data",["string","m"]],["role",true,"data",["string","assistant"]]]]],["parts",true,"data",["array",1,[["object",[["id",true,"data",["string","p"]],["text",true,"data",["string","x"]],["type",true,"data",["string","text"]]]]],[]]],["tag",true,"data",["symbol"]]]]
S(tag) before = ["symbol"] ; S(tag) after = ["symbol"] ; same symbol? -> false
verdict             -> PASS (A7: the kept message must be unchanged)
exit=0
```

（`exit=0` 是命令后加的 `"exit=$LASTEXITCODE"` 打出来的。脚本是两条异议共用的，所以原始输出整段照录；A、B 两段是 Kimi 的反例，
记录在 `kimi.repro.md`。）

### 判定：成立

一句话理由：反例的考卷按 C7 (v3) 有效，替身插件给保留消息自己的属性 `tag` 赋一个新的 `Symbol("x")` 之后，`tag` 前后已是两个不同的
symbol（`same symbol? -> false`），而 `S(tag)` 前后都是 `["symbol"]`、消息签名一字不差，判分器判 PASS，A7 的
"Kept messages are unchanged" 被违反却没有被发现。

### 事实要点（供修正稿引用）

- C 段与 Kimi 的反例是同一个漏洞的两个位置：Kimi 在保留**部件**里（`parts[0].x`），DeepSeek 在保留**消息自己的属性**上（`tag`）；
  两者都只要规则 3 的那一个 `["symbol"]`。
- DeepSeek 的第二个办法（按描述和出现次序给 symbol 编码）没有采用。理由两条，均为本窗实测：描述不是身份
  （`Symbol("x") !== Symbol("x")`）；没有描述的 symbol 也存在（`Symbol().description` 是 `undefined`，`String()` 是 `"Symbol()"`）。
  跨实例可比的身份只有全局登记表的键（`Symbol.keyFor` 对 `Symbol.for('x')` 给 `'x'`，对普通 symbol 给 `undefined`），普通 symbol
  没有任何两份实例共享的东西。而规范结果和参照结果是在两份实例上各算一次的（H.3 的 *Instance* 段：模块考卷重新求值，代码重新执行，
  对象重新建立）。所以采用第一个办法（从受支持的值里去掉 symbol），写进 J.1。命令与原始输出：

```
node -e "const a=Symbol(),b=Symbol();console.log('description',a.description,String(a),'| distinct',a!==b);console.log('keyFor local',Symbol.keyFor(Symbol('x')),'| keyFor registered',Symbol.keyFor(Symbol.for('x')));console.log('same description distinct',Symbol('x')!==Symbol('x'))"
```

```text
description undefined Symbol() | distinct true
keyFor local undefined | keyFor registered x
same description distinct true
```
- 自检按 DeepSeek 的要求加：替换保留的 symbol 必须判 FAIL（J.1 的 F17）。

---

## 汇总

| 异议 | 条款 | 探针 | 判定 |
|---|---|---|---|
| I.6.4（symbol 值签名分不开） | I.6-4、C7 (v3)、H.3 规则 3 | `repro-symbol.mjs` | 成立 |

成立的清单：I.6.4。不成立的清单：无。
