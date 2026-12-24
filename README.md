# EdgeDesk

A help desk for People-Ops requests: a new laptop, a payroll question, access to a tool. Each request is sorted into a
category, given a priority, an owner and a draft answer, and you can watch those steps live. One Cloudflare Worker serves
the React app and the API.

Measured locally with Node 22 or newer in Cloudflare's own runtime (workerd). It has not been deployed yet.

## Triage results

Two ways to sort a request: keyword rules, and Llama 3.1 8B with a JSON answer that is checked. If the answer is invalid or
late, the rules decide. Three test sets ([how they were made](packages/api/eval/DATASET.md)):

- **Regression** (160): written together with the rules. It shows whether a change broke them, not how good they are.
- **Held-out** (72): written and labelled later by a language model that had seen the rules. Most requests avoid the
  obvious keywords, which is hard on the rules.
- **CLINC150** (300): real questions from crowd workers about pay and time off. No priorities.

| Correct | Rules | Llama 3.1 8B |
|---|---:|---:|
| Category, regression set | **98.8%** (158 of 160) | 90.0% (144) |
| Category, held-out | 19.4% (14 of 72) | **83.3%** (60) |
| Category, CLINC150 | 58.3% (175 of 300) | **86.7%** (260) |
| Priority, regression set | **95.0%** (152 of 160) | 63.7% (102) |
| Priority, held-out | 62.5% (45 of 72) | 65.3% (47) |
| Most urgent requests found, both sets | 16 of 23 | 14 of 23 |

The model is far better at requests it hasn't seen, so a deploy uses it, for about $0.09 per 1,000 requests at Workers AI
prices. The rules stay as the fallback and for running locally. Neither is good enough at spotting urgent requests to
work without a person looking.

The model ran on a rented GPU with vLLM, not on Workers AI, where answers may differ. There were no invalid answers in 532
requests ([report](reports/triage.md)).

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

## Speed, on one computer

500 requests per endpoint, 10 at a time, with local storage ([report](reports/bench.md)). This is not Cloudflare's
network, so expect other numbers there.

| | p50 | p95 |
|---|---:|---:|
| Create a request | 109 ms | 214 ms |
| List requests | 20 ms | 31 ms |
| One request | 16 ms | 24 ms |
| Background triage with rules | 85 ms | 106 ms |

`pnpm bench:remote` measures a deployed Worker over the network.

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
pnpm test                      # 68 tests in workerd with real D1, KV and Durable Objects
pnpm test:e2e                  # 6 browser tests
pnpm compare                   # the triage table above
```

To compare a model, point `TRIAGE_MODEL_URL` at any OpenAI-compatible server and set `TRIAGE_MODEL`.

## Deploy

Create a D1 database and a KV namespace, then add the four secrets listed at the top of
[deploy.yml](.github/workflows/deploy.yml). Every push to `main` then migrates the database and deploys. Without the
secrets the deploy is skipped.

## Limitations

- Signing in only takes an email address. Put real sign-in in front before you deploy it anywhere public.
- The deploy has only been checked with a dry run.
- No person has checked the held-out labels, and a language model may agree more easily with labels written by another
  one. CLINC150 has labels from people, but covers only two of the six categories.
- Policy search matches words, not meaning.

## What I learned

- A test set written next to the rules says almost nothing. The rules scored 98.8% on their own set and 19.4% on requests in
  everyday words. Judged by that set alone, I would have picked the worse system.
- A model needs a way to fail. Its answer is checked against a schema, and the rules take over when it is invalid.
- Local speed is not edge speed. The numbers above come from one computer, so I don't call them edge latency.
