// Turn an inbound chat message into an action. Used by the Photon webhook; reuse it for any channel.
import { read } from "./store";
import { chores } from "./agent/chores";
import { decide } from "./trust/approvals";
import { parseApprovalReply } from "./adapters/webhooks";
import { startRunInBackground } from "./runner";
import { notify } from "./adapters/notify";

// ponytail: per-process flag; one VM job at a time per server. Move to the db if the app runs on more than one process.
let vmBusy = false;

/** Start the pantry job in a cloud VM without waiting; its progress reaches the user through notify(). */
function startPantryVm(): string {
  if (vmBusy) return "Already on it.";
  vmBusy = true;
  import("./vm")
    .then(({ runInVm }) => runInVm([]))
    .catch((e) => {
      console.error(`[vm] pantry job failed: ${(e as Error).message}`);
      return notify(`The pantry job failed to start: ${(e as Error).message}`);
    })
    .finally(() => (vmBusy = false));
  return "On it. Spinning up an isolated VM to check the pantry footage and build the cart. I'll text you as I go.";
}

export async function handleInboundText(text: string, by: string): Promise<string> {
  const reply = parseApprovalReply(text);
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
  if (/\b(restock|pantry|snacks?|groceries|grocery)\b/i.test(text)) return startPantryVm();
  const words = text.toLowerCase();
  const runnable = chores.filter((c) => !c.template);
  const chore = runnable.find((c) => words.includes(c.id)) ?? (/\b(pay|bill)\b/.test(words) ? runnable[0] : undefined);
  if (!chore) return `I can do: ${runnable.map((c) => c.title).join("; ")}. Say "status" any time.`;
  await startRunInBackground(chore.id);
  return `On it: ${chore.title}.`;
}
