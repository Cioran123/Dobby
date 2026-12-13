// Photon inbound: "pay the electric bill", "yes 3fa9c1", "status".
// Verify, drop anything not from an allowed sender, skip retries we already took, answer 204 at once,
// and reply after the response (Photon retries slow answers, which would reply twice).
import { after } from "next/server";
import { config } from "@/lib/config";
import { verifyStandardWebhook } from "@/lib/adapters/webhooks";
import { allowedPhotonMessage, firstDelivery, recordPhotonInbound, sendPhoton, type PhotonEvent } from "@/lib/adapters/photon";
import { handleInboundText } from "@/lib/inbound";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const raw = await req.text();
  if (!config.photon.mock && !verifyStandardWebhook(config.photon.webhookSecret, req.headers, raw))
    return new Response("bad signature", { status: 401 });
  let evt: PhotonEvent;
  try {
    evt = JSON.parse(raw) as PhotonEvent;
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const deliveryId = req.headers.get("webhook-id") ?? evt.id ?? "";
  if (deliveryId && !firstDelivery(deliveryId)) return new Response(null, { status: 204 });

  const msg = allowedPhotonMessage(evt);
  if (!msg) {
    if (evt.type === "message.received") console.log(`[photon] dropped event ${deliveryId}: not an allowed sender/channel`);
    return new Response(null, { status: 204 });
  }
  const text = recordPhotonInbound(msg);
  console.log(`[photon] message ${msg.id} accepted`);
  after(async () => {
    try {
      await sendPhoton(await handleInboundText(text, "photon"), msg);
      console.log(`[photon] replied to ${msg.id}`);
    } catch (e) {
      console.error(`[photon] reply to ${msg.id} failed: ${(e as Error).message}`);
    }
  });
  return new Response(null, { status: 204 });
}
