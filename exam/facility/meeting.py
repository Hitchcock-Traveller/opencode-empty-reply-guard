# -*- coding: utf-8 -*-
"""Run the facility meeting (see meeting_brief.md): the board that specifies and reviews the judging chain.

  python exam/facility/meeting.py detach <N> [kimi deepseek minimax]   one detached process per member
  python exam/facility/meeting.py round <N> <member> [split]          one member, in the foreground (split: round 4 only)
  python exam/facility/meeting.py status                             logs of the members
  python exam/facility/meeting.py digest <N>                          compact list of what each member filed
  python exam/facility/meeting.py recheck <N> [kimi deepseek minimax]  confirm reproduced objections, foreground (N >= 4)
  python exam/facility/meeting.py assemble <N> <member>               reassemble saved fragments without requests
  python exam/facility/meeting.py local <1|2|3>                      local Ollama models, advisory

Members are model families other than the plugin author's. Round 1 collects independent positions (in three
small requests per member: the contract, the grader, the rest of the chain — one request per area, because a
single request with every attachment exceeded the providers' time and output limits), round 2 the cross-critique
of everyone's round-1 issues, round 3 the sign-off on the compiled specification (spec.md).
Answers use a line-based block format, not JSON: values never need escaping, and a broken line costs only that line.
API keys are read from the environment and never printed or saved.
"""
import http.client, importlib.util, io, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.request

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
EXAM = os.path.dirname(HERE)
REPO = os.path.dirname(EXAM)
ORACLES = os.path.join(EXAM, "oracles")
_spec = importlib.util.spec_from_file_location("ask", os.path.join(EXAM, "ask_examiners.py"))
ask = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ask)
MEMBERS = {"kimi": "kimi-k3.1-pro-highspeed", "deepseek": "deepseek-v4-pro", "minimax": "minimax-m4-chunked"}
MINIMAX_DECISION_CHUNK_SIZE = 3
MINIMAX_ASK_IMPLEMENTATION = False
MINIMAX_EARLIER_BALLOT_SECTIONS = ("I", "J")
MINIMAX_IMPLEMENTATION_SECTIONS = {
    "b1": ("A", "H.1", "I.1"),
    "b2": ("A", "H.1", "H.3", "I.2", "I.3", "J.4"),
    "b3": ("A", "H.1", "I.2", "I.3"),
}
MINIMAX_PROBE_PATH = os.path.join(HERE, "rounds", "minimax-thinking-probe.json")
LOCAL = ["qwen3.5:9b", "gemma4:12b"]
AREAS = {"contract": "contract_issues", "grader": "grader_issues", "validation": "validation_issues", "live": "live_issues"}
SEGMENTS = ("contract", "grader", "validation", "live")


def read(path):
    return io.open(path, encoding="utf-8", errors="replace").read()


def spec_section(selector):
    """Return one specification section by its heading letter or letter.number selector."""
    source = read(os.path.join(HERE, "spec.md"))
    if "." in selector:
        heading = re.search(r"(?m)^### %s(?:\s|$)" % re.escape(selector), source)
        following_pattern = r"(?m)^#{2,3}\s"
    else:
        heading = re.search(r"(?m)^## %s\.(?:\s|$)" % re.escape(selector), source)
        following_pattern = r"(?m)^##\s"
    if heading is None:
        raise ValueError("specification section %s not found" % selector)
    following = re.search(following_pattern, source[heading.end():])
    end = heading.end() + following.start() if following else len(source)
    return source[heading.start():end].strip()


def attachment(name):
    if name == "brief":
        return "exam_brief.md (section 3 'Contract' is the normative text)", read(os.path.join(EXAM, "exam_brief.md"))
    if name == "grader":
        return "grade.mjs (the grader; --selftest is its built-in check)", read(os.path.join(EXAM, "grade.mjs"))
    if name == "live":
        return "live.py (the live exam and its pass criteria)", read(os.path.join(EXAM, "live.py"))
    source = read(os.path.join(EXAM, "ask_examiners.py"))
    functions = [match.group(0).rstrip() for name_ in ("is_content", "validate_paper", "validate_live", "_has_empty_step")
                 for match in [re.search(r"(?ms)^def %s\(.*?(?=^def |\Z)" % name_, source)] if match]
    return "admissibility checks (from ask_examiners.py)", "\n\n".join(functions)


OBSERVATIONS = """Observations already made by the secretary while grading partial papers (raw facts, not conclusions):
O1. The first grader version tracked messages by array position; after a removal later messages shifted and got
    wrong verdicts in pairs ("expected remove, did trim" followed by "expected keep, did remove"). It was changed
    to track by object identity. The grader had no selftest at that time.
O2. An examiner gave, for a malformed message (a null entry, and a message whose `parts` is not an array),
    action keep with sent_parts []. The grader reports sent: null for such messages and prints a mismatch
    ("requires sending [], the plugin sends null"). Which side is wrong, and what must the rule be?
O3. An examiner wrote one case whose `expected` list is shorter than its `messages` list; the grader marks the
    case "ungradeable" instead of failing it. Is that right, and when must a whole paper be rejected?
O4. Examiners hit output limits and gateway time-outs (Kimi ends a request at 300 s); one answer was cut off in
    the middle of a JSON document; another had broken quoting. Papers are therefore collected in several requests.
O5. An isolated integration run looked flaky until the cause was found: the live model index no longer listed the
    dummy model used by the test. Lesson: an unexpected FAIL in the facility must be diagnosed before it is
    attributed to the plugin.
O6. Two examiners independently gave, for malformed messages (a null entry; a message without info; parts being
    null or a string), action keep with sent_parts []. The grader represents such messages as sent: null and
    reports a mismatch. Which representation must the grader accept, and exactly when is sent_parts compared?
O7. Contract contradiction: the Definitions say values that are not objects are never content-bearing (so an
    assistant message [step-start, 42, step-finish] has only empty steps and R1 removes it), while section 2 and
    the last paragraph of section 4.1 say malformed input, including parts that are not objects, is left unchanged.
    The plugin removes such a message; one examiner required keep.
O8. Plugin versus contract: a part with type '' (the empty string). The contract says only a missing or non-string
    type is never content-bearing and unknown types are content; the plugin treats '' as no content and removes a
    message whose only other parts are markers. An examiner required keep.
"""

FORMAT_COMMON = """Plain text, no markdown fences, no JSON except on CASE lines. One block per issue:

ISSUE <area>:<id>            area is contract | grader | validation | live ; id like C1, G1, V1, L1
severity: bug | gap | risk | nit      (bug = a wrong verdict is possible; gap = a situation is not covered; risk = fragile)
where: at most 20 words
quote: the exact words you refer to (at most 25 words), or: none
what: one line, at most 50 words
correct: what a careful reader of the contract requires, at most 40 words
current: what the attached machinery does instead, at most 40 words, or: unknown
fix: the precise rule or code; may take several lines; the block ends at the next CASE or END line
CASE {"messages": [...], "expected": [...]}        optional, valid JSON on this one line
END

Rules: never use the double-quote character inside a value line (write 'x' or `x` instead). An issue without a
concrete counterexample (a CASE line, or correct-versus-current stated precisely) is invalid. Do not restate the
attachments. No praise."""

FORMAT_GRADER = """Also file meta tests, at most 4, that the grader itself must pass:

META <id>
name: at most 15 words
stand_in: a wrong plugin or input described so that it can be written as code (at most 50 words)
detected: what a correct grader must print for it (at most 30 words)
END"""

FORMAT_CHAIN = """Last block of your answer:

DECISION_RULE
at most 80 words: under exactly which conditions the plugin passes the whole exam (cases, ungradeable cases, papers, live runs)
END"""

FORMAT_VOTE = """Vote on every issue filed by the OTHER members (listed below, one block each), and ALSO on the
secretary's observations O6, O7 and O8 above: for each of them file an ISSUE block (id S6, S7, S8; area as
appropriate) with your proposed resolution, so that it is voted on like any other issue. One block per vote:

VOTE <member>:<area>:<id>
decision: accept | modify | reject
reason: at most 40 words; for reject this must be the counterexample
revised: only for modify: the complete revised rule or code (several lines allowed, until END)
END

You may add new issues in the round-1 block format (ISSUE ... END) after your votes. Never use the double-quote
character inside a value line. Vote on every issue; do not skip any."""

FORMAT_SIGNOFF = """Answer with:

SIGNOFF approve | object
VOTE_A3 keep | process            your vote on clause A3 only (keep = leave such a whole message unchanged; process = classify and apply R1/R2)
NOTE at most 60 words
OBJECTION <clause id>            one block per objection; none when you approve
reason: at most 60 words
counterexample: the concrete input that shows the clause is wrong
required_change: the precise change
END

Approve unless you can give a concrete counterexample showing that a clause produces a wrong verdict, cannot be
implemented as written, or contradicts another clause."""

FORMAT_ROUND4 = """Answer in line-based blocks, not JSON. Do all four tasks:

SIGNOFF approve | object
VOTE_B6 adopt | reject                 vote on the H.7 B6 amendment
H11 1 confirm | object
reason: required for object; omit for confirm
END
H11 2 confirm | object
reason: required for object; omit for confirm
END
H11 3 confirm | object
reason: required for object; omit for confirm
END
H11 4 confirm | object
reason: required for object; omit for confirm
END
H11 5 confirm | object
reason: required for object; omit for confirm
END
H11 6 confirm | object
reason: required for object; omit for confirm
END
OBJECTION <clause id>                  required when SIGNOFF is object; one block per objection
reason: at most 60 words
counterexample: a concrete reproducible input and the wrong result it exposes
required_change: the precise change
END
<filename>.mjs                         basename only; this line must immediately precede the fence
```js
// one independent ES-module contract reference implementation
```

Vote on H.11 items 1 through 6 exactly once each. Derive the implementation only from A1-A7 as amended by H.
Its default export must be sanitize(messages), mutate and return the same messages array, and never throw.
Do not read or consult any plugin source or existing reference implementation. The fenced JavaScript is the only
fenced code block in the answer. An incomplete or ambiguous answer is unusable and will not be repaired."""

