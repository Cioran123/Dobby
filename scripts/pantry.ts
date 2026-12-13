// Pantry demo: footage → stock levels → shopping list → restock-pantry chore (Walmart cart, approval, never pays).
//   npm run pantry                       (footage/pantry-restock.mp4)
//   npm run pantry -- path/to/video.mp4
import { detectPantry, shoppingList, listText, pantryStock } from "@/lib/office/pantry";
import { initTracing, observe, flushTraces } from "@/lib/tracing";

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

// Hand off to the chore CLI (approvals, run JSON, exit code): it reads its args from argv.
process.argv = [process.argv[0], "scripts/chore.ts", "restock-pantry", listText(list)];
await import("./chore");
