import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { receiptHtml, receiptText, orderReceipt } from "@/lib/agent/checkout";
import { eventPrep } from "@/lib/proactive";
import { neverClickTargets } from "@/lib/agent/functions";

it("receipt: escapes page text, says simulated, and stays clear of the never-click scan", () => {
  const r = { ...orderReceipt({ items: [{ name: "<img src=x> Oreo", quantity: 2, price: 9.96 }], subtotal: 9.96, total: null }, "https://www.walmart.com/"), ref: "OK-ABC123" };
  expect(r).toMatchObject({ merchant: "walmart.com", total: 9.96 });
  const html = receiptHtml(r);
  expect(html).not.toContain("<img");
  expect(neverClickTargets(`session.execute(type='evaluate_js', code=${JSON.stringify(html)})`)).toEqual([]);
  expect(receiptText(r)).toMatch(/^✅ Order placed: OK-ABC123 · walmart\.com · \$9\.96 .*Simulated payment/);
});

it("event prep: Wednesday of next week, cleaning the Tuesday before", () => {
  for (const today of ["2026-12-13T12:00:00", "2026-12-14T09:00:00", "2026-12-16T18:00:00"]) {
    const p = eventPrep(new Date(today), { name: "Acme Cleaners (via Thumbtack)", price: 240 });
    expect(p.eventDate).toBe(today.startsWith("2026-12-13") ? "2026-12-16" : "2026-12-23");
  }
  const p = eventPrep(new Date("2026-12-14T09:00:00"), { name: "Acme Cleaners (via Thumbtack)", price: 240 });
  expect(p.offer).toContain("Wednesday, Dec 23");
  expect(p.followUps[0]).toContain("Acme Cleaners (via Thumbtack), the cleaner I booked last time, on Tuesday, Dec 22");
});

it("inbound: yes answers an open offer; kitchen texts start the cleaning VM job", async () => {
  vi.resetModules();
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hb-"));
  process.env.PHOTON_MOCK = "1";
  process.env.PRIMITIVE_MOCK = "1";
  const runInVm = vi.fn(async () => {});
  vi.doMock("@/lib/vm", () => ({ runInVm }));
  const { handleInboundText } = await import("@/lib/inbound");
  const { update, read } = await import("@/lib/store");

  expect(await handleInboundText("yes", "photon")).toBe("Nothing is waiting for approval.");
  update((db) => void (db.offer = { kind: "event-prep", eventDate: "2026-12-23" }));
  expect(await handleInboundText("Yes", "photon")).toMatch(/^On it\. Booking both before/);
  expect(read().offer).toBeUndefined();

  expect(await handleInboundText("the kitchen is a mess", "photon")).toMatch(/check the kitchen footage/);
  await vi.waitFor(() => expect(runInVm).toHaveBeenCalledWith("cleaning", []));
});
