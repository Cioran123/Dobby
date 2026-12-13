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

// Pre-filled elements so labelFor never calls Notte; an approved approval put straight into the store.
async function setup(label: string) {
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

  it("refuses Enter when it can't check the page's buttons, without using the approval", async () => {
    const { gate, ctx, used } = await setup("Search");
    expect(await gate(ctx, "B1", "PRESS_ENTER")).toMatchObject({ blocked: true });
    expect(used()).toBeFalsy();
  });

  it("checks a CSS selector against the live page, not a cached label", async () => {
    const { gate, ctx, used } = await setup("Continue");
    ctx.elements.set("#go", { id: "#go", type: "button", label: "Continue" });
    expect(await gate(ctx, "#go", "CLICK")).toMatchObject({ blocked: true }); // page unreadable here → unknown → refused
    expect(used()).toBeFalsy();
  });
});