FORMAT_ROUND4_SPLIT_A = """Answer in line-based blocks, not JSON. Do the decision tasks only:

SIGNOFF approve | object
VOTE_B6 adopt | reject                 vote on the H.7 B6 amendment
H11 1 confirm | object
reason: required for object; omit for confirm
END
H11 2 confirm | object
reason: required for object; omit for confirm
END
H11 3 confirm | object
reason: required for object; omit for confirm
END
H11 4 confirm | object
reason: required for object; omit for confirm
END
H11 5 confirm | object
reason: required for object; omit for confirm
END
H11 6 confirm | object
reason: required for object; omit for confirm
END
OBJECTION <clause id>                  required when SIGNOFF is object; one block per objection
reason: at most 60 words
counterexample: a concrete reproducible input and the wrong result it exposes
required_change: the precise change
END

Vote on H.11 items 1 through 6 exactly once each. Do not write a reference implementation, filename line, or code
fence. An incomplete or ambiguous answer is unusable and will not be repaired."""

FORMAT_ROUND4_SPLIT_B = """Answer with exactly one independent ES-module contract reference implementation:

<filename>.mjs                         basename only; this line must immediately precede the fence
```js
// implementation only
```

Derive the implementation only from A1-A7 as amended by H, with the interface required by H.5: its default export
must be sanitize(messages), mutate and return the same messages array, and never throw. Keep the complete source
within 150 lines. Do not explain it. Do not include SIGNOFF, VOTE_B6, H11, or OBJECTION blocks. Do not read or
consult any plugin source or existing reference implementation. The fenced JavaScript must be the only fenced code
block in the answer. An incomplete or ambiguous answer is unusable and will not be repaired."""

FORMAT_ROUND4_SPLIT_B1 = """Answer with only the classification fragment of an ES-module contract reference implementation:

classify.mjs
```js
// classification function and its helpers only
```

Implement classifyMessage(message) from A1-A7 as amended by H. It must return null for an unclassifiable message,
{action: 'keep'}, {action: 'remove'}, or {action: 'trim', parts, originalParts, retainedParts}. For trim, parts is
the original message.parts array, originalParts contains every original part in order, and retainedParts contains the
original part references to retain in order. It must not mutate anything and must never throw. Name every helper with
the prefix classify to avoid collisions. Do not define sanitize or a default export. Keep the fragment within 75 lines.
Do not explain it. Do not read or consult any plugin source or existing reference implementation. Use exactly one
filename line and one fenced JavaScript block. An incomplete or ambiguous answer is unusable and will not be repaired."""

FORMAT_ROUND4_SPLIT_B2 = """Answer with only the main-function fragment of an ES-module contract reference implementation:

sanitize.mjs
```js
// default-exported sanitize and its array-rewrite helpers only
```

Implement the default export sanitize(messages) from A1-A7 as amended by H and the H.5 interface. It must mutate and
return the same messages array and never throw. Assume classifyMessage(message) is already defined and returns null
for an unclassifiable message, {action: 'keep'}, {action: 'remove'}, or {action: 'trim', parts, originalParts,
retainedParts}; the trim arrays follow their names. Apply removals and trims without replacing either supplied array.
Do not define classifyMessage. Name every helper with the prefix sanitize to avoid collisions. Keep the fragment
within 75 lines. Do not explain it. Do not read or consult any plugin source or existing reference implementation.
Use exactly one filename line and one fenced JavaScript block. An incomplete or ambiguous answer is unusable and will
not be repaired."""

FORMAT_ROUND5_SPLIT_A = """Answer in line-based blocks, not JSON. Do the decision tasks only:

SIGNOFF approve | object
I6 1 confirm | object
reason: required for object; omit for confirm
END
I6 2 confirm | object
reason: required for object; omit for confirm
END
I6 3 confirm | object
reason: required for object; omit for confirm
END
I6 4 confirm | object
reason: required for object; omit for confirm
END
OBJECTION <clause id>                  required when SIGNOFF is object; one block per objection
reason: at most 60 words
counterexample: a concrete reproducible input and the wrong result it exposes
required_change: the precise change
END

SIGNOFF applies to section I as a whole. Vote on I.6 items 1 through 4 exactly once each. Approve unless you can
give a concrete reproducible counterexample. Do not write a reference implementation, filename line, or code fence.
An incomplete or ambiguous answer is unusable and will not be repaired."""

FORMAT_ROUND5_SPLIT_B1 = """Answer with only fragment B1 of an ES-module contract reference implementation:

classify.mjs
```js
// A1 (v3) blankness, classifyMessage, and classification helpers only
```

Implement blankness and classifyMessage(message) from A1-A7 as amended by H and I; where they conflict, I prevails.
Blankness uses the A1 (v3) code-unit definition, not String.prototype.trim. classifyMessage returns null for an
unclassifiable message, {action: 'keep'}, {action: 'remove'}, or {action: 'trim', parts, originalParts, retainedParts}.
For trim, parts is the original message.parts array, originalParts contains every original part in order, and
retainedParts contains the original part references to retain in order. Do not mutate anything and never throw.
Name every helper with the prefix classify. Do not define nonAtomicFailures, sanitize, or a default export. Keep the
fragment within 60 lines. Do not explain it. Do not read or consult any plugin source or existing reference
implementation. Use exactly one filename line and one fenced JavaScript block. An incomplete or ambiguous answer is
unusable and will not be repaired."""

FORMAT_ROUND5_SPLIT_B2 = """Answer with only fragment B2 of an ES-module contract reference implementation:

rewrite.mjs
```js
// array rewriting, atomic-failure detection, and the named nonAtomicFailures export only
```

Implement array rewriting and failure detection from A1-A7 as amended by H and I; where they conflict, I prevails.
Export exactly the named array `export const nonAtomicFailures = [];`. Define
`sanitizeApplyDecision(messages, index, decision)` for the classifyMessage result shape given in B1. It returns true
only when it removes messages[index], otherwise false. Apply remove and trim to the supplied arrays, never replacing
them. Around every required mutation, detect a non-atomic failure by comparing the before/after value signatures of
every own property; append {array, index, name} as I.2 requires. Catch mutation exceptions: an atomic failure leaves
that array unchanged and lets other possible operations continue. Never throw. Name every other helper with the prefix
sanitize. Do not define classifyMessage, sanitize, or a default export. Keep the fragment within 60 lines. Do not
explain it. Use exactly one filename line and one fenced JavaScript block. An incomplete or ambiguous answer is
unusable and will not be repaired."""

FORMAT_ROUND5_SPLIT_B3 = """Answer with only fragment B3 of an ES-module contract reference implementation:

sanitize.mjs
```js
// the default-exported sanitize main function only
```

Implement the default export sanitize(messages) from A1-A7 as amended by H and I; where they conflict, I prevails.
Assume classifyMessage(message), sanitizeApplyDecision(messages, index, decision), and the named export
nonAtomicFailures from B1 and B2 are already defined with the interfaces stated there. Empty nonAtomicFailures at the
start of every call. Visit each supplied message by its current index, keep null/unclassifiable and keep decisions
unchanged, use sanitizeApplyDecision for remove and trim, and do not skip the message after a removal. Mutate and
return the same messages array and never throw. Do not redefine any earlier helper or export. Keep the fragment within
60 lines. Do not explain it. Use exactly one filename line and one fenced JavaScript block. An incomplete or ambiguous
answer is unusable and will not be repaired."""

MODULE_ASSEMBLY = """The three fragments are saved verbatim as three separate modules, never concatenated:
B1 is classify.mjs and exports classifyMessage by name. B2 is rewrite.mjs and must contain
`export const nonAtomicFailures = [];` and export sanitizeApplyDecision by name. B3 is sanitize.mjs and contains the
default export sanitize(messages). Import across fragments with exactly from './classify.mjs' and from './rewrite.mjs'.
Do not redefine another fragment's exports. The facility writes index.mjs and validates all four files before use."""

FORMAT_RECHECK = """Answer in line-based blocks, not JSON:

RECHECK confirm | object
NOTE at most 60 words
OBJECTION <clause id>                  required when RECHECK is object; one block per objection
reason: why the reproduction is wrong, or what remains wrong
counterexample: a concrete reproducible input and the wrong result it exposes
required_change: the precise change
END

Use confirm only when the attached reproduction is correct, or, if none is attached, you have no further objection.
Use object only with a concrete reproducible counterexample. Do not repeat an example that the attachment already
refutes. Incomplete or ambiguous answers are unusable and will not be repaired."""


# ---------- line-based block format ----------

def parse_blocks(text):
    blocks, current, field = [], None, None
    for raw in text.splitlines():
        line = raw.strip()
        head = line.split(" ", 1)[0].upper() if line else ""
        if head in ("ISSUE", "META", "VOTE", "OBJECTION") or re.fullmatch(r"[A-Z]+[0-9]+", head):
            current = {"kind": head, "header": line.split(" ", 1)[1].strip() if " " in line else "", "fields": {}}
            blocks.append(current)
            field = None
        elif head in ("DECISION_RULE", "SIGNOFF", "NOTE", "VOTE_A3", "VOTE_B6", "RECHECK"):
            current = {"kind": head, "header": "", "fields": {"text": line.split(" ", 1)[1].strip() if " " in line else ""}}
            blocks.append(current)
            field = "text"
        elif head == "CASE":
            payload = line.split(" ", 1)[1] if " " in line else ""
            if current is not None:
                try:
                    current["fields"]["case"] = json.loads(payload)
                except ValueError:
                    current["fields"]["case_broken"] = payload[:200]
            field = None
        elif head == "END":
            current, field = None, None
        elif current is not None and re.match(r"^[a-z_]+:", line):
            field, value = line.split(":", 1)
            current["fields"][field.strip()] = value.strip()
        elif current is not None and field:
            current["fields"][field] = (current["fields"].get(field, "") + " " + line).strip()
    return blocks


