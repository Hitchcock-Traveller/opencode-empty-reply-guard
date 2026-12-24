// v6-source-scanner-probe.mjs — the source scanner of L.1 (spec v6) and its cases. Secretariat, round 7.
// Not part of the facility. Run from the repository root:
//     node exam\facility\rounds\round7\v6-source-scanner-probe.mjs
// scanPaperSource(source) says whether the text of a JavaScript paper holds the keyword `class` or a private
// name (`#`) outside string literals, template literal text, regular expression literals and comments.
import vm from "node:vm";
import { pathToFileURL } from "node:url";

// Words after which a slash can only begin a regular expression literal in valid strict code. `await` is not among them: in a Script it is
// an ordinary name even in strict code (`var await = 1; x = await / 2;` is valid), so a slash after it is read both ways.
const REGEX_AFTER = new Set(["return", "typeof", "case", "in", "instanceof", "new", "delete", "void", "do", "else", "throw", "yield"]);
const isWs = (c) => /\s/.test(c);
const isWord = (c) => !isWs(c) && (/[A-Za-z0-9_$]/.test(c) || c.charCodeAt(0) >= 0x80);   // whitespace ends a word (U+00A0 included)

// options: maxVisited; ambiguous — "both" (default: both readings of an ambiguous slash are followed), "division" or "regex" (one reading);
// regexAfter — the words after which a slash can only begin a regular expression literal (default: REGEX_AFTER)
export function scanPaperSource(source, { maxVisited = 200000, ambiguous = "both", regexAfter = REGEX_AFTER } = {}) {
  const s = String(source);
  const n = s.length;
  const REGEX_ONLY = regexAfter instanceof Set ? regexAfter : new Set(regexAfter);
  const lineColumn = (at) => {
    let line = 1, last = -1;
    for (let k = 0; k < at && k < n; k++) if (s.charCodeAt(k) === 10) { line++; last = k; }
    return { line, column: at - last };
  };
  const skipLine = (st) => { const e = s.indexOf("\n", st.i); st.i = e === -1 ? n : e + 1; return "ok"; };
  const skipRegex = (st) => {                        // st.i is on the opening slash; false when the literal is not complete
    let j = st.i + 1, inClass = false;
    while (j < n) {
      const d = s[j];
      if (d === "\\") { j += 2; continue; }
      if (d === "\n" || d === "\r") return false;
      if (inClass) { if (d === "]") inClass = false; }
      else if (d === "[") inClass = true;
      else if (d === "/") { j++; while (j < n && isWord(s[j])) j++; st.i = j; st.prev = { type: "regex" }; return true; }
      j++;
    }
    return false;
  };
  const scanString = (st) => {
    const q = s[st.i];
    for (let j = st.i + 1; j < n;) {
      const d = s[j];
      if (d === "\\") { j += (s[j + 1] === "\r" && s[j + 2] === "\n") ? 3 : 2; continue; }
      if (d === q) { st.i = j + 1; st.prev = { type: "string" }; return "ok"; }
      if (d === "\n" || d === "\r") return "dead: string literal not closed";
      j++;
    }
    return "dead: string literal not closed";
  };
  const scanTemplateText = (st) => {
    for (let j = st.i; j < n;) {
      const d = s[j];
      if (d === "\\") { j += (s[j + 1] === "\r" && s[j + 2] === "\n") ? 3 : 2; continue; }
      if (d === "`") { st.i = j + 1; st.prev = { type: "template" }; return "ok"; }
      if (d === "$" && s[j + 1] === "{") { st.i = j + 2; st.tmpl.push(0); st.prev = { type: "punct", text: "{" }; return "ok"; }
      j++;
    }
    return "dead: template literal not closed";
  };
  // One reading step of one state. Mutates the state. Returns ok | done | dead: ... | stop | fork
  const step = (st) => {
    if (st.i >= n) return st.tmpl.length ? "dead: template literal not closed" : "done";
    const c = s[st.i];
    if (isWs(c)) { st.i++; return "ok"; }
    if (c === "/" && s[st.i + 1] === "/") return skipLine(st);
    if (c === "/" && s[st.i + 1] === "*") { const e = s.indexOf("*/", st.i + 2); if (e === -1) return "dead: comment not closed"; st.i = e + 2; return "ok"; }
    if (c === "#") { st.bad = "a private name (#)"; st.badAt = st.i; return "stop"; }
    if (s.startsWith("<!--", st.i)) { st.bad = "the HTML-like comment <!-- is not allowed"; st.badAt = st.i; return "stop"; }
    if (s.startsWith("-->", st.i)) { st.bad = "the HTML-like comment --> is not allowed"; st.badAt = st.i; return "stop"; }
    if (c === "#") { st.bad = "a private name (#)"; st.badAt = st.i; return "stop"; }
    if (c === "'" || c === '"') return scanString(st);
    if (c === "`") { st.i++; return scanTemplateText(st); }
    if (c === "/") {
      const p = st.prev;
      let mode = "regex";                                                       // an expression has to follow
      if (!p) mode = "regex";
      else if (p.type === "word") mode = REGEX_ONLY.has(p.text) ? "regex" : "fork";
      else if (p.type === "string" || p.type === "template" || p.type === "regex") mode = "division";
      else if (p.text === ")" || p.text === "]" || p.text === "}" || p.text === "++" || p.text === "--") mode = "fork";
      if (mode === "division") { st.i++; st.prev = { type: "punct", text: "/" }; return "ok"; }
      if (mode === "regex") return skipRegex(st) ? "ok" : "dead: regular expression literal not closed";
      return "fork";
    }
    if (isWord(c)) {
      let j = st.i;
      while (j < n && isWord(s[j])) j++;
      const w = s.slice(st.i, j);
      if (w === "class") { st.bad = "the keyword class"; st.badAt = st.i; return "stop"; }
      st.i = j; st.prev = { type: "word", text: w };
      return "ok";
    }
    if ((c === "+" || c === "-") && s[st.i + 1] === c) { st.i += 2; st.prev = { type: "punct", text: c + c }; return "ok"; }
    if (c === "{" && st.tmpl.length) st.tmpl[st.tmpl.length - 1]++;
    if (c === "}" && st.tmpl.length) {
      if (st.tmpl[st.tmpl.length - 1] === 0) { st.tmpl.pop(); st.i++; return scanTemplateText(st); }
      st.tmpl[st.tmpl.length - 1]--;
    }
    st.i++; st.prev = { type: "punct", text: c };
    return "ok";
  };

  // Every reading is followed; where a slash can be read two ways, both readings are followed.
  const list = [{ i: 0, prev: null, tmpl: [] }];
  const seen = new Set();
  let visited = 0, live = 0, dead = 0;
  while (list.length) {
    const st = list.pop();
    for (;;) {
      const key = st.i + ":" + st.tmpl.join(",") + ":" + (st.prev ? st.prev.type + (st.prev.text || "") : "");
      if (seen.has(key)) break;
      seen.add(key);
      if (++visited > maxVisited) return { ok: false, reason: "cannot be scanned: too many readings", ...lineColumn(st.i) };
      const r = step(st);
      if (r === "done") { live++; break; }
      if (r.startsWith("dead")) { dead++; break; }
      if (r === "stop") return { ok: false, reason: st.bad, ...lineColumn(st.badAt) };
      if (r === "fork") {
        if (ambiguous === "division") { st.i++; st.prev = { type: "punct", text: "/" }; continue; }
        if (ambiguous === "regex") { if (skipRegex(st)) continue; dead++; break; }
        const other = { i: st.i, prev: st.prev, tmpl: st.tmpl.slice() };
        if (skipRegex(other)) list.push(other);                                 // the reading as a regular expression literal
        st.i++; st.prev = { type: "punct", text: "/" };                          // this state goes on with the reading as a division
      }
    }
  }
  if (live === 0) return { ok: false, reason: "cannot be scanned: no reading of the source is complete", line: 1, column: 1 };
  return { ok: true, readingsVisited: visited, readingsAlive: live, readingsDead: dead };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const cases = [
    ["plain", `let a = 1; paper = { cases: [] };`, true],
    ["strings and comments hold the words", `let s = "class # \\" class"; // class #\n/* class # */\nlet t = 'x # y';`, true],
    ["template text holds them; the expression of a substitution is code and is clean here", "let s = `a ${ { k: `#${\"class\"}` } } b`;", true],
    ["a regular expression literal holds them", `const r = /class #/; let t = r.test("x");`, true],
    ["regular expression with an escaped slash and a class with a slash", `const a = /a\\/b/; const b = /[/]/;`, true],
    ["a hashbang line at the start (a # outside the four kinds: not allowed)", `#!/usr/bin/env node\nlet a = 1;`, false],
    ["line continuations in a string and in a template (LF and CRLF)", 'const a = "p\\\n q"; const b = \'r\\\r\n s\'; const c = `t\\\n u`;', true],
    ["division after a closing parenthesis", `let q = (1 + 2) / 3; let w = 4 / (5 - 1);`, true],
    ["a division chain on one line", `let a = 2, b = 3, c = 5, d = 7, e = 11, f = 13, g = 17, x = a / b / c / d / e / f / g / 2;`, true],
    ["a slash after a closing parenthesis that begins a regular expression", `let a = 1; if (a) /x/.test("x"); let b = 2;`, true],
    ["a slash after a closing brace of a function that begins a regular expression", `const f = function () {}; /x/.test("x");`, true],
    ["increment and decrement, then a division", `let a = 1; a++ / 2; a-- / 3;`, true],
    ["after return, typeof, case, await, yield: a regular expression", `async function f(s) { return await /re/.test(s); }\nfunction* g(s) { yield /re/; }\nswitch (1) { case /a/.test("a"): break; }`, true],
    ["await as a name, then a division", `var await = 1; var x = await / 2;`, true],
    ["async as a name, then a division", `var async = 8, re = 2, y = async / re / 1;`, true],
    ["the keyword hidden behind a slash after await, which is a name here", `var await = 1; var x = await / 2; class C {} var y = / 1 \\/ 2/;`, false],
    ["the keyword hidden behind a slash after async, which is a name here", `var async = 1, re = 2; var x = async / re; class C {} var y = / 1 \\/ 2/;`, false],
    ["an identifier named of, then a division", `const of = 8; let x = of / 2 / 1;`, true],
    ["a regular expression inside a substitution of a template", "const s = `${/class/.test(\"x\") ? \"a\" : \"b\"}`;", true],
    ["a string holding the HTML-like comment", `const s = "<!-- not a comment here -->";`, true],
    ["names that contain the word", `const classy = 1, _class = 2, $class = 3, myClass = 4, Class = 5;`, true],
    ["a class declaration", `class C {}`, false],
    ["a class expression", `const C = class { m() { return 1; } };`, false],
    ["a private name", `const o = { m() { return 1; } # 2 };`, false],
    ["the word as a property name (rejected on purpose)", `const o = { class: 1 };`, false],
    ["the word after a dot (rejected on purpose)", `const o = {}; o.class = 3;`, false],
    ["the keyword after a division that could be read as a regular expression", `let a = 1, b = 1; let x = (a) / b / class {} / 2;`, false],
    ["the keyword after a closing parenthesis that is followed by a slash", `let a = 1; (a) / 2; class C {}`, false],
    ["the keyword hidden behind a quote inside an ambiguous regular expression", `let a = 1; if (a) /'/.test("s"); class C {}`, false],
    ["the keyword behind an ambiguous regular expression that holds a double quote", `let a = 1; if (a) /"/.test("s"); let s = "b"; class C {}`, false],
    ["the keyword behind a regular expression after a closing brace", `const f = function () {}; /x/.test("x"); class C {}`, false],
    ["the keyword on the line after an HTML-like comment that hides a quote", `<!-- it's \\\nclass C {} /*'*/`, false],
    ["the keyword after an HTML-like close comment at the start of a line", `let o = 1; o\n-->\n0\nclass C {}`, false],
    ["a private name inside a class", `class C { #x = 1; m() { return this.#x; } }`, false],
    ["a hashbang not at the start", `let a = 1;\n#!/x`, false],
    ["a comment that is not closed", `/* class`, false],
    ["a string that is not closed", `const s = "abc`, false],
    ["a template that is not closed", "const s = `abc ${ 1 }", false],
    ["the word separated from its name by a no-break space (U+00A0)", "class\u00A0C {}", false],
    ["a template whose substitution is not closed", "const s = `abc ${ 1 ", false],
  ];
  console.log("node " + process.version);
  console.log("## S1 the scanner on its cases: expected verdict | verdict | does the text parse as strict JavaScript | readings");
  let mismatches = 0;
  for (const [label, src, expectedOk] of cases) {
    const r = scanPaperSource(src);
    let parses = "yes";
    try { new vm.Script(`(function () {\n"use strict";\n${src}\n})()`); } catch (e) { parses = "no (" + e.name + ")"; }
    const ok = r.ok === expectedOk;
    if (!ok) mismatches++;
    console.log(`  ${ok ? "as expected" : "MISMATCH"} | ${expectedOk ? "clean" : "INVALID"} | ${r.ok ? "clean" : "INVALID: " + r.reason + " (line " + r.line + ", column " + r.column + ")"} | parses: ${parses} | readings visited ${r.readingsVisited ?? "-"}, alive ${r.readingsAlive ?? "-"}, dead ${r.readingsDead ?? "-"} | ${label}`);
  }
  console.log("cases: " + cases.length + ", mismatches: " + mismatches);

  console.log("## S2 the second reading, and the list of the words after which a slash is a regular expression only");
  const v = (r) => (r.ok ? "clean" : "INVALID");
  const earlierList = [...REGEX_AFTER, "await"];                 // the list as it was first written
  const oneWay = [
    ["holds the keyword: (a) / b / class {} / 2", "let a = 1, b = 1; let x = (a) / b / class {} / 2;"],
    ["holds the keyword: (a) / 2; class C {}", "let a = 1; (a) / 2; class C {}"],
    ["holds the keyword: if (a) /'/.test(\"s\"); class C {}", "let a = 1; if (a) /'/.test(\"s\"); class C {}"],
    ["holds the keyword: if (a) /\"/.test(\"s\"); let s = \"b\"; class C {}", 'let a = 1; if (a) /"/.test("s"); let s = "b"; class C {}'],
    ["holds the keyword: function () {}; /x/.test(\"x\"); class C {}", 'const f = function () {}; /x/.test("x"); class C {}'],
    ["holds the keyword behind await", "var await = 1; var x = await / 2; class C {} var y = / 1 \\/ 2/;"],
    ["holds the keyword behind async", "var async = 1, re = 2; var x = async / re; class C {} var y = / 1 \\/ 2/;"],
    ["holds the keyword behind a quote, with a second literal that has a quote too", "let a = 1; if (a) /'/.test(\"s\"); class C {} let t = /'/; let s = 'x';"],
    ["no keyword: (1 + 2) / 3; 4 / (5 - 1)", "let q = (1 + 2) / 3; let w = 4 / (5 - 1);"],
    ["no keyword: if (a) /x/.test(\"x\")", 'let a = 1; if (a) /x/.test("x"); let b = 2;'],
    ["no keyword: function () {}; /x/.test(\"x\")", 'const f = function () {}; /x/.test("x");'],
    ["no keyword: a++ / 2; a-- / 3", "let a = 1; a++ / 2; a-- / 3;"],
    ["no keyword: of / 2 / 1", "const of = 8; let x = of / 2 / 1;"],
    ["no keyword: await as a name, then a division", "var await = 1; var x = await / 2;"],
    ["no keyword: seven divisions on one line", "let a = 2, b = 3, c = 5, d = 7, e = 11, f = 13, g = 17, x = a / b / c / d / e / f / g / 2;"],
  ];
  console.log("   source | does the text parse as strict JavaScript | both readings | division only | regular expression only | both readings, with await among the words after which a slash is a regular expression only");
  for (const [label, src] of oneWay) {
    let parses = "yes";
    try { new vm.Script(`(function () {\n"use strict";\n${src}\n})()`); } catch (e) { parses = "no (" + e.name + ")"; }
    console.log("  " + label + " | " + parses + " | " + v(scanPaperSource(src)) + " | " + v(scanPaperSource(src, { ambiguous: "division" })) + " | " + v(scanPaperSource(src, { ambiguous: "regex" })) + " | " + v(scanPaperSource(src, { regexAfter: earlierList })));
  }
  const counted = cases.filter(([, src]) => scanPaperSource(src).ok !== true && scanPaperSource(src, { ambiguous: "division" }).ok !== true && scanPaperSource(src, { ambiguous: "regex" }).ok !== true).length;
  console.log("  sources of S1 that are INVALID under all three scanners: " + counted + " of " + cases.length + "; sources of S1 that are clean under the probe and INVALID when every ambiguous slash is read as a regular expression literal: " + cases.filter(([, src, ok]) => ok && scanPaperSource(src).ok && !scanPaperSource(src, { ambiguous: "regex" }).ok).length);
  process.exit(mismatches ? 1 : 0);
}
