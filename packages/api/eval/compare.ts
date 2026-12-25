/**
 * Compares the rules with a language model on three sets of requests (see DATASET.md).
 *
 *   pnpm --filter api compare                       rules only
 *   TRIAGE_MODEL_URL=http://127.0.0.1:8000/v1 \
 *   TRIAGE_MODEL=meta-llama/Llama-3.1-8B-Instruct \
 *   pnpm --filter api compare                       rules and model
 *
 * The URL is any OpenAI-compatible server. For Workers AI, start `pnpm --filter api ai-proxy` and set
 * TRIAGE_PROXY_URL=http://127.0.0.1:8790 instead. REPORT names the files in reports/.
 * The code under test is the same `decide()` the Worker uses.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type RequestCategory, type RequestPriority } from "shared";
import { decide, type TextModel, type TriageDecision } from "../src/agent/llm";

interface Row {
  id: string;
  title: string;
  body: string;
  label_category: RequestCategory;
  label_priority?: RequestPriority;
}

interface Answer extends TriageDecision {
  id: string;
  ms: number;
}

const here = dirname(fileURLToPath(import.meta.url));
const reports = resolve(here, "../../../reports");
const proxy = process.env["TRIAGE_PROXY_URL"];
const url = proxy ?? process.env["TRIAGE_MODEL_URL"];
const name = process.env["REPORT"] ?? "triage";
const model = process.env["TRIAGE_MODEL"] ?? "";
const usage = { requests: 0, promptTokens: 0, completionTokens: 0 };

/** Speaks to an OpenAI-compatible server but looks like the Workers AI binding. */
const remote: TextModel = {
  async run(name, input) {
    if (proxy) {
      const reply = await fetch(proxy, { method: "POST", body: JSON.stringify({ model: name, input }) });
      if (!reply.ok) throw new Error(await reply.text());
      const body = (await reply.json()) as { usage?: Record<string, number> };
      usage.requests += 1;
      usage.promptTokens += body.usage?.["prompt_tokens"] ?? 0;
      usage.completionTokens += body.usage?.["completion_tokens"] ?? 0;
      return body;
    }
    const format = input["response_format"] as { json_schema: unknown };
    const reply = await fetch(`${url}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env["TRIAGE_MODEL_KEY"] ?? "none"}`,
      },
      body: JSON.stringify({
        ...input,
        model: name,
        response_format: {
          type: "json_schema",
          json_schema: { name: "triage", schema: format.json_schema },
        },
      }),
    });
    if (!reply.ok) throw new Error(`model server answered ${reply.status}: ${await reply.text()}`);
    const body = (await reply.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage: { prompt_tokens: number; completion_tokens: number };
    };
    usage.requests += 1;
    usage.promptTokens += body.usage.prompt_tokens;
    usage.completionTokens += body.usage.completion_tokens;
    return { response: body.choices[0]?.message.content };
  },
};

async function answer(rows: Row[], mode: "rules" | "llm"): Promise<Answer[]> {
  const out: Answer[] = [];
  const env = mode === "llm" ? { TRIAGE_MODE: mode, AI: remote, AI_MODEL: model } : {};
  let next = 0;
  const work = async () => {
    for (let i = next++; i < rows.length; i = next++) {
      const row = rows[i] as Row;
      const started = performance.now();
      const decision = await decide(`${row.title}\n${row.body}`.trim(), env);
      out[i] = { id: row.id, ...decision, ms: performance.now() - started };
    }
  };
  // Four at a time, only over the network: a local server is timed one request at a time.
  await Promise.all(Array.from({ length: proxy ? 4 : 1 }, work));
  return out;
}

const round = (value: number, digits = 4) => Number(value.toFixed(digits));

/** Wilson 95% interval for a share. */
function wilson(hits: number, n: number): [number, number] {
  const z = 1.96;
  const p = hits / n;
  const centre = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [round(centre - half), round(centre + half)];
}

function share(hits: number, n: number) {
  return { hits, n, share: round(hits / n), ci95: wilson(hits, n) };
}

/** Two-sided exact McNemar test on the requests that only one side got right. */
function mcnemar(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  let tail = 0;
  let term = 0.5 ** n;
  for (let k = 0; k <= Math.min(onlyA, onlyB); k += 1) {
    tail += term;
    term *= (n - k) / (k + 1);
  }
  return round(Math.min(1, 2 * tail));
}

function score(rows: Row[], answers: Answer[]) {
  const right = rows.map((row, i) => answers[i]?.category === row.label_category);
  const labelled = rows.some((row) => row.label_priority);
  const priority = rows.filter((row, i) => answers[i]?.priority === row.label_priority);
  const p0 = rows.flatMap((row, i) => (row.label_priority === "p0" ? [answers[i]?.priority] : []));
  const times = answers.map((a) => a.ms).sort((a, b) => a - b);
  const at = (q: number) => round(times[Math.ceil(q * times.length) - 1] ?? 0, 1);
  return {
    category: share(right.filter(Boolean).length, rows.length),
    priority: labelled ? share(priority.length, rows.length) : null,
    p0Found: labelled ? `${p0.filter((p) => p === "p0").length}/${p0.length}` : null,
    fallbacks: answers.filter((a) => a.fallbackReason).length,
    fallbackReasons: [...new Set(answers.flatMap((a) => a.fallbackReason ?? []))],
    msP50: at(0.5),
    msP95: at(0.95),
    right,
    wrong: rows.flatMap((row, i) => {
      const got = answers[i];
      return got && got.category !== row.label_category
        ? [{ id: row.id, title: row.title, label: row.label_category, got: got.category }]
        : [];
    }),
  };
}

const report: Record<string, unknown> = { model: url ? model : null };
const lines = ["| Requests | Triage | Category | Priority | p0 found | Fallbacks |", "|---|---|---|---|---|---|"];
const show = (s: ReturnType<typeof share> | null) =>
  s === null
    ? "not labelled"
    : `${s.hits}/${s.n} = ${(100 * s.share).toFixed(1)}% [${s.ci95.map((v) => (100 * v).toFixed(0)).join(", ")}]`;

for (const [set, file] of [
  ["regression", "dataset.json"],
  ["held-out", "heldout.json"],
  ["CLINC150", "clinc150.json"],
] as const) {
  const rows = JSON.parse(readFileSync(resolve(here, file), "utf8")) as Row[];
  const rules = score(rows, await answer(rows, "rules"));
  const llm = url ? score(rows, await answer(rows, "llm")) : null;
  for (const [label, s] of [["rules", rules], ["model", llm]] as const) {
    if (!s) continue;
    lines.push(
      `| ${set} | ${label} | ${show(s.category)} | ${show(s.priority)} | ${s.p0Found ?? "not labelled"} | ${s.fallbacks} |`,
    );
  }
  const onlyRules = rules.right.filter((r, i) => r && llm?.right[i] === false).length;
  const onlyModel = rules.right.filter((r, i) => !r && llm?.right[i] === true).length;
  const strip = ({ right: _, ...rest }: ReturnType<typeof score>) => rest;
  report[set] = {
    rules: strip(rules),
    ...(llm
      ? { model: strip(llm), onlyRules, onlyModel, mcnemarP: mcnemar(onlyRules, onlyModel) }
      : {}),
  };
}
if (url) report["usage"] = usage;

mkdirSync(reports, { recursive: true });
writeFileSync(resolve(reports, `${name}.json`), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(resolve(reports, `${name}.md`), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
