import { describe, expect, it } from "vitest";
import { decide, type TextModel } from "../src/agent/llm";

const TEXT = "My laptop was stolen on the train this morning";
const answering = (response: unknown): TextModel => ({ run: async () => ({ response }) });
const ask = (AI?: TextModel, timeoutMs?: number) =>
  decide(TEXT, { TRIAGE_MODE: "llm", ...(AI ? { AI } : {}) }, timeoutMs);

describe("model triage", () => {
  it("reads an answer in OpenAI's format", async () => {
    const content = JSON.stringify({ category: "payroll", priority: "p1" });
    const AI: TextModel = { run: async () => ({ choices: [{ message: { content } }] }) };
    const decision = await decide("Something about money", { TRIAGE_MODE: "llm", AI });
    expect(decision).toMatchObject({ source: "llm", category: "payroll", priority: "p1" });
  });

  it("does not call the model in rules mode", async () => {
    const AI: TextModel = {
      run: () => {
        throw new Error("called");
      },
    };
    const decision = await decide(TEXT, { TRIAGE_MODE: "rules", AI });
    expect(decision).toMatchObject({ source: "rules", category: "equipment", priority: "p0" });
    expect(decision.fallbackReason).toBeUndefined();
  });

  it.each([
    ["an object", { category: "access", priority: "p1" }],
    ["a JSON string", '{"category":"access","priority":"p1"}'],
  ])("uses a valid answer given as %s", async (_, response) => {
    expect(await ask(answering(response))).toMatchObject({
      source: "llm",
      category: "access",
      priority: "p1",
    });
  });

  it("asks for JSON and keeps the request apart from the instructions", async () => {
    let sent: Record<string, unknown> = {};
    await ask({
      run: async (_, input) => {
        sent = input;
        return { response: { category: "access", priority: "p1" } };
      },
    });
    expect(sent["response_format"]).toMatchObject({ type: "json_schema" });
    expect(sent["messages"]).toEqual([
      expect.objectContaining({ role: "system" }),
      { role: "user", content: TEXT },
    ]);
  });

  it.each([
    ["an unknown category", { category: "legal", priority: "p1" }, "schema"],
    ["a missing priority", { category: "access" }, "schema"],
    ["text that is not JSON", "Sure! This is access.", "JSON"],
    ["nothing", undefined, "schema"],
  ])("falls back to the rules on %s", async (_, response, reason) => {
    const decision = await ask(answering(response));
    expect(decision).toMatchObject({ source: "rules", category: "equipment", priority: "p0" });
    expect(decision.fallbackReason).toContain(reason);
  });

  it("falls back when the model fails, hangs or is not bound", async () => {
    const failing: TextModel = { run: () => Promise.reject(new Error("JSON Mode couldn't be met")) };
    const hanging: TextModel = { run: () => new Promise(() => {}) };
    expect((await ask(failing)).fallbackReason).toContain("JSON Mode");
    expect((await ask(hanging, 20)).fallbackReason).toContain("within 20 ms");
    expect((await ask()).fallbackReason).toBe("no AI binding");
  });
});