def issue_from_block(block):
    area, _, ident = block["header"].partition(":")
    issue = dict(block["fields"])
    issue.update(area=area.strip(), id=ident.strip())
    return issue


def folder(round_number):
    path = os.path.join(HERE, "rounds", "round%d" % round_number)
    os.makedirs(path, exist_ok=True)
    return path


def save_answer(round_number, member, suffix, text):
    """Saves the raw answer and its parsed blocks; returns the blocks (or None when there is nothing usable)."""
    base = os.path.join(folder(round_number), member + suffix)
    io.open(base + ".txt", "w", encoding="utf-8").write(text)
    blocks = parse_blocks(text)
    io.open(base + ".json", "w", encoding="utf-8").write(json.dumps(blocks, ensure_ascii=False, indent=1))
    return blocks


def single_decision(blocks, kind, choices, errors):
    values = [b["fields"].get("text", "").strip().lower() for b in blocks if b["kind"] == kind]
    if len(values) != 1 or values[0] not in choices:
        errors.append("%s must occur once and be %s" % (kind, " or ".join(choices)))
        return None
    return values[0]


def parsed_objections(blocks, errors):
    objections = []
    for block in [b for b in blocks if b["kind"] == "OBJECTION"]:
        fields = block["fields"]
        objection = {"clause": block["header"].strip()}
        for key in ("reason", "counterexample", "required_change"):
            objection[key] = fields.get(key, "").strip()
        if not all(objection.values()):
            errors.append("OBJECTION %s needs clause, reason, counterexample and required_change" % (objection["clause"] or "?"))
        objections.append(objection)
    return objections


def fenced_oracle(text):
    pattern = r"(?ms)^([A-Za-z0-9][A-Za-z0-9._-]*\.mjs)[ \t]*\r?\n```js[ \t]*\r?\n(.*?)^```[ \t]*\r?$"
    matches = list(re.finditer(pattern, text))
    fences = re.findall(r"(?m)^```js[ \t]*\r?$", text)
    if len(matches) != 1 or len(fences) != 1:
        return None, None
    return matches[0].group(1), matches[0].group(2)


def parse_round4(text):
    blocks = parse_blocks(text)
    errors = []
    signoff = single_decision(blocks, "SIGNOFF", ("approve", "object"), errors)
    vote_b6 = single_decision(blocks, "VOTE_B6", ("adopt", "reject"), errors)
    h11 = []
    for block in [b for b in blocks if b["kind"] == "H11"]:
        match = re.fullmatch(r"([1-6])\s+(confirm|object)", block["header"])
        if not match:
            errors.append("invalid H11 header: %s" % (block["header"] or "?"))
            continue
        item, decision = int(match.group(1)), match.group(2)
        reason = block["fields"].get("reason", "").strip()
        if decision == "object" and not reason:
            errors.append("H11 %d object needs a reason" % item)
        h11.append({"item": item, "decision": decision, "reason": reason})
    if sorted(entry["item"] for entry in h11) != list(range(1, 7)):
        errors.append("H11 must contain items 1 through 6 exactly once")
    h11.sort(key=lambda entry: entry["item"])
    objections = parsed_objections(blocks, errors)
    if signoff == "object" and not objections:
        errors.append("SIGNOFF object needs at least one OBJECTION")
    if signoff == "approve" and objections:
        errors.append("SIGNOFF approve cannot include OBJECTION blocks")
    oracle_filename, oracle_source = fenced_oracle(text)
    if oracle_filename is None:
        errors.append("reference implementation needs exactly one filename line followed by one js fence")
    return {"usable": not errors, "errors": errors, "signoff": signoff, "vote_b6": vote_b6, "h11": h11,
            "objections": objections, "oracle_filename": oracle_filename, "oracle_source": oracle_source}


def write_exact(path, text):
    with io.open(path, "w", encoding="utf-8", newline="") as handle:
        handle.write(text)


def save_round4_answer(member, text):
    base = os.path.join(folder(4), member)
    save_answer(4, member, "", text)
    parsed = parse_round4(text)
    write_exact(base + ".parse.json", json.dumps(parsed, ensure_ascii=False, indent=1) + "\n")
    if not parsed["usable"]:
        return parsed
    write_exact(base + ".signoff.txt", parsed["signoff"] + "\n")
    write_exact(base + ".vote_b6.txt", parsed["vote_b6"] + "\n")
    write_exact(base + ".h11.json", json.dumps(parsed["h11"], ensure_ascii=False, indent=1) + "\n")
    write_exact(base + ".objections.json", json.dumps(parsed["objections"], ensure_ascii=False, indent=1) + "\n")
    write_exact(base + ".oracle.mjs", parsed["oracle_source"])
    os.makedirs(ORACLES, exist_ok=True)
    write_exact(os.path.join(ORACLES, member + ".mjs"), parsed["oracle_source"])
    return parsed


def parse_round5(text, require_implementation=True):
    blocks = parse_blocks(text)
    errors = []
    signoff = single_decision(blocks, "SIGNOFF", ("approve", "object"), errors)
    i6 = []
    for block in [b for b in blocks if b["kind"] == "I6"]:
        match = re.fullmatch(r"([1-4])\s+(confirm|object)", block["header"])
        if not match:
            errors.append("invalid I6 header: %s" % (block["header"] or "?"))
            continue
        item, decision = int(match.group(1)), match.group(2)
        reason = block["fields"].get("reason", "").strip()
        if decision == "object" and not reason:
            errors.append("I6 %d object needs a reason" % item)
        if decision == "confirm" and reason:
            errors.append("I6 %d confirm cannot include a reason" % item)
        i6.append({"item": item, "decision": decision, "reason": reason})
    if sorted(entry["item"] for entry in i6) != list(range(1, 5)):
        errors.append("I6 must contain items 1 through 4 exactly once")
    i6.sort(key=lambda entry: entry["item"])
    objections = parsed_objections(blocks, errors)
    if signoff == "object" and not objections:
        errors.append("SIGNOFF object needs at least one OBJECTION")
    if signoff == "approve" and objections:
        errors.append("SIGNOFF approve cannot include OBJECTION blocks")
    oracle_filename, oracle_source = fenced_oracle(text)
    if require_implementation and oracle_filename is None:
        errors.append("reference implementation needs exactly one filename line followed by one js fence")
    return {"usable": not errors, "errors": errors, "signoff": signoff, "i6": i6,
            "objections": objections, "oracle_filename": oracle_filename, "oracle_source": oracle_source}


def save_round5_answer(member, text, require_implementation=True):
    base = os.path.join(folder(5), member)
    save_answer(5, member, "", text)
    parsed = parse_round5(text, require_implementation)
    write_exact(base + ".parse.json", json.dumps(parsed, ensure_ascii=False, indent=1) + "\n")
    if not parsed["usable"]:
        return parsed
    write_exact(base + ".signoff.txt", parsed["signoff"] + "\n")
    write_exact(base + ".i6.json", json.dumps(parsed["i6"], ensure_ascii=False, indent=1) + "\n")
    write_exact(base + ".objections.json", json.dumps(parsed["objections"], ensure_ascii=False, indent=1) + "\n")
    if parsed["oracle_source"] is not None:
        write_exact(base + ".index.mjs", parsed["oracle_source"])
        os.makedirs(ORACLES, exist_ok=True)
        oracle_path = os.path.join(ORACLES, member + ".mjs")
        archive_path = os.path.join(ORACLES, "round4", member + ".mjs")
        if os.path.exists(oracle_path) and not os.path.exists(archive_path):
            os.makedirs(os.path.dirname(archive_path), exist_ok=True)
            shutil.copyfile(oracle_path, archive_path)
    return parsed


def parse_signing_answer(round_number, text, require_implementation=True):
    if round_number == 5:
        return parse_round5(text, require_implementation)
    letter, count = signing_ballot(round_number)
    kind = letter + "6"
    blocks = parse_blocks(text)
    errors = []
    signoff = single_decision(blocks, "SIGNOFF", ("approve", "object"), errors)
    votes = []
    for block in [b for b in blocks if b["kind"] == kind]:
        match = re.fullmatch(r"([0-9]+)\s+(confirm|object)", block["header"])
        if not match:
            errors.append("invalid %s header: %s" % (kind, block["header"] or "?"))
            continue
        item, decision = int(match.group(1)), match.group(2)
        reason = block["fields"].get("reason", "").strip()
        if decision == "object" and not reason:
            errors.append("%s %d object needs a reason" % (kind, item))
        if decision == "confirm" and reason:
            errors.append("%s %d confirm cannot include a reason" % (kind, item))
        votes.append({"item": item, "decision": decision, "reason": reason})
    if sorted(entry["item"] for entry in votes) != list(range(1, count + 1)):
        errors.append("%s must contain items 1 through %d exactly once" % (kind, count))
    votes.sort(key=lambda entry: entry["item"])
    objections = parsed_objections(blocks, errors)
    if signoff == "object" and not objections:
        errors.append("SIGNOFF object needs at least one OBJECTION")
    if signoff == "approve" and objections:
        errors.append("SIGNOFF approve cannot include OBJECTION blocks")
    oracle_filename, oracle_source = fenced_oracle(text)
    if require_implementation and oracle_filename is None:
        errors.append("reference implementation needs exactly one filename line followed by one js fence")
    return {"usable": not errors, "errors": errors, "signoff": signoff, "vote_kind": kind, "votes": votes,
            "objections": objections, "oracle_filename": oracle_filename, "oracle_source": oracle_source}


def decision_errors(parsed):
    return [error for error in parsed["errors"] if not error.startswith("reference implementation")]


