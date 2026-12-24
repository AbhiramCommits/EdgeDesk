# Triage test sets

| File | Requests | Written by | What it tells you |
| --- | ---: | --- | --- |
| `dataset.json` | 160 | The author of the rules, with the rules at hand | Whether a change broke the rules. Not how good they are |
| `heldout.json` | 72, 12 per category | A language model that had seen the rules, later and in everyday words | A hard case: most requests avoid the obvious keyword |
| `clinc150.json` | 300 | Crowd workers, from the test split of [CLINC150](https://github.com/clinc/oos-eval) | How real people phrase questions about pay and time off |

`heldout.json` was committed before anything was scored on it, and neither the rules nor the model's prompt were changed
afterwards. The same language model wrote its labels, and no person has checked them.

`clinc150.json` covers two of the six categories and has no priorities. `payday`, `direct_deposit`, `w2`, `rollover_401k`,
`income` and `insurance` count as payroll. `pto_balance`, `pto_request`, `pto_used` and `pto_request_status` count as policy.
The data is by Larson et al., *An Evaluation Dataset for Intent Classification and Out-of-Scope Prediction* (EMNLP 2019),
licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). I selected 10 of its 150 intents and added the category.

## Label rules

Category labels follow the team that must act, not the noun in the request: *processing* a reimbursement is payroll, the
reimbursement *policy* is policy, a new hire's equipment is onboarding, a login or permission failure is access, and
anything without a clear owner is `other`. Priority follows urgency and business impact, not tone.

`pnpm eval` scores the rules on `dataset.json`. `pnpm compare` scores the rules, and a model if one is configured, on all three.
