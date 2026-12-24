# Round 6 reproduction — deepseek, objection on J.6.11

## Objection (verbatim from `rounds/round6/deepseek.objections.json`)

- clause: `J.6.11`
- reason: An unstable accessor passes validation and can fail a correct plugin; the Limit is a rule with no enforcement.
- counterexample: Module case with a kept part p={id:"p",type:"custom",n:1,get x(){return this.n++}} and expected keep with sent_parts:["p"]. Before the hook the signature records x=1; a correct no-op plugin leaves the part unchanged; after the hook the signature reads x=2, so the correct plugin FAILS.
- required_change: Before grading, read every accessor twice and compare the value signature or thrown name/message; if the two reads differ, make the paper INVALID. Keep the residual Limit only after that check.

## Verdict

**成立** (the counterexample reproduces under the filed text A–J, later sections winning).

C7 (v4) / J.5 supports an accessor that has a getter whose returned value is supported; J.6.11 records that no validator reads an accessor twice. The probe validates the paper (which reads `x` once), records `S` of the message before the hook, runs a correct no-op plugin, records `S` after the hook, and runs the supported-value check on the result. The paper and the result are both admitted, the part is unchanged, and the two signatures differ (`x` reads 2 before and 4 after, `n` reads 2 before and 4 after — the exact numbers depend on the reads done by the validator and each signature; the objection's simpler order gives 1 and 2). The no-op plugin therefore FAILS although it changed nothing.

## Probe

File: `exam/facility/rounds/round6/deepseek-probe-j6-11.mjs` (implements C7 (v4) supported-value check and the J.4 (v4) signature as far as the fixture needs).

## Command

```
node exam\facility\rounds\round6\deepseek-probe-j6-11.mjs
```

## Raw output

```json
{
  "probe": "deepseek J.6.11 unstable accessor",
  "paperAdmitted": true,
  "paperInvalidReasons": [],
  "getterReadsInOrder": [
    1,
    2,
    3,
    4
  ],
  "nAfterValidation": 2,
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
                    "n",
                    true,
                    "data",
                    [
                      "number",
                      "2"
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
                  ],
                  [
                    "x",
                    true,
                    "accessor:get",
                    [
                      "number",
                      "2"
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
  "nAfterRecord": 3,
  "noOpPluginRan": true,
  "retainedPartUnchanged": true,
  "nAfterPlugin": 3,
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
                    "n",
                    true,
                    "data",
                    [
                      "number",
                      "4"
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
                  ],
                  [
                    "x",
                    true,
                    "accessor:get",
                    [
                      "number",
                      "4"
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
  "nAfterResult": 5,
  "xReadBefore": [
    "number",
    "2"
  ],
  "xReadAfter": [
    "number",
    "4"
  ],
  "resultSupported": true,
  "signaturesEqual": false,
  "caseVerdictForCorrectNoOpPlugin": "FAIL",
  "objectionHolds": true
}
```

## Recheck

Not applicable: the objection was judged 成立, so it is not sent back for recheck (step 4 applies only to objections judged 不成立).
