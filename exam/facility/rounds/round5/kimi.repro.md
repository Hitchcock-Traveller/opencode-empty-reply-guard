# Kimi round 5 — mechanical reproduction of objection C7 (secretariat)

Record of the secretariat. It reproduces; it does not vote and does not speak for any member.
Question answered: *does the text of spec v3, for the counterexample's input, give a wrong verdict?* "成立" (upheld)
means yes. The probe is a one-off script written from the specification text only; it borrows no repository code.
All commands are run from the repository root `C:\Users\rog\tools\opencode-empty-reply-guard` (Node v24.18.0).

Spec state before this work: `exam/facility/spec.md`, 950 lines, SHA-256 of the first 165 lines
`41370ebe0cd9701f1d67947262332d19f227a45815c109136980f997f0da1a7f`.

---

## Objection C7 — 判定：成立

### 异议原文（`kimi.split-a.txt` 第 8-10 行、第 11-15 行，逐字）

```text
I6 4 object
reason: The supported-value list admits symbols, but S erases symbol identity and collapses symbol keys to String(symbol), allowing changes to retained messages to pass.
END
```

```text
OBJECTION C7
reason: C7 admits symbols although S cannot distinguish them. The grader can therefore PASS a plugin that changes a retained message, contrary to A7; symbol-keyed own properties have the same defect.
counterexample: In an otherwise admissible 30-case module paper, use messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",x:Symbol("before")}]}] and expected keep with sent_parts:["p"]. A stand-in replaces x with Symbol("after"). Both signatures contain ["symbol"], so the case PASSES although the retained part changed.
required_change: Remove symbols from supported values and reject own symbol keys; invalidate papers containing either and FAIL results introducing either. Alternatively, provide an identity-correct cross-instance encoding. Add this case and a symbol-key variant as regressions.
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

（`exit=0` 是命令后加的 `"exit=$LASTEXITCODE"` 打出来的。脚本是两条异议共用的，所以原始输出整段照录；C 段是 DeepSeek 的反例，
记录在 `deepseek.repro.md`。）

### 判定：成立

一句话理由：反例的考卷按 C7 (v3) 是有效的（清单明文列了 `a symbol`），而规则 3 把每一个 symbol 都写成 `["symbol"]`，替身插件把保留部件
里的 `x` 从 `Symbol("before")` 换成另一个 symbol `Symbol("after")` 之后消息的签名一字不差，判分器判 PASS，A7 要求的
"Kept messages are unchanged" 被违反却没有被发现。

### 事实要点（供修正稿引用）

- A 段：`x` 前后不是同一个 symbol（`same symbol? -> false`），`S(message)` 前后逐项相同；结果里也没有不受支持的值，所以没有任何一条规则
  能让这个用例 FAIL。
- 异议的第二句 "symbol-keyed own properties have the same defect" 分三种改动核对（B 段，符号键挂在保留部件上）：
  - B1 **symbol 键指向的值被改**（`1` → `2`）：签名**不同**（`["number","1"]` 对 `["number","2"]`），判 FAIL——这一种改动 v3 看得见。
  - B2 **键本身被换成同描述的另一个 symbol**：键被写成 `String(symbol)`，两个 `Symbol("k")` 都是 `"Symbol(k)"`，签名相同，判 PASS。
    这才是符号键的缺陷，和 symbol 值的缺陷同根。
  - B3 / B3b **键被换成字符串键 `"Symbol(k)"`**：B3 看得见，只因为规范把 symbol 键排在全部字符串键之后，而字符串 `"Symbol(k)"`
    按码元排在 `"id"`、`"type"` 之前，条目位置错开；B3b 把别的键换成排在 `"Symbol(k)"` 之前的 `"ID"`，两种键的条目落在同一位置，
    签名相同，判 PASS。所以字符串键和 symbol 键在签名里没有命名空间的区分。
  - B4 对照：换成另一个描述的 symbol 看得见（FAIL）。
- 修正稿据此不采用"给签名加编码"那条路：symbol 的身份跨实例不可比（规范结果和参照结果在两份实例上各算一次），Kimi 的第一个办法
  （从受支持的值里去掉 symbol、拒收 symbol 键）是可以机械判定的，写进 J.1。

---

## 汇总

| 异议 | 条款 | 探针 | 判定 |
|---|---|---|---|
| C7（symbol 值与 symbol 键签名分不开） | C7 (v3)、H.3 规则 3、规则 6 | `repro-symbol.mjs` | 成立 |

成立的清单：C7。不成立的清单：无。
