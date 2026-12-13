import { describe, expect, it, vi } from "vitest";
import { fixScript, neverClickTargets } from "@/lib/agent/functions";

const sent: string[] = [];
vi.mock("@/lib/adapters/notify", () => ({ notify: async (t: string) => void sent.push(t) }));
vi.mock("@/lib/agent/functions", async (orig) => ({ ...(await orig<object>()), saveFunction: async () => ({ id: "fn_1", version: "v2" }) }));
const results = [
  { status: "failed", error: "Cart check failed: 0 items.", lessons: ["Close the location popup first."] },
  { status: "succeeded", summary: "Cart ready: 3 items, $41.20." },
];
vi.mock("@/lib/agent/run", () => ({ runChore: async () => ({ id: "r", userId: "me", choreId: "restock-pantry", steps: [], startedAt: "", ...results.shift() }) }));

describe("never-click scan of a saved script", () => {
  it("flags clicks on commit buttons, not cart steps", () => {
    const ok = `session.execute(type='click', selector='button[aria-label="Add to cart - Oreo"]')\nsession.execute(type='goto', url='https://www.walmart.com/cart')`;
    expect(neverClickTargets(ok)).toEqual([]);
    expect(neverClickTargets(`session.execute(type='click', selector='button[aria-label="Place order"]')`)).toContain("Place order");
    expect(neverClickTargets(`_ = session.execute(type='click', selector="button[aria-label=\\"Pay\\"]")`)).toContain("Pay");
  });
});

it("fixScript turns exported scrape(code=…) back into evaluate_js", () => {
  expect(fixScript(`        return session.scrape(code='document.write("x")')`)).toBe(`        return session.evaluate_js(code='document.write("x")')`);
  expect(fixScript(`client.Session(proxies=True, profile={"id": "notte-profile-1"}) as session:`)).toBe(`client.Session(proxies=True, viewport_width=1280, viewport_height=800) as session:`);
});

describe("runUntilSuccess", () => {
  it("retries with lessons, then reports the cart and the saved function", async () => {
    const { runUntilSuccess } = await import("@/lib/agent/attempts");
    const res = await runUntilSuccess("restock-pantry", { input: "- 1 × Oreo", maxAttempts: 3 });
    expect(res).toMatchObject({ attempts: 2, fn: { id: "fn_1", version: "v2" } });
    expect(sent).toEqual([
      "On it: Restock the pantry (Walmart). I'll keep trying until it works (max 3 attempts).",
      "Attempt 1 failed: Cart check failed: 0 items. Learned from the trace: Close the location popup first. Retrying.",
      "Cart ready: 3 items, $41.20.",
      "Saved this workflow as a Notte Function (fn_1, version v2). Next time it runs as a fast, deterministic script with no agent spend.",
    ]);
  });
});
