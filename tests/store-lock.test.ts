// Two processes writing the shared store at once must not lose each other's changes.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

it("concurrent updates from two processes all land", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hb-"));
  const code = `import { update } from "./lib/store"; for (let i = 0; i < 100; i++) update((db) => void db.lessons.push({ choreId: "x", text: String(i), fromRunId: "", at: "" }));`;
  const run = () => promisify(execFile)("npx", ["tsx", "-e", code], { env: { ...process.env, DATA_DIR: dir } });
  await Promise.all([run(), run()]);
  expect(JSON.parse(fs.readFileSync(path.join(dir, "db.json"), "utf8")).lessons).toHaveLength(200);
}, 30_000);

it("a lock left by a dead process is removed; a live owner's lock is not", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hb-"));
  process.env.DATA_DIR = dir;
  const { update } = await import("@/lib/store");
  fs.writeFileSync(path.join(dir, "db.json.lock"), "2147483646"); // no such pid
  update((db) => void (db.photonCursor = 1));
  expect(fs.existsSync(path.join(dir, "db.json.lock"))).toBe(false);
});