def save_signing_answer(round_number, member, text, require_implementation=True):
    if round_number == 5:
        return save_round5_answer(member, text, require_implementation)
    base = os.path.join(folder(round_number), member)
    save_answer(round_number, member, "", text)
    parsed = parse_signing_answer(round_number, text, require_implementation)
    write_exact(base + ".parse.json", json.dumps(parsed, ensure_ascii=False, indent=1) + "\n")
    if not parsed["usable"]:
        return parsed
    write_exact(base + ".signoff.txt", parsed["signoff"] + "\n")
    write_exact(base + "." + parsed["vote_kind"].lower() + ".json",
                json.dumps(parsed["votes"], ensure_ascii=False, indent=1) + "\n")
    write_exact(base + ".objections.json", json.dumps(parsed["objections"], ensure_ascii=False, indent=1) + "\n")
    if parsed["oracle_source"] is not None:
        write_exact(base + ".index.mjs", parsed["oracle_source"])
        os.makedirs(ORACLES, exist_ok=True)
        oracle_path = os.path.join(ORACLES, member + ".mjs")
        archive_path = os.path.join(ORACLES, "round%d" % (round_number - 1), member + ".mjs")
        if os.path.exists(oracle_path) and not os.path.exists(archive_path):
            os.makedirs(os.path.dirname(archive_path), exist_ok=True)
            shutil.copyfile(oracle_path, archive_path)
    return parsed


def oracle_index_source(sanitize_source):
    reexported = re.search(r"(?ms)^\s*export\s*\{[^}]*\bnonAtomicFailures\b[^}]*\}", sanitize_source)
    wildcard = re.search(r"(?m)^\s*export\s*\*\s*from\s*['\"]\./rewrite\.mjs['\"]", sanitize_source)
    if reexported or wildcard:
        return "export { default, nonAtomicFailures } from './sanitize.mjs';\n"
    return ("export { default } from './sanitize.mjs';\n"
            "export { nonAtomicFailures } from './rewrite.mjs';\n")


def node_result(command):
    completed = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace", check=False)
    return {"command": command, "returncode": completed.returncode,
            "stdout": completed.stdout, "stderr": completed.stderr}


def validate_oracle_modules(directory):
    errors, checks = [], []
    for name in ("classify.mjs", "rewrite.mjs", "sanitize.mjs"):
        check = node_result(["node", "--check", os.path.join(directory, name)])
        checks.append(check)
        if check["returncode"]:
            errors.append("node --check %s: %s" % (name, (check["stdout"] + check["stderr"]).strip()))
    if errors:
        return {"usable": False, "errors": errors, "checks": checks}
    script = ("import { pathToFileURL } from 'node:url';"
              "const oracle = await import(pathToFileURL(process.argv[1]).href);"
              "const result = {defaultType: typeof oracle.default, "
              "nonAtomicFailuresIsArray: Array.isArray(oracle.nonAtomicFailures)};"
              "console.log(JSON.stringify(result));"
              "if (result.defaultType !== 'function' || !result.nonAtomicFailuresIsArray) process.exit(1);")
    check = node_result(["node", "--input-type=module", "-e", script, os.path.join(directory, "index.mjs")])
    checks.append(check)
    if check["returncode"]:
        errors.append("dynamic import index.mjs: %s" % (check["stdout"] + check["stderr"]).strip())
    return {"usable": not errors, "errors": errors, "checks": checks}


def record_assembly(round_number, member, result):
    lines = []
    for check in result["checks"]:
        lines.extend(["$ " + " ".join(check["command"]), "returncode=%d" % check["returncode"],
                      "stdout:", check["stdout"], "stderr:", check["stderr"]])
    lines.extend("ERROR: " + error for error in result["errors"])
    lines.append("assemble %d %s usable=%s" % (round_number, member, result["usable"]))
    text = "\n".join(lines) + "\n"
    base = os.path.join(folder(round_number), member + ".assemble")
    write_exact(base + ".log", text)
    write_exact(base + ".json", json.dumps(result, ensure_ascii=False, indent=1) + "\n")
    print(text, end="", flush=True)


def assemble_oracle(round_number, member):
    sources, errors = {}, []
    for part, name in (("b1", "classify.mjs"), ("b2", "rewrite.mjs"), ("b3", "sanitize.mjs")):
        path = os.path.join(folder(round_number), "%s.split-%s.txt" % (member, part))
        text = read(path) if os.path.exists(path) else ""
        filename, source = fenced_oracle(text)
        if filename != name:
            errors.append("%s needs exactly one %s fence" % (part, name))
        else:
            sources[name] = source
    if errors:
        result = {"usable": False, "errors": errors, "checks": []}
        record_assembly(round_number, member, result)
        return result
    with tempfile.TemporaryDirectory(prefix="oracle-assembly-") as candidate:
        for name, source in sources.items():
            write_exact(os.path.join(candidate, name), source)
        write_exact(os.path.join(candidate, "index.mjs"), oracle_index_source(sources["sanitize.mjs"]))
        result = validate_oracle_modules(candidate)
        if not result["usable"]:
            record_assembly(round_number, member, result)
            return result
        member_dir = os.path.join(ORACLES, member)
        os.makedirs(member_dir, exist_ok=True)
        for name in ("classify.mjs", "rewrite.mjs", "sanitize.mjs", "index.mjs"):
            write_exact(os.path.join(member_dir, name), read(os.path.join(candidate, name)))
    result["path"] = member_dir
    record_assembly(round_number, member, result)
    return result


def parse_recheck(text):
    blocks = parse_blocks(text)
    errors = []
    decision = single_decision(blocks, "RECHECK", ("confirm", "object"), errors)
    notes = [b["fields"].get("text", "").strip() for b in blocks if b["kind"] == "NOTE"]
    if len(notes) > 1:
        errors.append("NOTE may occur at most once")
    objections = parsed_objections(blocks, errors)
    if decision == "object" and not objections:
        errors.append("RECHECK object needs an OBJECTION with a reproducible counterexample")
    if decision == "confirm" and objections:
        errors.append("RECHECK confirm cannot include OBJECTION blocks")
    return {"usable": not errors, "errors": errors, "recheck": decision,
            "note": notes[0] if notes else "", "objections": objections}


def save_recheck_answer(round_number, member, text):
    base = os.path.join(folder(round_number), member + ".recheck")
    parsed = parse_recheck(text)
    write_exact(base + ".txt", text)
    write_exact(base + ".json", json.dumps(parsed, ensure_ascii=False, indent=1) + "\n")
    return parsed


def request_timeout(override=None):
    if override is not None:
        return override
    try:
        value = int(os.environ.get("MEETING_REQUEST_TIMEOUT", "900"))
    except ValueError:
        return 900
    return value if value > 0 else 900


def log_attempt(member, message):
    line = "%s %s" % (member, message)
    path = os.environ.get("MEETING_ATTEMPT_LOG", "")
    if path and os.environ.get("MEETING_LOG_TO_STDOUT") != "1":
        with io.open(path, "a", encoding="utf-8", newline="\n") as log:
            log.write(line + "\n")
    print(line, flush=True)


def minimax_call_once(prompt, timeout, thinking=None, max_tokens=32000):
    _kind, url, model, env, temperature = ask.CLOUD[MEMBERS["minimax"]]
    key = os.environ.get(env, "")
    if not key:
        return None, "key env %s not set" % env
    body = {"model": model, "max_tokens": max_tokens, "temperature": temperature,
            "messages": [{"role": "user", "content": prompt}]}
    if thinking is not None:
        body["thinking"] = thinking
    headers = {"Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01"}
    request = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), method="POST", headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8", errors="replace"))
        text = "".join(block.get("text") or "" for block in data.get("content", [])
                       if block.get("type") == "text").strip()
        meta = "stop=%s" % data.get("stop_reason")
        return (text or None), meta if text else "EMPTY content (%s)" % meta
    except urllib.error.HTTPError as error:
        return None, "HTTP %s %s" % (error.code, error.read().decode("utf-8", errors="replace")[:500])
    except (OSError, ValueError, KeyError, TypeError, http.client.HTTPException) as error:
        return None, "%s: %s" % (type(error).__name__, error)


def probe_minimax_thinking():
    if os.path.exists(MINIMAX_PROBE_PATH):
        with io.open(MINIMAX_PROBE_PATH, encoding="utf-8") as record_file:
            return bool(json.load(record_file)["accepted"])
    text, status = minimax_call_once("Reply with exactly OK.", 60,
                                     thinking={"type": "disabled"}, max_tokens=16)
    accepted = status.startswith("stop=") or status.startswith("EMPTY content (stop=")
    detail = status if not accepted else "%s; reply=%s" % (status, text or "<empty>")
    record = {"accepted": accepted, "detail": detail, "thinking": {"type": "disabled"},
              "max_tokens": 16, "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
    os.makedirs(os.path.dirname(MINIMAX_PROBE_PATH), exist_ok=True)
    write_exact(MINIMAX_PROBE_PATH, json.dumps(record, ensure_ascii=False, indent=1) + "\n")
    print("minimax thinking probe accepted=%s %s" % (accepted, detail), flush=True)
    return accepted


def minimax_thinking():
    return probe_minimax_thinking()


def call(member, prompt, timeout=None, use_thinking_probe=False):
    seconds = request_timeout(timeout)
    thinking = {"type": "disabled"} if member == "minimax" and use_thinking_probe and minimax_thinking() else None
    text, status = None, ""
    for attempt in range(1, 4):
        started = time.time()
        log_attempt(member, "request start attempt=%d start=%s timeout=%ds" %
                    (attempt, time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(started)), seconds))
        if member == "minimax":
            text, status = minimax_call_once(prompt, timeout=seconds, thinking=thinking)
        else:
            text, status = ask.call_cloud_once(MEMBERS[member], prompt, timeout=seconds)
        elapsed = time.time() - started
        failure = "-" if text else status.replace("\n", " ")
        log_attempt(member, "request end attempt=%d end=%s elapsed=%.3fs failure=%s" %
                    (attempt, time.strftime("%Y-%m-%dT%H:%M:%S%z"), elapsed, failure))
        if text or not any(mark in status for mark in ask.TRANSIENT):
            break
        print("%-16s attempt %d failed (%s); retrying" % (MEMBERS[member], attempt, status.replace("\n", " ")[:80]), flush=True)
        time.sleep(15 * attempt)
    return text, status


