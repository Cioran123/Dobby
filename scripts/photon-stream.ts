// Receive Photon messages over its Socket.IO event stream: no public URL, tunnel or webhook needed.
//   npm run photon
// Same rules as the webhook route (app/api/photon/webhook): allowlisted senders only, each message once,
// reply through sendPhoton. Text "restock the pantry" to start the pantry job in a smol VM.
import { io } from "socket.io-client";
import { config } from "@/lib/config";
import { read, update } from "@/lib/store";
import { allowedPhotonMessage, dropPhotonEvent, recordPhotonInbound, seenPhoton, sendPhoton, type PhotonEvent } from "@/lib/adapters/photon";
import { handleInboundText } from "@/lib/inbound";

const { apiKey, projectId } = config.photon;
if (!apiKey || !projectId) {
  console.error("Set PHOTON_API_KEY and PHOTON_PROJECT_ID.");
  process.exit(1);
}

let cursor = read().photonCursor ?? 0; // 0 on first run: new events only
let epoch = 0; // bumped on disconnect/failure to drop queued work; the cursor replays it
let queue = Promise.resolve();

async function handle(evt: PhotonEvent) {
  const deliveryId = evt.id ?? "";
  const msg = allowedPhotonMessage(evt);
  if (seenPhoton([deliveryId, msg?.id ?? ""])) return;
  if (!msg) {
    if (evt.type === "message.received") console.log(`[photon] dropped ${deliveryId}: not an allowed sender/channel`);
    dropPhotonEvent(deliveryId);
    return;
  }
  const text = recordPhotonInbound(msg, deliveryId);
  console.log(`[photon] message ${msg.id} accepted`);
  await sendPhoton(await handleInboundText(text, "photon"), msg);
  console.log(`[photon] replied to ${msg.id}`);
}

const socket = io("https://api.photon.codes", {
  path: `/v1/projects/${projectId}/events/ws`,
  addTrailingSlash: false,
  transports: ["websocket"],
  extraHeaders: { Authorization: `Bearer ${apiKey}` },
  autoConnect: false,
});

socket.on("connect", () => {
  socket.timeout(10_000).emit("subscribe", { startSeq: cursor, apiVersion: "2026-07-01" }, (err: unknown, res: { ok: boolean; apiVersion?: string; error?: { code: string } }) => {
    if (err) return void socket.io.engine.close();
    console.log(res.ok ? `[photon] subscribed (api ${res.apiVersion}, from seq ${cursor}). Text the agent now.` : `[photon] subscribe failed: ${res.error?.code}`);
  });
});
socket.on("connect_error", (e) => console.error(`[photon] connect error: ${e.message}`));
socket.on("disconnect", (why) => {
  epoch++;
  console.log(`[photon] disconnected (${why}), reconnecting`);
});
socket.on("delivery", (evt: PhotonEvent, { seq }: { seq: number }) => {
  const gen = epoch;
  queue = queue
    .then(async () => {
      if (gen !== epoch || seq <= cursor) return; // dropped, or replayed after a reconnect
      await handle(evt);
      update((db) => void (db.photonCursor = seq)); // persist before advancing
      cursor = seq;
    })
    .catch((e) => {
      console.error("[photon] event failed:", e instanceof Error ? e.message : e);
      if (gen === epoch) {
        epoch++;
        socket.io.engine.close(); // reconnect and resume from the saved cursor
      }
    });
});

socket.connect();
