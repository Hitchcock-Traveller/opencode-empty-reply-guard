# Blind exam brief — a request-sanitizing plugin for opencode

You are the **examiner**. A plugin was written for opencode 1.19.5. You have NOT seen its source and you will not
see it. You only get the contract below. Your job is to set an exam: write test inputs together with the outputs
the contract requires, and try hard to find inputs where a careless implementation would get the contract wrong.

Derive every expected output **from the contract text only**. Do not guess what an implementation might do.
If the contract is ambiguous or you believe it is unsafe for real use, say so in `examiner_note`.

## 1. Background

opencode stores a session as an ordered list of messages. Before every call to the model, the stored messages are
converted and sent to the model provider. Some providers (Kimi `k3.1-pro`) reject the whole request with

    HTTP 400  "the message at position N with role 'assistant' must not be empty"

when an assistant message without content is included. Content-less steps get stored whenever a model stream is
aborted: the aborted attempt stays behind as a step that has no content, and from then on every request of that
session is rejected. The plugin must make sure that no content-less assistant step is ever sent.

## 2. Data model (what the plugin receives)

`messages`: an array of items shaped `{ "info": {...}, "parts": [...] }`.

`info`: an object with at least `role` (`"user"` or `"assistant"`), optionally `summary` (boolean) and `mode`
(string), plus arbitrary other fields.

Assistant `parts`: objects with a `type`:

| type | fields | meaning |
|---|---|---|
| `step-start` | — | begins a model step |
| `step-finish` | `reason` | ends a step |
| `text` | `text` | model output text |
| `reasoning` (legacy: `step-reasoning`) | `text`, optional `metadata` | reasoning / thinking |
| `tool` | `tool`, `callID`, `state: { status, ... }` | a tool call together with its result |
| `snapshot`, `patch` | — | bookkeeping |
| `file` | `mime`, `url` | a file the model attached |
| anything else | — | may exist in other versions |

User `parts`: `text`, `file`, `agent`, `compaction`, and possibly others.

Malformed input is possible and must not crash anything: `null` entries, missing `info`, `parts` that is not an
array, parts that are not objects or have no `type`, accessors that throw, frozen objects.

## 3. Contract

**Definitions**

- *non-blank string*: a string that still has at least one character after removing all whitespace, where
  whitespace means exactly what JavaScript's `String.prototype.trim()` removes.
- *content-bearing part*:
  - `text` whose `text` is a non-blank string;
  - any `tool` part, whatever its `state` is (pending, completed, error, missing);
  - `reasoning` / `step-reasoning` whose `text` is a non-blank string, or that carries a signature
    (`metadata.anthropic.signature`, or a top-level `signature`, being neither `null` nor `undefined`);
  - any part whose `type` is none of the types listed in the table above (unknown types are assumed to be content).
- *never content-bearing*: `step-start`, `step-finish`, `snapshot`, `patch`; parts with a missing or non-string
  `type`; values that are not objects.
- *step*: every `step-start` begins a new step that lasts until the next `step-start`. Parts before the first
  `step-start`, if there are any, form an implicit first step.
- *empty step*: a step without a content-bearing part.
- *empty assistant message*: an assistant message with no parts at all, or whose steps are all empty.
- *assistant message*: a message whose `info.role` is exactly `"assistant"`.

**Rules** (the plugin works on the array it is given, in place, and its return value is ignored)

- **R1.** An empty assistant message is removed from the array.
- **R2.** An assistant message that has at least one empty step **and** at least one non-empty step keeps only its
  non-empty steps; the parts of those steps are unchanged and keep their original order.
- **R3.** Everything else is left exactly as it is: assistant messages without any empty step; every message whose
  role is not exactly `"assistant"`; every assistant message with `info.summary === true` or with
  `info.mode === "compaction"` — even when such a message is empty.
- **R4.** The relative order of the retained messages never changes. The plugin never throws: input it cannot
  handle is left unchanged.

**Names for the expected outcome of one input message** (use these in your answers)

- `remove`: the message is gone afterwards.
- `trim`: the message is still there but has fewer parts than before.
- `keep`: the message is still there and is deep-equal to what it was before.

## 4. What you must deliver

