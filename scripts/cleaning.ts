// Cleaning demo: kitchen footage → is it dirty? → find an office cleaner in SF on Thumbtack, retried until it works
// (never contacts the pro; OfficeKeep's simulated booking "pays") → saved as a Notte Function.
//   npm run cleaning                       (footage/cleaning.mp4)
//   npm run cleaning -- path/to/video.mp4
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detect } from "@/lib/office/detect";
import { alertsFor } from "@/lib/office/alerts";
import { notify } from "@/lib/adapters/notify";
import { initTracing, observe, flushTraces } from "@/lib/tracing";
import { runUntilSuccess } from "@/lib/agent/attempts";

const video = process.argv[2] ?? "footage/cleaning.mp4";
if (!fs.existsSync(video)) throw new Error(`No video at ${video}`);
const frame = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kitchen-")), "now.jpg");
// The kitchen as it is now: the clip's last decodable frame.
execFileSync("ffmpeg", ["-loglevel", "error", "-i", video, "-map", "0:v:0", "-update", "1", "-y", frame]);

initTracing();
const statuses = await observe({ name: "kitchen.detect", type: "tool" }, detect, frame);
fs.rmSync(path.dirname(frame), { recursive: true, force: true });
console.log(statuses.map((s) => `${s.zone}: ${s.status}${s.note ? ` (${s.note})` : ""}`).join("\n") || "(nothing visible)");
const { messages } = alertsFor(statuses.filter((s) => s.zone !== "water_station"), {});
if (!messages.length) {
  console.log("Kitchen looks clean.");
  await flushTraces();
  process.exit(0);
}
await notify(`🧽 I checked the kitchen footage. ${messages.join(" ")} Finding an office cleaner in San Francisco.`);

const res = await runUntilSuccess("book-cleaning", { input: messages.join("\n") });
await flushTraces();
console.log(JSON.stringify({
  status: res.run.status,
  attempts: res.attempts,
  summary: res.run.summary ?? res.run.error,
  function: res.fn ?? (res.fnError ? { error: res.fnError } : undefined),
  traceIds: [...new Set(res.runs.map((r) => r.traceId).filter(Boolean))],
}, null, 2));
process.exit(res.run.status === "succeeded" ? 0 : 1);
