// Pantry footage → per-item stock levels (latest frame vs the fully stocked first frame) → shopping list back to par.
// ponytail: throwaway stand-in for #8 (prompt versions, labels, evals). Swap in #8's detector when it lands; same shape.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { generateText, Output } from "ai";
import { z } from "zod";
import { model } from "../llm";

export type Level = "full" | "low" | "out";
export type PantryLevel = { item: string; level: Level; note?: string };

// The office's par list: what the shelf should hold, in store units (boxes/bags/packs/12-packs).
export const pantryStock = [
  { item: "granola_bars", product: "Nature Valley granola bars", target: 2 },
  { item: "lays_chips", product: "Lay's classic potato chips", target: 3 },
  { item: "other_chips", product: "Doritos nacho cheese chips", target: 2 },
  { item: "trail_mix", product: "trail mix snack pouches", target: 2 },
  { item: "cup_noodles", product: "Nissin Cup Noodles 12-pack", target: 1 },
  { item: "oreos", product: "Oreo cookies family size", target: 3 },
  { item: "crackers", product: "Ritz crackers", target: 2 },
  { item: "cereal", product: "Cheerios cereal", target: 1 },
  { item: "coke", product: "Coca-Cola 12-pack cans", target: 2 },
  { item: "sparkling_water", product: "LaCroix sparkling water 12-pack", target: 2 },
  { item: "red_bull", product: "Red Bull 12-pack cans", target: 1 },
  { item: "coffee_pods", product: "Keurig coffee K-cups", target: 1 },
  { item: "paper_cups", product: "paper coffee cups with lids", target: 1 },
];

const items = pantryStock.map((s) => s.item) as [string, ...string[]];
const schema = z.object({
  items: z.array(z.object({ item: z.enum(items), note: z.string(), level: z.enum(["full", "low", "out"]) })),
});

// ponytail: the layout is hand-written for the one pantry we film; generate it from the reference frame when there's a second.
const prompt = `Two stills from a fixed camera on an office pantry shelf and the counter beside it.
Image 1 is the shelf fully stocked. Image 2 is the shelf now. Fully stocked it holds, left to right:
- top shelf: granola_bars (3 tall closed boxes; once opened they become short trays), lays_chips (2 upright Lay's bags, one green and one red, as tall as the blue bag; any green or red bag is lays_chips), other_chips (1 blue bag only), trail_mix (2 pouches)
- middle shelf: cup_noodles (about 6 cups in two stacked rows), oreos (2 stacks of packs), crackers (2 boxes), cereal (1 box)
- bottom shelf: coke (about 12 cans in two rows), sparkling_water (about 12 cans), red_bull (about 10 cans)
- counter: coffee_pods (an open box of pods), paper_cups (a stack of cups)
Compare image 2 with image 1 and rate each item:
- full: about as much as fully stocked
- low: about half or less left. Opened, emptied display trays count as low, not full.
- out: none left. A small flat bag lying down counts as out.
An item whose spot you can see but that has nothing left is out; leave out only items whose spot is hidden. First note what changed in that spot, then rate it.
Judge the shelf only, never people.`;

export async function detectPantry(video: string): Promise<PantryLevel[]> {
  if (!fs.existsSync(video)) throw new Error(`No video at ${video}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-"));
  try {
    const [full, now] = [path.join(dir, "full.jpg"), path.join(dir, "now.jpg")];
    const ff = (...args: string[]) => execFileSync("ffmpeg", ["-loglevel", "error", "-i", video, "-map", "0:v:0", ...args]);
    ff("-frames:v", "1", "-y", full);
    // ponytail: decodes the whole clip and keeps overwriting one file, so the last decodable frame wins. Seek near the end for long videos.
    ff("-update", "1", "-y", now);
    for (const f of [full, now]) if (!fs.existsSync(f)) throw new Error(`ffmpeg wrote no frame from ${video}`);
    const image = (f: string) => ({ type: "file" as const, data: fs.readFileSync(f), mediaType: "image/jpeg" });
    const { output } = await generateText({
      model: model(),
      output: Output.object({ schema }),
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, image(full), image(now)] }],
    });
    return output.items;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const worse: Record<Level, number> = { full: 0, low: 1, out: 2 };

export function shoppingList(levels: PantryLevel[]): { item: string; product: string; qty: number }[] {
  const worst = new Map<string, Level>();
  for (const { item, level } of levels) if (worse[level] > worse[worst.get(item) ?? "full"]) worst.set(item, level);
  return pantryStock.flatMap(({ item, product, target }) => {
    const level = worst.get(item);
    // ponytail: "low" = refill half the par; no item counts from vision. Real reorder quantities come from usage stats later.
    const qty = level === "out" ? target : level === "low" ? Math.ceil(target / 2) : 0;
    return qty ? [{ item, product, qty }] : [];
  });
}

/** Shopping list as chore input: one "- 2 × Oreo cookies family size" line per item. */
export const listText = (list: { product: string; qty: number }[]) => list.map((r) => `- ${r.qty} × ${r.product}`).join("\n");
