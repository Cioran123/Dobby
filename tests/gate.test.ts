import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hb-"));
  process.env.PHOTON_MOCK = "1";
  process.env.PRIMITIVE_MOCK = "1";
});

// The page is faked: `page(code)` answers each evaluate_js (undefined = the call fails).
// Elements are pre-filled so Notte ids never need an observe; an approved approval goes straight into the store.
async function setup(label: string, page: (code: string) => unknown = () => undefined) {
  vi.doMock("@/lib/notte", () => ({
    notte: () => ({
      sessions: {
        execute: async (_s: string, { code }: { code: string }) => {
          const v = page(code);
          if (v === undefined) throw new Error("no page");
          return { success: true, data: { markdown: JSON.stringify(v) } };
        },
      },
    }),
  }));
  const { gate } = await import("@/lib/agent/tools");
  const { update, read } = await import("@/lib/store");
  update((db) => void db.approvals.push({ id: "apr_1", runId: "r1", action: "x", payee: "X", amountUsd: 1, reason: "", status: "approved", createdAt: new Date().toISOString() }));
  const ctx = { runId: "r1", sessionId: "s1", elements: new Map([["B1", { id: "B1", type: "button", label }]]) };
  return { gate, ctx, used: () => read().approvals[0].used };
}

describe("trust gate", () => {
  it("never clicks Place order, even with an approval, and leaves the approval unused", async () => {
    const { gate, ctx, used } = await setup("Place order");
    expect(await gate(ctx, "B1", "CLICK")).toMatchObject({ blocked: true });
    expect(await gate(ctx, "B1", "PRESS_ENTER")).toMatchObject({ blocked: true });
    expect(used()).toBeFalsy();
  });

  it("lets a sensitive label through with the approval and uses it up", async () => {
    const { gate, ctx, used } = await setup("Continue to checkout");
    expect(await gate(ctx, "B1", "CLICK")).toBeUndefined();
    expect(used()).toBe(true);
    expect(await gate(ctx, "B1", "CLICK")).toMatchObject({ blocked: true });
  });

  it("reads a CSS selector's label from the live page, not the cache", async () => {
    const { gate, ctx, used } = await setup("x", () => "Place order");
    ctx.elements.set("#go", { id: "#go", type: "button", label: "Continue" });
    expect(await gate(ctx, "#go", "CLICK")).toMatchObject({ blocked: true });
    expect(used()).toBeFalsy();
  });

  it("refuses Enter while the page has a place-order button, hidden or not", async () => {
    const { gate, ctx, used } = await setup("Search", () => ["Search", "Place order"]);
    expect(await gate(ctx, "B1", "PRESS_ENTER")).toMatchObject({ blocked: true });
    expect(used()).toBeFalsy();
  });

  it("refuses Enter when it can't read the page's buttons", async () => {
    const { gate, ctx, used } = await setup("Search");
    expect(await gate(ctx, "B1", "PRESS_ENTER")).toMatchObject({ blocked: true });
    expect(used()).toBeFalsy();
  });

  it("allows Enter with an approval when no button on the page commits", async () => {
    const { gate, ctx, used } = await setup("Search", () => ["Search", "Add to cart"]);
    expect(await gate(ctx, "B1", "PRESS_ENTER")).toBeUndefined();
    expect(used()).toBe(true);
  });

  it("in a no-approval chore, refuses sensitive clicks without asking and allows the rest", async () => {
    const { gate, ctx, used } = await setup("Cancel", () => ["Search"]);
    const c = { ...ctx, noApprovals: true };
    expect(await gate(c, "B1", "CLICK")).toMatchObject({ blocked: true });
    c.elements.set("B2", { id: "B2", type: "button", label: "Add to cart" });
    expect(await gate(c, "B2", "CLICK")).toBeUndefined();
    expect(used()).toBeFalsy();
  });
});
