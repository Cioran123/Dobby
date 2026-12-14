// Pantry demo: footage → stock levels → "pantry looks empty, ordering" text → restock-pantry chore, retried until it works
// (Walmart cart, never pays there) → "ok to order?" text, waits for yes → simulated checkout → saved as a Notte Function.
//   npm run pantry                       (footage/pantry-restock.mp4)
//   npm run pantry -- path/to/video.mp4
// OPEN_LIVE=1: also plays the footage full screen, and texts only once it has played, as if watching the camera.
// For the stage, `npm run demo:pantry` starts the Photon listener and this in one go.
// The "yes" reaches this process through the shared store, so `npm run photon` must be running too.
import { spawn } from "node:child_process";
import { detectPantry, shoppingList, listText, pantryStock } from "@/lib/office/pantry";
import { initTracing, observe, flushTraces } from "@/lib/tracing";
import { runUntilSuccess } from "@/lib/agent/attempts";
import { update } from "@/lib/store";
import { config } from "@/lib/config";

// A rehearsal killed mid-wait leaves its approval pending, and then a plain "yes" asks "Which one?". Expire those:
// past the timeout, no live run is still waiting on them.
const stale = Date.now() - config.trust.approvalTimeoutSec * 1000;
update((db) => db.approvals.forEach((a) => a.status === "pending" && Date.parse(a.createdAt) < stale && (a.status = "expired")));

const video = process.argv[2] ?? "footage/pantry-restock.mp4";
initTracing();
// The "CCTV" clip plays full screen for its first 8 s, then closes; the first text and the browser task follow.
// The agent still reads the whole file.
const played = process.env.OPEN_LIVE
  ? new Promise<unknown>((r) => spawn("ffplay", ["-loglevel", "error", "-fs", "-autoexit", "-t", "8", video], { stdio: "ignore" }).on("close", r).on("error", r))
  : Promise.resolve();
const [levels] = await Promise.all([observe({ name: "pantry.detect", type: "tool" }, () => detectPantry(video)), played]);
await flushTraces();

for (const l of levels.filter((l) => l.level !== "full")) console.log(`${l.item}: ${l.level}${l.note ? ` (${l.note})` : ""}`);
const seen = new Set(levels.map((l) => l.item));
const unseen = pantryStock.filter((s) => !seen.has(s.item)).map((s) => s.item);
if (unseen.length) console.log(`Not visible in the footage (not checked): ${unseen.join(", ")}`);
// ponytail: demo cap, 3 products × 1 so the live run stays short; "out" items first. Drop the cap for real restocks.
const out = new Set(levels.filter((l) => l.level === "out").map((l) => l.item));
const list = shoppingList(levels)
  .sort((a, b) => +out.has(b.item) - +out.has(a.item))
  .slice(0, 3)
  .map((r) => ({ ...r, qty: 1 }));
if (!list.length) {
  console.log(unseen.length ? "No shortages among the items that were visible." : "Pantry is stocked.");
  process.exit(0);
}
console.log(`\nShopping list:\n${listText(list)}\n`);

const res = await runUntilSuccess("restock-pantry", {
  input: listText(list),
  intro: `👀 Pantry looks empty, shopping for ${list.map((r) => r.item.replace(/_/g, " ")).join(", ")}…`,
});
await flushTraces();
console.log(JSON.stringify({
  status: res.run.status,
  attempts: res.attempts,
  summary: res.run.summary ?? res.run.error,
  function: res.fn ?? (res.fnError ? { error: res.fnError } : undefined),
  traceIds: [...new Set(res.runs.map((r) => r.traceId).filter(Boolean))],
}, null, 2));
process.exit(res.run.status === "succeeded" ? 0 : 1);