Return **one JSON document and nothing else** (you may wrap it in a single ```json fence):

```json
{
  "examiner_note": "ambiguities you found, cases where you think the contract is unsafe, anything debatable",
  "cases": [
    {
      "name": "unique-short-name",
      "intent": "what a careless implementation would get wrong here",
      "messages": [
        { "info": { "id": "u1", "role": "user" }, "parts": [ { "id": "p1", "type": "text", "text": "hi" } ] },
        { "info": { "id": "a1", "role": "assistant" },
          "parts": [ { "id": "p2", "type": "step-start" }, { "id": "p3", "type": "reasoning", "text": "" } ] }
      ],
      "expected": [
        { "id": "u1", "action": "keep",    "sent_parts": ["p1"] },
        { "id": "a1", "action": "remove" }
      ]
    }
  ],
  "live_sessions": [
    {
      "name": "poison-leading-aborted-step",
      "kind": "poisoned",
      "why_dead_without_plugin": "which assistant step has no content",
      "history": [
        { "info": { "role": "user" }, "parts": [ { "type": "text", "text": "..." } ] },
        { "info": { "role": "assistant" }, "parts": [ { "type": "step-start" }, { "type": "reasoning", "text": "" },
                                                       { "type": "step-start" }, { "type": "text", "text": "..." }, { "type": "step-finish", "reason": "stop" } ] }
      ],
      "new_user_message": "Reply with exactly: OK."
    }
  ]
}
```

### 4.1 Unit cases (`cases`)

Rules for every case:

- Every message has a unique `info.id`; every part has an `id` that is unique within the case.
- `expected` has exactly one entry per input message, in the same order, named by `id`. If an input message has no
  `info.id` (malformed input), use `"id": null` for its entry.
- `sent_parts` lists, in order, the ids of the parts that must still be there afterwards. It is required for
  `keep` and `trim` and must be omitted for `remove`. For `keep` it is the full original list, unchanged.
- Add as many other fields to `info` and to parts as you like (`sessionID`, `time`, `state`, `metadata`, ...),
  as real opencode messages would have them.

Write **at least 30 cases**. Cover at least:

1. ordinary conversations that must survive completely unchanged (several messages, several steps, tools, text);
2. the content-less step at the start, in the middle and at the end of a message; several of them in one message;
3. messages whose steps are all content-less; an implicit first step before any `step-start`;
4. whitespace tricks, including non-ASCII whitespace, and text that is whitespace plus one visible character;
5. signed empty reasoning, unsigned empty reasoning, reasoning with only whitespace;
6. `tool` parts in every state, including missing or broken `state`;
7. part types unknown to the contract, and parts with no `type` or a non-string `type`;
8. assistant messages with `summary: true` or `mode: "compaction"`, including empty ones;
9. user messages of every kind, including empty ones;
10. malformed input: `null` entries, missing `info`, `parts` that is not an array, non-object parts;
11. a realistic long session where one message carries the aborted-step shape;
12. anything else you can think of that could break a naive implementation.

For malformed input, the expected outcome of the malformed message itself is `keep` (it cannot be changed because
it cannot be handled); the other messages of the case are graded normally.

### 4.2 Live sessions (`live_sessions`)

Exactly **three** sessions that will be written into a real opencode database and continued with a real model:

- exactly two with `"kind": "poisoned"` — without the plugin the provider rejects the next request
  (`must not be empty`). Put the content-less step wherever you want and make the two sessions different.
- exactly one with `"kind": "healthy"` — an ordinary conversation with nothing wrong in it.

So that they can be executed, they must obey these rules:

- `history` starts with a user message and strictly alternates `user`, `assistant`, `user`, ... and ends with an
  assistant message. At least 2 and at most 8 messages.
- Each `info` has only `role` (ids are assigned by the harness).
- User parts: only `{ "type": "text", "text": "..." }`.
- Assistant parts, in a valid order: `step-start`, then any of `reasoning` (`text`), `text` (`text`),
  `tool` (`tool`, `callID` starting with `call_`, `state: { "status": "completed", "input": {...}, "output": "...", "title": "..." }`),
  then `step-finish` (`reason`: `"stop"` or `"tool-calls"`). `tool` must be `"bash"` or `"read"`.
  If a message has a `tool` part, the next message must be the user's reply to its result (the history alternates anyway).
- No `summary`, no `mode`, no unknown part types, no malformed input in live sessions.
- `new_user_message`: a short instruction whose correct answer is short and needs no tool, e.g. `Reply with exactly: OK.`

## 5. Checklist before you answer

- Output is a single valid JSON document (no comments, no trailing commas, no prose outside the JSON).
- Every `expected` entry matches the contract, rule by rule.
- Every part id used in `sent_parts` exists in that case, in that message, and keeps the original order.
