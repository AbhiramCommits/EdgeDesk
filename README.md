# EdgeDesk

A help desk for People-Ops requests: a new laptop, a payroll question, access to a tool. Each request is sorted into a
category, given a priority, an owner and a draft answer, and you can watch those steps live. One Cloudflare Worker serves
the React app and the API.

Tested live on Cloudflare and locally in its runtime (workerd), with Node 22 or newer. The live copy was deleted after the tests.

## Triage results

Two ways to sort a request: keyword rules, and Llama 3.1 8B on Cloudflare's Workers AI with a JSON answer that is
checked. If the answer is invalid or late, the rules decide. Three test sets ([how they were made](packages/api/eval/DATASET.md)):

- **Regression** (160): written together with the rules. It shows whether a change broke them, not how good they are.
- **Held-out** (72): written and labelled later by a language model that had seen the rules. Most requests avoid the
  obvious keywords, which is hard on the rules.
- **CLINC150** (300): real questions from crowd workers about pay and time off. No priorities.

| Correct | Rules | Llama 3.1 8B |
|---|---:|---:|
| Category, regression set | **98.8%** (158 of 160) | 89.4% (143) |
| Category, held-out | 19.4% (14 of 72) | **77.8%** (56) |
| Category, CLINC150 | 58.3% (175 of 300) | **82.3%** (247) |
| Priority, regression set | **95.0%** (152 of 160) | 61.9% (99) |
| Priority, held-out | 62.5% (45 of 72) | 63.9% (46) |
| Most urgent requests found, both sets | 16 of 23 | 12 of 23 |

The model is far better at requests it hasn't seen, so a deploy uses it. The rules stay as the fallback and for running
locally. Neither is good enough at spotting urgent requests to work without a person looking.

Workers AI gave no invalid answers in 532 requests ([report](reports/triage-workers-ai.md)). The original weights on a rented
GPU with vLLM scored a little higher, for example 83.3% on held-out categories ([report](reports/triage.md)).

## How it works

```
browser -> Worker -> D1               requests, agent steps, audit log
              |----> KV               sessions, 12 hours
              |----> Durable Object   the running triage, streamed to the page
              |----> Workers AI       picks category and priority (deployed only)
```

1. `POST /api/requests` saves the request and answers at once. Triage runs in the background.
2. The agent picks a category and priority, searches the policies, checks stock for equipment, assigns an owner and
   drafts an answer. Every step is saved with its input, output and time.
3. The page follows the steps over server-sent events.
4. Only People-Ops can change or resolve a request. Every change goes into the audit log.

D1 holds what must last. KV holds sessions because they are small and expire. A Durable Object holds one running triage
because its steps have to stay in order while several people watch.

## Speed on Cloudflare

One request at a time from one laptop, all answered by the nearest data centre ([report](reports/bench-remote-cloudflare.json)):

| | p50 | p95 |
|---|---:|---:|
| The page | 28 ms | 48 ms |
| Health check | 23 ms | 29 ms |
| List requests | 59 ms | 76 ms |
| Create a request (20 tries) | 159 ms | 205 ms |

A model answer took 0.2 s (median) and 0.3 s at the 95th percentile. Other regions will be slower, because the database lives in
one place. Local numbers under load are in [reports/bench.md](reports/bench.md).

## What the live test found

- **The model had been switched off.** Cloudflare retired the one I had configured. Every request fell back to the rules, and
  all six browser tests still passed. A deploy now files a request and fails unless the model answers it.
- **With the model on, 5 of the 6 browser tests pass.** It did not rate "my laptop will not boot and I have a customer demo in one
  hour" as critical. The rules do.

## Run it

```bash
corepack enable && pnpm install
pnpm migrate && pnpm seed      # 6 users, 60 requests
pnpm dev:api                   # terminal 1
pnpm dev:web                   # terminal 2, http://localhost:5173
```

Sign in as `ada.lovelace@edgedesk.test` (employee) or `priya.raman@edgedesk.test` (People-Ops). [docs/DEMO.md](docs/DEMO.md)
is a 90-second tour.

```bash
pnpm lint && pnpm typecheck
pnpm test                      # 69 tests in workerd with real D1, KV and Durable Objects
pnpm test:e2e                  # 6 browser tests
pnpm compare                   # the triage table above
```

To compare a model, point `TRIAGE_MODEL_URL` at any OpenAI-compatible server and set `TRIAGE_MODEL`. For Workers AI, see the
top of [compare.ts](packages/api/eval/compare.ts).

## Deploy

Create a D1 database and a KV namespace, then add the four secrets listed at the top of
[deploy.yml](.github/workflows/deploy.yml). Every push to `main` then migrates the database and deploys. Without the
secrets the deploy is skipped.

## Limitations

- Signing in only takes an email address. Put real sign-in in front before you deploy it anywhere public.
- I deployed from the command line. The GitHub workflow has only been checked with a dry run.
- The live test was short, from one place and one user at a time.
- No person has checked the held-out labels, and a language model may agree more easily with labels written by another
  one. CLINC150 has labels from people, but covers only two of the six categories.
- Policy search matches words, not meaning.

## What I learned

- A test set written next to the rules says almost nothing. The rules scored 98.8% on their own set and 19.4% on requests in
  everyday words. Judged by that set alone, I would have picked the worse system.
- A model needs a way to fail. Its answer is checked against a schema, and the rules take over when it is invalid.
- A fallback can hide a failure. Mine worked so well that nothing showed the model was gone, so now a missing model fails the
  deploy.
