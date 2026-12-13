import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

it("restock text starts one VM job and replies at once; a second text while it runs says Already on it", async () => {
  vi.resetModules();
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hb-"));
  process.env.PHOTON_MOCK = "1";
  process.env.PRIMITIVE_MOCK = "1";
  let finish!: () => void;
  const runInVm = vi.fn(() => new Promise<void>((r) => (finish = r)));
  vi.doMock("@/lib/vm", () => ({ runInVm }));
  const { handleInboundText } = await import("@/lib/inbound");

  expect(await handleInboundText("restock the pantry", "photon")).toMatch(/^On it\. Spinning up an isolated VM/);
  expect(await handleInboundText("order snacks", "photon")).toBe("Already on it.");
  await vi.waitFor(() => expect(runInVm).toHaveBeenCalledTimes(1));
  finish();
  await vi.waitFor(async () => expect(await handleInboundText("restock the pantry", "photon")).toMatch(/^On it/));
  await vi.waitFor(() => expect(runInVm).toHaveBeenCalledTimes(2));
});
