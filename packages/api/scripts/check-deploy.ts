/**
 * Files one request on a deployed EdgeDesk and fails unless the language model triaged it.
 * Without this, a retired model goes unnoticed: the rules answer instead and everything looks fine.
 *
 *   BASE_URL=https://edgedesk-api.<subdomain>.workers.dev pnpm --filter api check-deploy
 */
const base = process.env["BASE_URL"];
if (!base) throw new Error("BASE_URL is not set");

async function call(path: string, cookie = "", body?: unknown): Promise<Response> {
  const reply = await fetch(`${base}${path}`, {
    headers: { "content-type": "application/json", cookie },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (!reply.ok) throw new Error(`${path} answered ${reply.status}: ${await reply.text()}`);
  return reply;
}

interface Detail {
  latestRun: { status: string; durationMs: number } | null;
  steps: Array<{ toolName: string | null; output: { source?: string; fallbackReason?: string } }>;
}

const login = await call("/api/auth/login", "", { email: "ada.lovelace@edgedesk.test" });
const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
const filed = (await (
  await call("/api/requests", cookie, {
    title: "Deploy check",
    body: "The screen of my work phone is cracked and I need a replacement.",
  })
).json()) as { request: { id: string } };

let detail: Detail | undefined;
for (let i = 0; i < 20 && detail?.latestRun?.status !== "finished"; i += 1) {
  await new Promise((done) => setTimeout(done, 1000));
  detail = (await (await call(`/api/requests/${filed.request.id}`, cookie)).json()) as Detail;
}
const triage = detail?.steps.find((step) => step.toolName === "classify_request")?.output;
if (detail?.latestRun?.status !== "finished") throw new Error("the triage did not finish in 20 s");
if (triage?.source !== "llm") {
  throw new Error(`the rules decided, not the model: ${triage?.fallbackReason ?? "no reason given"}`);
}
console.log(`ok, the model triaged a request in ${detail.latestRun.durationMs} ms`);

export {};