# ---------- round 1 ----------

def segment_prompt(segment):
    brief = read(os.path.join(HERE, "meeting_brief.md"))
    if segment == "contract":
        task = "Review the CONTRACT for ambiguity, gaps and contradictions. File at most 5 issues (C1..C5)."
        names, extra = ["brief"], ""
    elif segment == "grader":
        task = "Review the GRADER. File at most 5 issues (G1..G5) and at most 4 META tests (M1..M4)."
        names, extra = ["brief", "grader"], "\n\n" + FORMAT_GRADER
    elif segment == "validation":
        task = "Review the ADMISSIBILITY checks (when is a paper or a case gradeable). File at most 4 issues (V1..V4). Be terse."
        names, extra = ["brief", "validate"], ""
    else:
        task = ("Review the LIVE exam (pass criteria, materialisation, cleanup). File at most 4 issues (L1..L4), be terse, "
                "and end with the DECISION_RULE block.")
        names, extra = ["brief", "live"], "\n\n" + FORMAT_CHAIN
    body = "\n\n".join("===== ATTACHMENT: %s =====\n%s" % attachment(name) for name in names)
    return (brief + "\n\n" + OBSERVATIONS + "\n===== ROUND 1, YOUR TASK NOW =====\n" + task + " Be terse.\n\n" + body
            + "\n\n===== OUTPUT FORMAT =====\n" + FORMAT_COMMON + extra)


