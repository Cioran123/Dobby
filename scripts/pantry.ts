// Pantry demo: footage → stock levels → shopping list → restock-pantry chore, retried until it works (Walmart cart, never pays) → saved as a Notte Function.
//   npm run pantry                       (footage/pantry-restock.mp4)
//   npm run pantry -- path/to/video.mp4
import { detectPantry, shoppingList, listText, pantryStock } from "@/lib/office/pantry";
import { initTracing, observe, flushTraces } from "@/lib/tracing";
import { runUntilSuccess } from "@/lib/agent/attempts";

const video = process.argv[2] ?? "footage/pantry-restock.mp4";
initTracing();
const levels = await observe({ name: "pantry.detect", type: "tool" }, () => detectPantry(video));
await flushTraces();

for (const l of levels.filter((l) => l.level !== "full")) console.log(`${l.item}: ${l.level}${l.note ? ` (${l.note})` : ""}`);
const seen = new Set(levels.map((l) => l.item));
const unseen = pantryStock.filter((s) => !seen.has(s.item)).map((s) => s.item);
if (unseen.length) console.log(`Not visible in the footage (not checked): ${unseen.join(", ")}`);
const list = shoppingList(levels);
if (!list.length) {
  console.log(unseen.length ? "No shortages among the items that were visible." : "Pantry is stocked.");
  process.exit(0);
}
console.log(`\nShopping list:\n${listText(list)}\n`);

const res = await runUntilSuccess("restock-pantry", { input: listText(list) });
await flushTraces();
console.log(JSON.stringify({
  status: res.run.status,
  attempts: res.attempts,
  summary: res.run.summary ?? res.run.error,
  function: res.fn ?? (res.fnError ? { error: res.fnError } : undefined),
  traceIds: [...new Set(res.runs.map((r) => r.traceId).filter(Boolean))],
}, null, 2));
process.exit(res.run.status === "succeeded" ? 0 : 1);
