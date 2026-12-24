# Edge latency benchmark

Local Wrangler `unstable_dev` (Miniflare) on Node v26.13.0. N=500 requests per endpoint, concurrency 10, isolated local D1/KV/DO state. No Cloudflare account or network calls.

## Endpoint latency

| Endpoint | Method | N | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | req/s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| /api/health | GET | 500 | 3.44 | 6.17 | 7.53 | 7.66 | 2742.58 |
| /api/requests | POST | 500 | 108.86 | 214.04 | 274.24 | 314.72 | 78.66 |
| /api/requests | GET | 500 | 19.9 | 30.98 | 48.41 | 61.11 | 474.29 |
| /api/requests/:id | GET | 500 | 15.88 | 24.4 | 26.62 | 30.72 | 607.37 |

## Agent runs (from `agent_runs`)

| Runs | Finished with duration | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | mean (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 500 | 85 | 106 | 115 | 115 | 81.3 |

Run status counts: finished=500. Pending after wait: 0.

## Worker bundle (`wrangler deploy --dry-run`)

| Raw | Gzipped |
| ---: | ---: |
| 294.3 KiB | 60.49 KiB |

## Notes

- `POST /api/requests` returns after the D1 insert and queues the agent run with `waitUntil`, so its latency is the kickoff latency, not the agent run duration.
- Agent run durations are read back from the `agent_runs` table after all background runs finish.
- This is a single-machine local benchmark; absolute numbers will differ on Cloudflare's edge and other hardware.

