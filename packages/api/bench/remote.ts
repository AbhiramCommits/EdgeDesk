/**
 * Measures a deployed EdgeDesk over the network, one request at a time.
 *
 *   BASE_URL=https://edgedesk-api.<subdomain>.workers.dev LABEL=mac pnpm bench:remote
 *
 * Writes reports/bench-remote-<LABEL>.json. It files 20 requests, so expect 20 new rows.
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const base = process.env["BASE_URL"];
if (!base) throw new Error("BASE_URL is not set");
const label = process.env["LABEL"] ?? "local";
if (!/^[\w-]+$/.test(label)) throw new Error("LABEL may only hold letters, digits, - and _");

const login = await fetch(`${base}/api/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "ada.lovelace@edgedesk.test" }),
});
const cookie = login.headers.get("set-cookie")?.split(";")[0];
if (!login.ok || !cookie) throw new Error(`login failed with ${login.status}`);

async function measure(name: string, n: number, path: string, init: RequestInit = {}) {
  const times: number[] = [];
  const colos = new Set<string>();
  // The first request opens the connection and is not counted.
  for (let i = 0; i <= n; i += 1) {
    const started = performance.now();
    const reply = await fetch(`${base}${path}`, {
      ...init,
      headers: { "content-type": "application/json", cookie: cookie ?? "" },
    });
    await reply.arrayBuffer();
    if (!reply.ok) throw new Error(`${name} answered ${reply.status}`);
    if (i > 0) times.push(performance.now() - started);
    const colo = reply.headers.get("cf-ray")?.split("-")[1];
    if (colo) colos.add(colo);
  }
  times.sort((a, b) => a - b);
  const at = (q: number) => Number((times[Math.ceil(q * n) - 1] ?? 0).toFixed(1));
  return { name, n, p50: at(0.5), p95: at(0.95), dataCentres: [...colos] };
}

const results = [
  await measure("GET / (app)", 200, "/"),
  await measure("GET /api/health", 200, "/api/health"),
  await measure("GET /api/requests", 200, "/api/requests?limit=50"),
  await measure("POST /api/requests", 20, "/api/requests", {
    method: "POST",
    body: JSON.stringify({ title: "Benchmark request", body: "Filed by the network benchmark." }),
  }),
];
console.table(results);

const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(
  resolve(here, `../../../reports/bench-remote-${label}.json`),
  `${JSON.stringify({ measuredAt: new Date().toISOString(), results }, null, 2)}\n`,
);
