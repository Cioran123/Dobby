// Turn an inbound chat message into an action. Used by the Photon webhook; reuse it for any channel.
import { spawn } from "node:child_process";
import { read } from "./store";
import { decide } from "./trust/approvals";
import { parseApprovalReply } from "./adapters/webhooks";
import { notify } from "./adapters/notify";
import { answerOffer } from "./proactive";

// ponytail: per-process flag; one VM job at a time per server. Move to the db if the app runs on more than one process.
let vmBusy = false;

/** Start a footage job without waiting; its progress reaches the user through notify(). Cleaning runs in a cloud VM.
 *  Pantry runs on this machine: its order waits for a "yes" text, which only reaches this machine's store. */
function startVm(job: "pantry" | "cleaning"): string {
  if (vmBusy) return "Already on it.";
  vmBusy = true;
  const local = () =>
    new Promise<void>((ok, fail) =>
      spawn("npx", ["tsx", "scripts/pantry.ts"], { stdio: "inherit" })
        .on("error", fail)
        .on("exit", (code) => (code ? fail(new Error(`exit ${code}`)) : ok())),
    );
  (job === "pantry" ? local() : import("./vm").then(({ runInVm }) => runInVm(job, [])))
    .catch((e) => {
      console.error(`[vm] ${job} job failed: ${(e as Error).message}`);
      return notify(`The ${job} job failed to start: ${(e as Error).message}`);
    })
    .finally(() => (vmBusy = false));
  return job === "pantry"
    ? "On it. Checking the pantry footage and building the cart. I'll text you before ordering."
    : "On it. Spinning up an isolated VM to check the kitchen footage and find a cleaner if it needs one. I'll text you as I go.";
}

export async function handleInboundText(text: string, by: string): Promise<string> {
  const reply = parseApprovalReply(text);
  if (reply && read().offer && !read().approvals.some((a) => a.status === "pending")) return answerOffer(reply.approve);
  if (reply) {
    const pending = read().approvals.filter((a) => a.status === "pending");
    const target = reply.id ? pending.find((a) => a.id.endsWith(reply.id!)) : pending.length === 1 ? pending[0] : undefined;
    if (!target) return pending.length ? `Which one? ${pending.map((a) => a.id.slice(-6)).join(", ")}` : "Nothing is waiting for approval.";
    const a = decide(target.id, reply.approve, by);
    return a?.status === "approved" ? `Approved. Paying $${a.amountUsd.toFixed(2)} to ${a.payee}.` : "Denied. I won't pay.";
  }
  if (/^status\b/i.test(text.trim())) {
    const r = read().runs.at(-1);
    return r ? `Last run: ${r.choreId}, ${r.status}. ${r.summary ?? ""}` : "No runs yet.";
  }
  if (/\b(restock|pantry|snacks?|groceries|grocery)\b/i.test(text)) return startVm("pantry");
  if (/\b(clean|cleaning|cleaner|dirty|messy|mess|kitchen)\b/i.test(text)) return startVm("cleaning");
  return 'I can: "restock the pantry", "check the kitchen" (and book a cleaner), or "status".';
}