def run_segment(member, segment):
    base = os.path.join(folder(1), "%s.%s" % (member, segment))
    if os.path.exists(base + ".json"):
        blocks = json.load(io.open(base + ".json", encoding="utf-8"))
        print("round 1 %-9s %-8s reused" % (member, segment), flush=True)
        return blocks
    started = time.time()
    text, status = call(member, segment_prompt(segment))
    print("round 1 %-9s %-8s %s %4.0fs %s" % (member, segment, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
    if not text:
        return []
    blocks = save_answer(1, member, "." + segment, text)
    kinds = {}
    for block in blocks:
        kinds[block["kind"]] = kinds.get(block["kind"], 0) + 1
    print("round 1 %-9s %-8s blocks=%s" % (member, segment, kinds), flush=True)
    return blocks


def merge_member(member):
    merged = {"family": member, "contract_issues": [], "grader_issues": [], "validation_issues": [], "live_issues": [],
              "meta_tests": [], "decision_rule": "", "notes": ""}
    # the first layout had one 'chain' segment for validation + live; it is accepted when that file exists
    segments = SEGMENTS[:2] + (("chain",) if os.path.exists(os.path.join(folder(1), member + ".chain.json")) else SEGMENTS[2:])
    for segment in segments:
        path = os.path.join(folder(1), "%s.%s.json" % (member, segment))
        if not os.path.exists(path):
            return None
        for block in json.load(io.open(path, encoding="utf-8")):
            kind, fields = block["kind"], block["fields"]
            if kind == "ISSUE":
                issue = issue_from_block(block)
                merged.setdefault(AREAS.get(issue["area"], "unsorted"), []).append(issue)
            elif kind == "META":
                merged["meta_tests"].append({"id": block["header"], **fields})
            elif kind == "DECISION_RULE":
                merged["decision_rule"] = fields.get("text", "")
            elif kind == "NOTE":
                merged["notes"] = (merged["notes"] + " " + fields.get("text", "")).strip()
    io.open(os.path.join(folder(1), member + ".json"), "w", encoding="utf-8").write(json.dumps(merged, ensure_ascii=False, indent=1))
    return merged


def round1(member):
    segments = SEGMENTS[:2] + (("chain",) if os.path.exists(os.path.join(folder(1), member + ".chain.json")) else SEGMENTS[2:])
    for segment in segments:
        run_segment(member, segment)
    merged = merge_member(member)
    if merged is None:
        print("round 1 %-9s INCOMPLETE" % member, flush=True)
        return False
    print("round 1 %-9s merged %s meta_tests=%d" % (member, {area: len(merged[area]) for area in AREAS.values()}, len(merged["meta_tests"])), flush=True)
    return True


# ---------- rounds 2 and 3 ----------

def issue_lines(issue, member):
    lines = ["ISSUE %s:%s:%s" % (member, issue["area"], issue["id"])]
    for key in ("severity", "where", "quote", "what", "correct", "current", "fix"):
        if issue.get(key):
            lines.append("%s: %s" % (key, issue[key]))
    if isinstance(issue.get("case"), dict):
        lines.append("CASE " + json.dumps(issue["case"], ensure_ascii=False, separators=(",", ":")))
    lines.append("END")
    return lines


def filed(round_number):
    out = {}
    for name in os.listdir(folder(round_number)):
        if name.endswith(".json") and "." not in name[:-5]:
            out[name[:-5]] = json.load(io.open(os.path.join(folder(round_number), name), encoding="utf-8"))
    return out


def round2(member):
    """Votes on the issues of each other member, one request per other member (short answers stay within limits).
    The secretary's observations O6-O8 are put up for resolution in the first request only."""
    positions = filed(1)
    ok, first = True, True
    merged = []
    for target in [name for name in positions if name != member]:
        base = os.path.join(folder(2), "%s.on-%s" % (member, target))
        if not os.path.exists(base + ".json"):
            lines = [line for area in AREAS.values() for issue in positions[target].get(area, []) for line in issue_lines(issue, target)]
            extra = FORMAT_VOTE if first else FORMAT_VOTE.replace(
                ", and ALSO on the\nsecretary's observations O6, O7 and O8 above: for each of them file an ISSUE block (id S6, S7, S8; area as\nappropriate) with your proposed resolution, so that it is voted on like any other issue.", ".")
            prompt = (read(os.path.join(HERE, "meeting_brief.md")) + "\n\n===== ROUND 2: critique the issues filed by ONE other member: %s =====\n" % target
                      + "===== ATTACHMENT: %s =====\n%s" % attachment("brief") + "\n\n===== ROUND-1 ISSUES OF %s =====\n" % target
                      + "\n".join(lines) + "\n\n===== OUTPUT FORMAT =====\n" + extra)
            started = time.time()
            text, status = call(member, prompt)
            print("round 2 %-9s on %-8s %s %4.0fs %s" % (member, target, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
            if not text:
                ok = False
                first = False
                continue
            save_answer(2, member, ".on-" + target, text)
        else:
            print("round 2 %-9s on %-8s reused" % (member, target), flush=True)
        merged.extend(json.load(io.open(base + ".json", encoding="utf-8")))
        first = False
    if ok:
        io.open(os.path.join(folder(2), member + ".json"), "w", encoding="utf-8").write(json.dumps(merged, ensure_ascii=False, indent=1))
        tally = {}
        for block in merged:
            if block["kind"] == "VOTE":
                decision = block["fields"].get("decision", "?").lower()[:3]
                tally[decision] = tally.get(decision, 0) + 1
        print("round 2 %-9s votes=%s new_issues=%d" % (member, tally, sum(1 for b in merged if b["kind"] == "ISSUE")), flush=True)
    return ok


def round3(member):
    prompt = (read(os.path.join(HERE, "meeting_brief.md")) + "\n\n===== ROUND 3: sign off on the compiled specification, or object with a counterexample =====\n"
              + read(os.path.join(HERE, "spec.md")) + "\n\n===== OUTPUT FORMAT =====\n" + FORMAT_SIGNOFF)
    started = time.time()
    text, status = call(member, prompt)
    print("round 3 %-9s %s %4.0fs %s" % (member, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
    if not text:
        return False
    blocks = save_answer(3, member, "", text)
    signoff = next((b["fields"].get("text") for b in blocks if b["kind"] == "SIGNOFF"), "?")
    print("round 3 %-9s signoff=%s objections=%d" % (member, signoff, sum(1 for b in blocks if b["kind"] == "OBJECTION")), flush=True)
    return True


def round4_prompt():
    return ("===== ROUND 4: sign off specification v2, vote, and independently implement the contract =====\n"
            "The only attached material is the complete specification below. Do not use or request any other source.\n\n"
            + read(os.path.join(HERE, "spec.md")) + "\n\n===== OUTPUT FORMAT =====\n" + FORMAT_ROUND4)


def round4(member):
    started = time.time()
    text, status = call(member, round4_prompt())
    print("round 4 %-9s %s %4.0fs %s" % (member, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
    if not text:
        return False
    parsed = save_round4_answer(member, text)
    if not parsed["usable"]:
        print("round 4 %-9s UNUSABLE: %s" % (member, " | ".join(parsed["errors"])), flush=True)
        return False
    print("round 4 %-9s signoff=%s vote_b6=%s h11=%d objections=%d oracle=%s" %
          (member, parsed["signoff"], parsed["vote_b6"], len(parsed["h11"]), len(parsed["objections"]), parsed["oracle_filename"]), flush=True)
    return True


def round4_split_prompt(part):
    if part == "a":
        title = "sign off specification v2 and vote; do not implement the contract"
        output_format = FORMAT_ROUND4_SPLIT_A
    elif part == "b":
        title = "independently implement the contract; do not vote"
        output_format = FORMAT_ROUND4_SPLIT_B
    elif part == "b1":
        title = "write only the classification fragment; do not vote"
        output_format = FORMAT_ROUND4_SPLIT_B1
    else:
        title = "write only the main-function fragment; do not vote"
        output_format = FORMAT_ROUND4_SPLIT_B2
    return ("===== ROUND 4 SPLIT %s: %s =====\n" % (part.upper(), title)
            + "The only attached material is the complete specification below. Do not use or request any other source.\n\n"
            + read(os.path.join(HERE, "spec.md")) + "\n\n===== OUTPUT FORMAT =====\n" + output_format)


def round4_split_reference(member):
    fragments = []
    for part in ("b1", "b2"):
        started = time.time()
        text, status = call(member, round4_split_prompt(part))
        print("round 4 %-9s split-%s %s %4.0fs %s" %
              (member, part, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
        save_answer(4, member, ".split-" + part, text or "")
        filename, source = fenced_oracle(text or "")
        if filename is None:
            print("round 4 %-9s split-%s UNUSABLE: no single fenced implementation fragment" % (member, part), flush=True)
            return None
        fragments.append(source)
    source = "".join(fragment if fragment.endswith("\n") else fragment + "\n" for fragment in fragments)
    return member + ".mjs\n```js\n" + source + "```\n"


def round4_split(member):
    answers = []
    cached_path = os.path.join(folder(4), member + ".split-a.txt")
    cached_decision = read(cached_path) if os.path.exists(cached_path) else ""
    for part in ("a", "b"):
        started = time.time()
        if part == "a" and cached_decision:
            text, status = cached_decision, "reused"
        else:
            text, status = call(member, round4_split_prompt(part))
        print("round 4 %-9s split-%s %s %4.0fs %s" %
              (member, part, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
        if part == "b" and not text and "stop=max_tokens" in status:
            text = round4_split_reference(member)
        answers.append(text or "")
        save_answer(4, member, ".split-" + part, text or "")
    combined = answers[0] + ("\n" if answers[0] and not answers[0].endswith("\n") else "") + answers[1]
    parsed = save_round4_answer(member, combined)
    if not parsed["usable"]:
        print("round 4 %-9s split UNUSABLE: %s" % (member, " | ".join(parsed["errors"])), flush=True)
        return False
    print("round 4 %-9s split signoff=%s vote_b6=%s h11=%d objections=%d oracle=%s" %
          (member, parsed["signoff"], parsed["vote_b6"], len(parsed["h11"]), len(parsed["objections"]), parsed["oracle_filename"]), flush=True)
    return True


def round5_prompt(part, previous=()):
    titles = {
        "a": "sign off specification v3 section I and vote on I.6; do not implement the contract",
        "b1": "write only blankness and classification; do not vote",
        "b2": "write only array rewriting and non-atomic failure detection; do not vote",
        "b3": "write only the default-exported sanitize main function; do not vote",
    }
    formats = {"a": FORMAT_ROUND5_SPLIT_A, "b1": FORMAT_ROUND5_SPLIT_B1,
               "b2": FORMAT_ROUND5_SPLIT_B2, "b3": FORMAT_ROUND5_SPLIT_B3}
    earlier = "".join(
        "===== RECEIVED FRAGMENT B%d (verbatim) =====\n%s%s" %
        (index, text, "" if text.endswith("\n") else "\n")
        for index, text in enumerate(previous, 1))
    return ("===== ROUND 5 SPLIT %s: %s =====\n" % (part.upper(), titles[part])
            + "The complete specification below is the only normative material. Do not use or request plugin source "
              "or another member's reference implementation. I prevails over A to H wherever they conflict.\n\n"
            + read(os.path.join(HERE, "spec.md")) + "\n\n" + earlier
            + "===== OUTPUT FORMAT =====\n" + formats[part]
            + ("\n\n" + MODULE_ASSEMBLY if part != "a" else ""))


def signing_ballot(round_number):
    """Read the ballot section and item count from the specification; round 5 keeps its frozen format."""
    if round_number == 5:
        return "I", 4
    source = read(os.path.join(HERE, "spec.md"))
    headings = list(re.finditer(r"(?m)^### ([A-Z])\.6(?:\s|$)", source))
    index = round_number - 4
    if index < 1 or index >= len(headings):
        raise ValueError("no specification ballot section for round %d" % round_number)
    heading = headings[index]
    following = re.search(r"(?m)^##(?:#)?\s", source[heading.end():])
    end = heading.end() + following.start() if following else len(source)
    count = len(re.findall(r"(?m)^[0-9]+\.", source[heading.end():end]))
    if count < 1:
        raise ValueError("specification ballot section %s.6 has no numbered items" % heading.group(1))
    return heading.group(1), count


def signing_decision_format(letter, count):
    kind = letter + "6"
    votes = "\n".join("%s %d confirm | object\nreason: required for object; omit for confirm\nEND" % (kind, item)
                       for item in range(1, count + 1))
    return """Answer in line-based blocks, not JSON. Do the decision tasks only:

SIGNOFF approve | object
%s
OBJECTION <clause id>                  required when SIGNOFF is object; one block per objection
reason: at most 60 words
counterexample: a concrete reproducible input and the wrong result it exposes
required_change: the precise change
END

SIGNOFF applies to section %s as a whole. Vote on %s.6 items 1 through %d exactly once each. Approve unless you can
give a concrete reproducible counterexample. Do not write a reference implementation, filename line, or code fence.
An incomplete or ambiguous answer is unusable and will not be repaired.""" % (votes, letter, letter, count)


def minimax_decision_chunks(round_number, letter=None):
    if letter is None:
        letter, count = signing_ballot(round_number)
        section = spec_section(letter + ".6")
    else:
        section = spec_section(letter + ".6")
        count = len(re.findall(r"(?m)^[0-9]+\.", section))
        if count < 1:
            raise ValueError("specification ballot section %s.6 has no numbered items" % letter)
    starts = list(re.finditer(r"(?m)^([0-9]+)\.\s+", section))
    items = [section[match.start():(starts[index + 1].start() if index + 1 < len(starts) else len(section))].strip()
             for index, match in enumerate(starts)]
    numbers = [int(match.group(1)) for match in starts]
    if numbers != list(range(1, count + 1)):
        raise ValueError("specification ballot section %s.6 has an invalid item sequence" % letter)
    introduction = section[:starts[0].start()].strip()
    chunks = [items[index:index + MINIMAX_DECISION_CHUNK_SIZE]
              for index in range(0, len(items), MINIMAX_DECISION_CHUNK_SIZE)]
    return letter, introduction, chunks


def minimax_decision_chunk_prompt(round_number, chunk_index, letter=None):
    letter, introduction, chunks = minimax_decision_chunks(round_number, letter)
    if chunk_index < 0 or chunk_index >= len(chunks):
        raise IndexError("MiniMax decision chunk index out of range")
    items = chunks[chunk_index]
    selectors = []
    for item in items:
        reference = re.match(r"^[0-9]+\.\s+([A-Z]\.[0-9]+(?:\s*,\s*[A-Z]\.[0-9]+)*)\s*:", item)
        if reference is None:
            attachment_text = spec_section(letter)
            break
        for selector in re.findall(r"[A-Z]\.[0-9]+", reference.group(1)):
            if selector not in selectors:
                selectors.append(selector)
    else:
        attachment_text = (introduction + "\n\n" + "\n\n".join(items) + "\n\n"
                           + "\n\n".join(spec_section(selector) for selector in selectors))
    first = chunk_index * MINIMAX_DECISION_CHUNK_SIZE + 1
    last = first + len(items) - 1
    kind = letter + "6"
    votes = "\n".join("%s %d confirm | object\nreason: required for object; omit for confirm\nEND" % (kind, item)
                       for item in range(first, last + 1))
    return ("===== ROUND %d MINIMAX DECISION CHUNK %d/%d: vote on %s.6 items %d through %d =====\n" %
            (round_number, chunk_index + 1, len(chunks), letter, first, last)
            + attachment_text + "\n\n===== OUTPUT FORMAT =====\n"
            + "Answer in line-based blocks, not JSON. Vote only on the listed items, exactly once each. "
              "Do not add SIGNOFF or OBJECTION blocks. Do not write a reference implementation, filename line, or code fence.\n\n"
            + votes)


def minimax_earlier_ballot_sections(round_number):
    current_letter, _count = signing_ballot(round_number)
    return tuple(letter for letter in MINIMAX_EARLIER_BALLOT_SECTIONS if letter < current_letter)


def minimax_earlier_ballot_status(round_number):
    records = []
    for letter in minimax_earlier_ballot_sections(round_number):
        _letter, _introduction, chunks = minimax_decision_chunks(round_number, letter)
        for index in range(len(chunks)):
            suffix = ".ballot-%s6-chunk%d" % (letter, index + 1)
            path = os.path.join(folder(round_number), "minimax" + suffix + ".txt")
            text = read(path) if os.path.exists(path) else ""
            records.append({"letter": letter, "chunk": index + 1, "suffix": suffix, "text": text})
    return records


def minimax_earlier_missing(records):
    return ["%s6 chunk %d" % (record["letter"], record["chunk"])
            for record in records if not record["text"].strip()]


def minimax_earlier_ballots(round_number):
    records = minimax_earlier_ballot_status(round_number)
    missing_before = minimax_earlier_missing(records)
    for record in records:
        cached = record["text"]
        started = time.time()
        if cached.strip():
            text, status = cached, "reused"
        else:
            text, status = call("minimax", minimax_decision_chunk_prompt(
                round_number, record["chunk"] - 1, letter=record["letter"]), use_thinking_probe=True)
        record["text"] = text or ""
        outcome = "ok" if record["text"].strip() else "MISSING"
        print("round %d minimax   earlier-%s6-chunk-%d %s %4.0fs %s" %
              (round_number, record["letter"], record["chunk"], outcome, time.time() - started,
               status.replace("\n", " ")[:60]), flush=True)
        save_answer(round_number, "minimax", record["suffix"], record["text"])
    return records, missing_before


def minimax_signoff_prompt(round_number, decision):
    letter, _count = signing_ballot(round_number)
    return ("===== ROUND %d MINIMAX SIGNOFF: decide on section %s as a whole =====\n" % (round_number, letter)
            + "Your own votes on the earlier and current ballots are reproduced verbatim below. Do not repeat or change them.\n\n"
            + decision + "\n===== OUTPUT FORMAT =====\n"
            + "SIGNOFF approve | object\n"
              "OBJECTION <clause id>                  required when SIGNOFF is object; one block per objection\n"
              "reason: at most 60 words\n"
              "counterexample: a concrete reproducible input and the wrong result it exposes\n"
              "required_change: the precise change\n"
              "END\n\n"
            + "Approve unless you can give a concrete reproducible counterexample. Do not write a reference implementation, "
              "filename line, or code fence. An incomplete or ambiguous answer is unusable and will not be repaired.")


def concatenate_answers(parts):
    return "".join(part + ("" if part.endswith("\n") else "\n") for part in parts if part)


def signing_spec_attachment(member, round_number, part):
    if member != "minimax":
        return read(os.path.join(HERE, "spec.md"))
    if part == "a":
        letter, _count = signing_ballot(round_number)
        return spec_section(letter) + "\n\nThe other sections are unchanged since the last round."
    return "\n\n".join(spec_section(selector) for selector in MINIMAX_IMPLEMENTATION_SECTIONS[part])


def signing_prompt(round_number, part, previous=(), member=None):
    if member == "minimax" and part == "a":
        return minimax_decision_chunk_prompt(round_number, 0)
    if round_number == 5 and member != "minimax":
        return round5_prompt(part, previous)
    letter, count = signing_ballot(round_number)
    if round_number == 5:
        titles = {
            "a": "sign off specification v3 section I and vote on I.6; do not implement the contract",
            "b1": "write only blankness and classification; do not vote",
            "b2": "write only array rewriting and non-atomic failure detection; do not vote",
            "b3": "write only the default-exported sanitize main function; do not vote",
        }
        formats = {"a": FORMAT_ROUND5_SPLIT_A, "b1": FORMAT_ROUND5_SPLIT_B1,
                   "b2": FORMAT_ROUND5_SPLIT_B2, "b3": FORMAT_ROUND5_SPLIT_B3}
        precedence = "I prevails over A to H wherever they conflict."
    else:
        titles = {
            "a": "sign off specification section %s and vote on %s.6; do not implement the contract" % (letter, letter),
            "b1": "write only blankness and classification; do not vote",
            "b2": "write only array rewriting and non-atomic failure detection; do not vote",
            "b3": "write only the default-exported sanitize main function; do not vote",
        }
        formats = {"a": signing_decision_format(letter, count), "b1": FORMAT_ROUND5_SPLIT_B1,
                   "b2": FORMAT_ROUND5_SPLIT_B2, "b3": FORMAT_ROUND5_SPLIT_B3}
        precedence = "Later amendments prevail over earlier ones."
    if part != "a" and round_number != 5:
        formats[part] = formats[part].replace("H and I", "H through " + letter).replace("I prevails", letter + " prevails")
    earlier = "".join(
        "===== RECEIVED FRAGMENT B%d (verbatim) =====\n%s%s" %
        (index, text, "" if text.endswith("\n") else "\n")
        for index, text in enumerate(previous, 1))
    return ("===== ROUND %d SPLIT %s: %s =====\n" % (round_number, part.upper(), titles[part])
            + "The specification below is the only normative material. Do not use or request plugin source "
              "or another member's reference implementation. " + precedence + "\n\n"
            + signing_spec_attachment(member, round_number, part) + "\n\n" + earlier
            + "===== OUTPUT FORMAT =====\n" + formats[part]
            + ("\n\n" + MODULE_ASSEMBLY if part != "a" else ""))


def minimax_signing_decision(round_number):
    earlier_records, earlier_missing_before = minimax_earlier_ballots(round_number)
    earlier_decision = concatenate_answers([record["text"] for record in earlier_records])

    def with_earlier_missing(status):
        missing = minimax_earlier_missing(earlier_records)
        return status + ("; missing earlier ballot " + ", ".join(missing) if missing else "")

    _letter, _introduction, chunks = minimax_decision_chunks(round_number)
    answers = []
    for index in range(len(chunks)):
        suffix = ".split-a-chunk%d" % (index + 1)
        path = os.path.join(folder(round_number), "minimax" + suffix + ".txt")
        cached = read(path) if os.path.exists(path) else ""
        started = time.time()
        if cached.strip():
            text, status = cached, "reused"
        else:
            text, status = call("minimax", minimax_decision_chunk_prompt(round_number, index),
                                use_thinking_probe=True)
        print("round %d minimax   decision-chunk-%d %s %4.0fs %s" %
              (round_number, index + 1, "ok" if text else "FAILED", time.time() - started,
               status.replace("\n", " ")[:60]), flush=True)
        save_answer(round_number, "minimax", suffix, text or "")
        if not text or not text.strip():
            return concatenate_answers(answers), with_earlier_missing("missing decision chunk %d" % (index + 1))
        answers.append(text)
    decision = concatenate_answers(answers)
    suffix = ".split-a-signoff"
    path = os.path.join(folder(round_number), "minimax" + suffix + ".txt")
    cached = read(path) if os.path.exists(path) else ""
    started = time.time()
    if cached.strip() and not earlier_missing_before:
        text, status = cached, "reused"
    else:
        signoff_decision = concatenate_answers([earlier_decision, decision])
        text, status = call("minimax", minimax_signoff_prompt(round_number, signoff_decision),
                            use_thinking_probe=True)
    print("round %d minimax   decision-signoff %s %4.0fs %s" %
          (round_number, "ok" if text else "FAILED", time.time() - started,
           status.replace("\n", " ")[:60]), flush=True)
    save_answer(round_number, "minimax", suffix, text or "")
    if not text or not text.strip():
        return decision, with_earlier_missing("missing SIGNOFF")
    return concatenate_answers([text, decision]), with_earlier_missing("complete")


def signing_round(round_number, member):
    require_implementation = member != "minimax" or MINIMAX_ASK_IMPLEMENTATION
    answers = {}
    fragments = []
    parts = ("a", "b1", "b2", "b3") if require_implementation else ("a",)
    for part in parts:
        path = os.path.join(folder(round_number), member + ".split-" + part + ".txt")
        cached = read(path) if os.path.exists(path) else ""
        started = time.time()
        if part == "a" and member == "minimax":
            text, status = minimax_signing_decision(round_number)
        elif cached:
            text, status = cached, "reused"
        else:
            previous = tuple(answers[name] for name in ("b1", "b2") if name in answers)
            text, status = call(member, signing_prompt(round_number, part, previous, member=member),
                                use_thinking_probe=(part == "a"))
        print("round %d %-9s split-%s %s %4.0fs %s" %
              (round_number, member, part, "ok" if text else "FAILED", time.time() - started,
               status.replace("\n", " ")[:60]), flush=True)
        answers[part] = text or ""
        save_answer(round_number, member, ".split-" + part, text or "")
        if part == "a":
            errors = decision_errors(parse_signing_answer(round_number, text or ""))
            if not text or errors:
                print("round %d %-9s decision UNUSABLE: %s" %
                      (round_number, member, " | ".join(errors) or "empty answer"), flush=True)
                break
        else:
            filename, source = fenced_oracle(text or "")
            if filename is None:
                print("round %d %-9s split-%s UNUSABLE: no single fenced implementation fragment" %
                      (round_number, member, part), flush=True)
                break
            fragments.append(source)
    reference = ""
    if len(fragments) == 3:
        reference = "index.mjs\n```js\n" + oracle_index_source(fragments[2]) + "```\n"
    decision = answers.get("a", "")
    combined = decision + ("\n" if decision and not decision.endswith("\n") else "") + reference
    parsed = save_signing_answer(round_number, member, combined, require_implementation)
    if not parsed["usable"]:
        print("round %d %-9s split UNUSABLE: %s" % (round_number, member, " | ".join(parsed["errors"])), flush=True)
        return False
    if require_implementation:
        assembly = assemble_oracle(round_number, member)
        parsed["assembly"] = assembly
        if not assembly["usable"]:
            parsed["usable"] = False
            parsed["errors"].extend(assembly["errors"])
        write_exact(os.path.join(folder(round_number), member + ".parse.json"),
                    json.dumps(parsed, ensure_ascii=False, indent=1) + "\n")
        if not parsed["usable"]:
            print("round %d %-9s assembly UNUSABLE: %s" % (round_number, member, " | ".join(parsed["errors"])), flush=True)
            return False
    vote_kind = "i6" if round_number == 5 else parsed["vote_kind"].lower()
    votes = parsed["i6"] if round_number == 5 else parsed["votes"]
    print("round %d %-9s split signoff=%s %s=%d objections=%d oracle=%s" %
          (round_number, member, parsed["signoff"], vote_kind, len(votes), len(parsed["objections"]),
           parsed["oracle_filename"]), flush=True)
    return True


def round5(member):
    return signing_round(5, member)


def recheck_prompt(round_number, member):
    path = os.path.join(folder(round_number), member + ".repro.md")
    reproduction = read(path) if os.path.exists(path) else "No secretary reproduction file was supplied for this member."
    return ("===== ROUND %d RECHECK: confirm a reproduced objection or supply a counterexample =====\n" % round_number
            + "Member: " + member + "\n\n===== SECRETARY REPRODUCTION =====\n" + reproduction
            + "\n\n===== OUTPUT FORMAT =====\n" + FORMAT_RECHECK)


def recheck(round_number, member):
    started = time.time()
    text, status = call(member, recheck_prompt(round_number, member))
    print("recheck %d %-9s %s %4.0fs %s" % (round_number, member, "ok" if text else "FAILED", time.time() - started, status.replace("\n", " ")[:60]), flush=True)
    if not text:
        return False
    parsed = save_recheck_answer(round_number, member, text)
    if not parsed["usable"]:
        print("recheck %d %-9s UNUSABLE: %s" % (round_number, member, " | ".join(parsed["errors"])), flush=True)
        return False
    print("recheck %d %-9s decision=%s objections=%d" % (round_number, member, parsed["recheck"], len(parsed["objections"])), flush=True)
    return True


def digest_minimax_earlier_ballots(round_number):
    for record in minimax_earlier_ballot_status(round_number):
        label = "%s6 chunk %d" % (record["letter"], record["chunk"])
        if not record["text"].strip():
            print("  earlier ballot %s: MISSING" % label)
            continue
        print("  earlier ballot %s: archived" % label)
        kind = record["letter"] + "6"
        for block in parse_blocks(record["text"]):
            if block["kind"] != kind:
                continue
            item, _separator, decision = block["header"].partition(" ")
            reason = " ".join(block["fields"].get("reason", "").split())[:220]
            print("  %s.%s %s%s" % (kind, item, decision, (": " + reason) if reason else ""))


def digest(round_number):
    cut = lambda text, size=170: " ".join(str(text or "").split())[:size]
    for member, data in filed(round_number).items():
        print("=== %s ===" % member)
        if round_number == 1:
            for area in AREAS.values():
                for issue in data.get(area, []):
                    print("  [%s] %s:%s %s" % (cut(issue.get("severity"), 4), member, issue.get("id"), cut(issue.get("what"), 190)))
                    print("         fix: %s" % cut(issue.get("fix"), 230))
            for test in data.get("meta_tests", []):
                print("  [meta] %s: %s | must print: %s" % (test.get("id"), cut(test.get("name"), 100), cut(test.get("detected"), 110)))
            print("  [rule] %s" % cut(data.get("decision_rule"), 520))
        elif round_number == 2:
            for block in json.load(io.open(os.path.join(folder(2), member + ".json"), encoding="utf-8")):
                if block["kind"] == "VOTE" and block["fields"].get("decision", "").lower().startswith(("mod", "rej")):
                    fields = block["fields"]
                    print("  [%s] %s: %s %s" % (cut(fields.get("decision"), 3), block["header"], cut(fields.get("reason"), 200), ("-> " + cut(fields.get("revised"), 260)) if fields.get("revised") else ""))
                elif block["kind"] == "ISSUE":
                    print("  [new] %s" % cut(block["fields"].get("what"), 190))
        elif round_number == 3:
            for block in json.load(io.open(os.path.join(folder(3), member + ".json"), encoding="utf-8")):
                if block["kind"] == "SIGNOFF":
                    print("  signoff: %s" % block["fields"].get("text"))
                elif block["kind"] == "NOTE":
                    print("  note: %s" % cut(block["fields"].get("text"), 360))
                elif block["kind"] == "OBJECTION":
                    print("  [objection] %s :: %s :: needs: %s" % (block["header"], cut(block["fields"].get("reason"), 260), cut(block["fields"].get("required_change"), 260)))
        elif round_number == 4:
            path = os.path.join(folder(4), member + ".parse.json")
            if not os.path.exists(path):
                print("  UNUSABLE: no parsed round-4 answer")
                continue
            parsed = json.load(io.open(path, encoding="utf-8"))
            if not parsed.get("usable"):
                print("  UNUSABLE: %s" % cut(" | ".join(parsed.get("errors", [])), 500))
                continue
            print("  signoff: %s | vote_b6: %s | oracle: %s" % (parsed["signoff"], parsed["vote_b6"], parsed["oracle_filename"]))
            for entry in parsed["h11"]:
                print("  H11.%d %s%s" % (entry["item"], entry["decision"], (": " + cut(entry["reason"], 220)) if entry["reason"] else ""))
            for objection in parsed["objections"]:
                print("  [objection] %s :: %s" % (objection["clause"], cut(objection["reason"], 300)))
        elif round_number == 5:
            path = os.path.join(folder(5), member + ".parse.json")
            if not os.path.exists(path):
                print("  UNUSABLE: no parsed round-5 answer")
                continue
            parsed = json.load(io.open(path, encoding="utf-8"))
            if not parsed.get("usable"):
                print("  UNUSABLE: %s" % cut(" | ".join(parsed.get("errors", [])), 500))
                continue
            if member == "minimax" and not MINIMAX_ASK_IMPLEMENTATION:
                print("  signoff: %s | 参照实现：未要求" % parsed["signoff"])
            else:
                print("  signoff: %s | oracle: %s" % (parsed["signoff"], parsed["oracle_filename"]))
            for entry in parsed["i6"]:
                print("  I6.%d %s%s" % (entry["item"], entry["decision"],
                                        (": " + cut(entry["reason"], 220)) if entry["reason"] else ""))
            for objection in parsed["objections"]:
                print("  [objection] %s :: %s" % (objection["clause"], cut(objection["reason"], 300)))
        elif round_number >= 6:
            path = os.path.join(folder(round_number), member + ".parse.json")
            if not os.path.exists(path):
                print("  UNUSABLE: no parsed round-%d answer" % round_number)
                continue
            parsed = json.load(io.open(path, encoding="utf-8"))
            if member == "minimax":
                digest_minimax_earlier_ballots(round_number)
            if not parsed.get("usable"):
                print("  UNUSABLE: %s" % cut(" | ".join(parsed.get("errors", [])), 500))
                continue
            if member == "minimax" and not MINIMAX_ASK_IMPLEMENTATION:
                print("  signoff: %s | 参照实现：未要求" % parsed["signoff"])
            else:
                print("  signoff: %s | oracle: %s" % (parsed["signoff"], parsed["oracle_filename"]))
            for entry in parsed["votes"]:
                print("  %s.%d %s%s" % (parsed["vote_kind"], entry["item"], entry["decision"],
                                        (": " + cut(entry["reason"], 220)) if entry["reason"] else ""))
            for objection in parsed["objections"]:
                print("  [objection] %s :: %s" % (objection["clause"], cut(objection["reason"], 300)))


def member_lock_path(round_number, member):
    return os.path.join(folder(round_number), member + ".lock")


def acquire_member_lock(round_number, member):
    path = member_lock_path(round_number, member)
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL)
    except FileExistsError:
        print("round %d %-9s LOCKED: %s exists; no files written" % (round_number, member, path), file=sys.stderr)
        return False
    with os.fdopen(descriptor, "w", encoding="utf-8") as lock:
        lock.write("pid=%d\n" % os.getpid())
    return True


def release_member_lock(round_number, member):
    os.remove(member_lock_path(round_number, member))


def run_member_round(round_number, member, split=False, lock_acquired=False):
    if not lock_acquired and not acquire_member_lock(round_number, member):
        return False
    previous_log = os.environ.get("MEETING_ATTEMPT_LOG")
    os.environ["MEETING_ATTEMPT_LOG"] = os.path.join(folder(round_number), member + ".log")
    try:
        if split:
            return round4_split(member)
        if round_number >= 6:
            return signing_round(round_number, member)
        run = {1: round1, 2: round2, 3: round3, 4: round4, 5: round5}[round_number]
        return run(member)
    finally:
        if previous_log is None:
            os.environ.pop("MEETING_ATTEMPT_LOG", None)
        else:
            os.environ["MEETING_ATTEMPT_LOG"] = previous_log
        release_member_lock(round_number, member)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "status"
    if mode == "round":
        round_number, member = int(sys.argv[2]), sys.argv[3]
        split = len(sys.argv) == 5 and sys.argv[4] == "split"
        lock_acquired = len(sys.argv) == 5 and sys.argv[4] == "locked"
        if len(sys.argv) > 5 or (len(sys.argv) == 5 and not (split or lock_acquired)) or (split and round_number != 4):
            print("split is supported only as: round 4 <member> split", file=sys.stderr)
            return 2
        if member == "local":
            if round_number >= 6:
                print("local advisory models support rounds 1 through 5 only", file=sys.stderr)
                return 2
            run = round4_split if split else {1: round1, 2: round2, 3: round3, 4: round4, 5: round5}[round_number]
            ok = True
            global call
            cloud_call = call
            for model in LOCAL:
                call = lambda _member, prompt, m=model: ask.call_local(m, prompt, timeout=1500)
                ok = run(model.replace(":", "-")) and ok
            call = cloud_call
            return 0 if ok else 1
        if split:
            return 0 if run_member_round(round_number, member, split=True) else 1
        if lock_acquired:
            return 0 if run_member_round(round_number, member, lock_acquired=True) else 1
        return 0 if run_member_round(round_number, member) else 1
    if mode == "assemble":
        round_number, member = int(sys.argv[2]), sys.argv[3]
        if not acquire_member_lock(round_number, member):
            return 1
        try:
            result = assemble_oracle(round_number, member)
        finally:
            release_member_lock(round_number, member)
        return 0 if result["usable"] else 1
    if mode == "detach":
        round_number = int(sys.argv[2])
        for member in sys.argv[3:] or list(MEMBERS):
            if not acquire_member_lock(round_number, member):
                return 1
            try:
                environment = dict(os.environ)
                environment["MEETING_LOG_TO_STDOUT"] = "1"
                with open(os.path.join(folder(round_number), member + ".log"), "w", encoding="utf-8") as log:
                    subprocess.Popen([sys.executable, os.path.abspath(__file__), "round", str(round_number), member, "locked"],
                                     stdout=log, stderr=subprocess.STDOUT, cwd=HERE, env=environment,
                                     creationflags=0x00000008 | 0x00000200, close_fds=True)
            except OSError:
                release_member_lock(round_number, member)
                raise
            print("round %d %-9s started" % (round_number, member))
        return 0
    if mode == "recheck":
        round_number = int(sys.argv[2])
        if round_number < 4:
            print("recheck supports rounds 4 and later", file=sys.stderr)
            return 2
        ok = True
        for member in sys.argv[3:] or list(MEMBERS):
            ok = recheck(round_number, member) and ok
        return 0 if ok else 1
    if mode == "digest":
        digest(int(sys.argv[2]))
        return 0
    rounds = os.path.join(HERE, "rounds")
    if os.path.isdir(rounds):
        directories = [name for name in os.listdir(rounds)
                       if re.fullmatch(r"round[1-9][0-9]*", name) and os.path.isdir(os.path.join(rounds, name))]
        for directory in sorted(directories, key=lambda name: int(name[5:])):
            round_number = int(directory[5:])
            round_path = os.path.join(rounds, directory)
            for name in sorted(os.listdir(round_path)):
                path = os.path.join(round_path, name)
                if name.endswith(".log") and os.path.isfile(path):
                    print("--- round %d %s ---" % (round_number, name[:-4]))
                    print(read(path).strip()[-1200:])
    return 0


if __name__ == "__main__":
    sys.exit(main())
