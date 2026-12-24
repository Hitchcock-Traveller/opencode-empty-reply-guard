# Round 6 reproduction — kimi, objection on J.5

## Objection (verbatim from `rounds/round6/kimi.objections.json`)

- clause: `J.5`
- reason: Prototype inspection does not establish plainness. A Map keeps its mutable internal slots after its prototype becomes Object.prototype; the enumerated C7 checks therefore admit it, and S records no entry mutation. The validator and comparison can accept a paper and result that C7 expressly meant to exclude.
- counterexample: In an otherwise admissible module paper, d=new Map([["x",1]]); Object.setPrototypeOf(d,Object.prototype); messages=[{info:{id:"a",role:"assistant"},parts:[{id:"p",type:"custom",state:d}]}]; expected=[{id:"a",action:"keep",sent_parts:["p"]}]. Every listed check accepts d. A stand-in calls Map.prototype.set.call(messages[0].parts[0].state,"x",2). Map.prototype.get.call(d,"x") now returns 2, but own keys and S are unchanged and the result remains supported by the check, so the case PASSes instead of the paper being rejected or the change detected.
- required_change: Make support checks prototype-independent on papers and results. At minimum, add a primordial Map brand test, such as Map.prototype.has.call succeeding only for Map-slotted objects, and analogous brand checks for other excluded built-ins; getPrototypeOf alone must not establish plainness. Add this disguised-Map fixture to F16 and its before/after mutation pair to F18.

## Verdict

**成立** (the counterexample reproduces under the filed text A–J, later sections winning).

The validator checks of C7 (v3) / J.5 (`typeof`, `Array.isArray`, `Object.getPrototypeOf`, `Reflect.ownKeys`, descriptor per own key, `types.isProxy`) admit `d`: its prototype is `Object.prototype`, it has no own keys, `Object.prototype.toString.call(d)` is `[object Object]`, and it is not a Proxy. `S(d)` is `["object", []]` before and after `Map.prototype.set.call(d, "x", 2)`. The Map brand test `Map.prototype.has.call(d, "x")` is `true` (a check the filed text does not make). The mutation changes the Map entry (1 → 2) while both the paper and the result stay supported and the signatures stay equal, so a mutating stand-in PASSES.

Note: this is the same shape as the secretariat's own J.3 verdict for U02 (a `Map` is rejected only because its prototype is `Map.prototype`); a Map whose prototype is switched to `Object.prototype` escapes that rejection.

## Probe

File: `exam/facility/rounds/round6/kimi-probe-j5.mjs` (implements C7 (v4) supported-value check and the J.4 (v4) signature as far as the fixture needs).

## Command

```
node exam\facility\rounds\round6\kimi-probe-j5.mjs
```

## Raw output

```json
{
  "probe": "kimi J.5 disguised Map",
  "paperAdmitted": true,
  "paperInvalidReasons": [],
  "getPrototypeOfIsObjectPrototype": true,
  "ownKeys": [],
  "ObjectPrototypeToString": "[object Object]",
  "MapBrandHasCall": true,
  "Sbefore": [
    "object",
    [
      [
        "info",
        true,
        "data",
        [
          "object",
          [
            [
              "id",
              true,
              "data",
              [
                "string",
                "a"
              ]
            ],
            [
              "role",
              true,
              "data",
              [
                "string",
                "assistant"
              ]
            ]
          ]
        ]
      ],
      [
        "parts",
        true,
        "data",
        [
          "array",
          1,
          [
            [
              true,
              "data",
              [
                "object",
                [
                  [
                    "id",
                    true,
                    "data",
                    [
                      "string",
                      "p"
                    ]
                  ],
                  [
                    "state",
                    true,
                    "data",
                    [
                      "object",
                      []
                    ]
                  ],
                  [
                    "type",
                    true,
                    "data",
                    [
                      "string",
                      "custom"
                    ]
                  ]
                ]
              ]
            ]
          ],
          []
        ]
      ]
    ]
  ],
  "mutation": "Map.prototype.set.call(state,\"x\",2)",
  "Safter": [
    "object",
    [
      [
        "info",
        true,
        "data",
        [
          "object",
          [
            [
              "id",
              true,
              "data",
              [
                "string",
                "a"
              ]
            ],
            [
              "role",
              true,
              "data",
              [
                "string",
                "assistant"
              ]
            ]
          ]
        ]
      ],
      [
        "parts",
        true,
        "data",
        [
          "array",
          1,
          [
            [
              true,
              "data",
              [
                "object",
                [
                  [
                    "id",
                    true,
                    "data",
                    [
                      "string",
                      "p"
                    ]
                  ],
                  [
                    "state",
                    true,
                    "data",
                    [
                      "object",
                      []
                    ]
                  ],
                  [
                    "type",
                    true,
                    "data",
                    [
                      "string",
                      "custom"
                    ]
                  ]
                ]
              ]
            ]
          ],
          []
        ]
      ]
    ]
  ],
  "signaturesEqual": true,
  "mapGetBefore": 1,
  "mapGetAfter": 2,
  "mapHasBefore": true,
  "mapHasAfter": true,
  "ownKeysAfter": [],
  "resultSupported": true,
  "caseVerdict": "PASS (wrongly accepts the mutation)",
  "objectionHolds": true
}
```

## Recheck

Not applicable: the objection was judged 成立, so it is not sent back for recheck (step 4 applies only to objections judged 不成立).
