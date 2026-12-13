// Run a job in a smol cloud microVM (keys stay on this machine; see lib/vm.ts).
//   npm run vm -- pantry [video.mp4]
//   npm run vm -- cleaning [video.mp4]
import { runInVm } from "@/lib/vm";

const [job, ...args] = process.argv.slice(2);
if (job !== "pantry" && job !== "cleaning") {
  console.error("usage: npm run vm -- pantry|cleaning [video.mp4]");
  process.exit(2);
}
const res = await runInVm(job, args);
console.log(`\n[vm] exit ${res.exitCode}; merged ${res.runs.length} run(s): ${res.runs.map((r) => `${r.id} ${r.status}`).join(", ") || "none"}`);
process.exit(res.exitCode);
