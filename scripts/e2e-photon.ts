// Rehearse the phone demo without a phone: send a signed fake Photon "restock the pantry" to the running app,
// wait for the VM run to land in the db, print every outgoing Photon message in order.
//   npm run test:e2e-photon [-- --url http://localhost:3000]
// Env (the app must run with the same values):
//   PHOTON_WEBHOOK_SECRET   whsec_<base64>, signs the fake webhook
//   PHOTON_ALLOWED_SENDERS  the first entry is used as the sender
//   APP_URL                 app base URL (or --url); default http://localhost:3000
//   PHOTON_AGENT_HANDLE     optional, used as the agent's handle when set
// The app needs SMOL_API_KEY etc. for the VM. Reads .data/db.json directly, so run it on the app's machine.
import crypto from "node:crypto";
import { config } from "@/lib/config";
import { read } from "@/lib/store";

const i = process.argv.indexOf("--url");
const url = (i > 0 ? process.argv[i + 1] : process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const secret = config.photon.webhookSecret;
const sender = config.photon.allowedSenders[0];
if (!secret || !sender) {
  console.error("Set PHOTON_WEBHOOK_SECRET and PHOTON_ALLOWED_SENDERS (same values as the app).");
  process.exit(2);
}

const n = crypto.randomUUID().slice(0, 8);
const body = JSON.stringify({
  id: `evt_e2e_${n}`,
  type: "message.received",
  data: {
    object: {
      id: `pho_msg_e2e_${n}`,
      platform: "imessage",
      status: "received",
      space: { id: "pho_spc_e2e", kind: "direct", platform: "imessage" },
      sentBy: { id: "pho_usr_e2e_human", kind: "human", handle: sender, platform: "imessage" },
      receivedBy: { id: "pho_usr_e2e_agent", kind: "agent", handle: config.photon.agentHandle || "+10000000000", platform: "imessage" },
      content: { type: "text", format: "plain", text: "restock the pantry" },
    },
  },
});
const msgId = `msg_e2e_${n}`;
const ts = String(Math.floor(Date.now() / 1000));
const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
const sig = crypto.createHmac("sha256", key).update(`${msgId}.${ts}.${body}`).digest("base64");

const before = new Set(read().runs.map((r) => r.id));
const t0 = new Date().toISOString();
const res = await fetch(`${url}/api/photon/webhook`, {
  method: "POST",
  headers: { "content-type": "application/json", "webhook-id": msgId, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` },
  body,
});
console.log(`POST /api/photon/webhook → ${res.status}`);
if (res.status !== 204) process.exit(1);

// Runs from the VM are merged into the db when the job ends.
const deadline = Date.now() + 25 * 60_000;
let run;
while (!(run = read().runs.find((r) => !before.has(r.id) && r.choreId === "restock-pantry" && r.status !== "running" && r.status !== "waiting_approval"))) {
  if (Date.now() > deadline || read().messages.some((m) => m.at >= t0 && /pantry job failed/.test(m.text))) {
    console.error("No finished run: the job failed or timed out.");
    break;
  }
  await new Promise((r) => setTimeout(r, 5000));
}
// The VM may record several attempts; the last one decides.
const runs = read().runs.filter((r) => !before.has(r.id));
const last = runs.at(-1) ?? run;
const out = read().messages.filter((m) => m.channel === "photon" && m.direction === "out" && m.at >= t0).sort((a, b) => a.at.localeCompare(b.at));
console.log(`\nOutgoing Photon messages (${out.length}):`);
for (const m of out) console.log(`--- ${m.at}${m.mocked ? " (mock)" : ""}\n${m.text}`);
console.log(`\nRuns: ${runs.map((r) => `${r.id} ${r.status}`).join(", ") || "none"}\nFinal: ${last?.status ?? "none"}`);
process.exit(last?.status === "succeeded" ? 0 : 1);
