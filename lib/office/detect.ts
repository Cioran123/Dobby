// Frame → per-zone statuses with one multimodal call.
// ponytail: throwaway stand-in for #8 (prompt versions, labels, evals). Swap in #8's detect() when it lands; same shape.
import fs from "node:fs";
import { generateText, Output } from "ai";
import { z } from "zod";
import { model } from "../llm";
import type { ZoneStatus } from "./alerts";

const schema = z.object({
  zones: z.array(
    z.object({
      zone: z.enum(["water_station", "sink", "floor_counter"]),
      status: z.enum(["ok", "low", "empty", "messy", "spill"]),
      note: z.string(),
    }),
  ),
});

const prompt = `This is a frame from a fixed office camera. Judge only the condition of the office, never people.
Report each zone you can see:
- water_station: the water cooler bottle. ok = clearly has water, low = under a quarter, empty = no water left.
- sink: ok = clean, messy = dirty dishes/food/trash in or around it, spill = liquid spilled.
- floor_counter: the counters and floor. ok = clear, messy = crumbs/clutter/trash, spill = liquid spilled.
Leave out zones that are not visible; if this is not an office scene, return no zones. Keep note under 10 words, or empty.`;

export async function detect(framePath: string): Promise<ZoneStatus[]> {
  const { output } = await generateText({
    model: model(),
    output: Output.object({ schema }),
    messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "file", data: fs.readFileSync(framePath), mediaType: "image/jpeg" }] }],
  });
  return output.zones;
}
