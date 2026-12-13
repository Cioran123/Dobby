import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LIST_FIELDS } from "@/lib/agent/tools";

describe("form field scanner", () => {
  // It runs inside the remote browser via evaluate_js, so a typo only shows up at runtime. Parse it here.
  it("is valid JavaScript", () => expect(() => new Function(`return ${LIST_FIELDS}`)).not.toThrow());
});

describe("tool calls on one session", () => {
  it("run one at a time, and a failure doesn't block the next", async () => {
    process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hb-"));
    const { step } = await import("@/lib/agent/tools");
    const ctx = { runId: "none", sessionId: "s1", elements: new Map() };
    const order: string[] = [];
    const slow = step(ctx, "t", async (x: string) => {
      order.push(`start ${x}`);
      await new Promise((r) => setTimeout(r, 10));
      order.push(`end ${x}`);
      if (x === "a") throw new Error("boom");
      return x;
    });
    const [a, b] = await Promise.all([slow("a"), slow("b")]);
    expect(order).toEqual(["start a", "end a", "start b", "end b"]);
    expect(a).toEqual({ error: "boom" });
    expect(b).toBe("b");
  });
});
