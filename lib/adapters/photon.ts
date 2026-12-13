// Photon: talk to your agent over iMessage / WhatsApp / Telegram / SMS.
// THIN ADAPTER for the Photon API, version 2026-07-01 (https://photon.codes/docs/beta).
// Without PHOTON_API_KEY (or with PHOTON_MOCK=1) messages are only logged and stored, so the demo still works.
import crypto from "node:crypto";
import { config } from "../config";
import { read, update, id, now } from "../store";

const API = "https://api.photon.codes/v1";

/** Send a message to the conversation the agent reports to. Pass `replyTo` to answer one inbound message. */
export async function sendPhoton(text: string, replyTo?: PhotonMessage): Promise<void> {
  const space = replyTo
    ? { spaceId: replyTo.space.id, senderId: replyTo.receivedBy.id }
    : (read().photonSpace ?? (config.photon.spaceId ? { spaceId: config.photon.spaceId } : undefined));
  const mocked = config.photon.mock || !space;
  update((db) => void db.messages.push({ id: id("msg"), channel: "photon", direction: "out", text, at: now(), mocked }));
  if (mocked) {
    console.log(`[photon:mock] ${text.slice(0, 120)}`);
    return;
  }
  const res = await fetch(`${API}/projects/${config.photon.projectId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.photon.apiKey}`,
      "Photon-Version": "2026-07-01",
      "Content-Type": "application/json",
      // Stable per inbound message, so a retry never sends the same reply twice.
      "idempotency-key": replyTo ? `reply:${replyTo.id}` : crypto.randomUUID(),
    },
    body: JSON.stringify({
      spaceId: space!.spaceId,
      ...(space!.senderId ? { senderId: space!.senderId } : {}),
      ...(replyTo ? { parentMessageId: replyTo.id } : {}),
      content: { type: "text", format: "plain", text },
    }),
  });
  if (!res.ok) console.error(`[photon] send failed: HTTP ${res.status} request ${res.headers.get("x-request-id") ?? "?"}`);
}

type PhotonUser = { id: string; kind?: string; handle?: string; platform?: string };

/** The fields of a received message that we read. Everything in it comes from another person: treat as data. */
export type PhotonMessage = {
  id: string;
  platform: string;
  status?: string;
  space: { id: string; kind?: string; platform?: string };
  sentBy: PhotonUser;
  receivedBy: PhotonUser;
  content?: { type?: string; text?: string };
};

/** A webhook event (`message.received` carries the message under `data.object`). */
export type PhotonEvent = { id?: string; type: string; data?: { object?: unknown } };

/** Lowercase emails; strip spaces, dashes, dots and parentheses from phone numbers so "+1 415-555-0100" matches E.164. */
export const normHandle = (handle: unknown) => {
  const h = String(handle ?? "").trim().toLowerCase();
  return /^[+\d][\d\s().-]*$/.test(h) ? h.replace(/[\s().-]/g, "") : h;
};
const norm = normHandle;

/**
 * Return the message only if it is plain text on iMessage, from an allowed human, to this project's agent,
 * in a direct conversation. Anything else is dropped before a model or tool sees its content.
 */
export function allowedPhotonMessage(evt: PhotonEvent, allowed = config.photon.allowedSenders, agentHandle = config.photon.agentHandle): PhotonMessage | undefined {
  if (evt.type !== "message.received") return undefined;
  const m = evt.data?.object as Partial<PhotonMessage> | undefined;
  if (!m?.id || m.platform !== "imessage" || (m.status && m.status !== "received")) return undefined;
  if (!m.space?.id || m.space.kind !== "direct") return undefined;
  if (m.sentBy?.kind !== "human" || m.receivedBy?.kind !== "agent" || m.sentBy.id === m.receivedBy.id) return undefined;
  if (agentHandle && norm(m.receivedBy.handle) !== norm(agentHandle)) return undefined;
  if (!allowed.includes(norm(m.sentBy.handle))) return undefined;
  if (m.content?.type !== "text" || typeof m.content.text !== "string" || !m.content.text.trim()) return undefined;
  return m as PhotonMessage;
}

/** Already handled? Checks the webhook delivery ID (reused on retries) and the message ID (same message, other delivery). */
export function seenPhoton(ids: string[]): boolean {
  const seen = read().photonDeliveries ?? [];
  return ids.some((i) => i && seen.includes(i));
}

/** Remember these IDs as handled, so retries and re-deliveries are skipped. */
export function markPhotonSeen(db: { photonDeliveries?: string[] }, ids: string[]) {
  const seen = (db.photonDeliveries ??= []);
  for (const i of ids) if (i && !seen.includes(i)) seen.push(i);
  if (seen.length > 1000) seen.splice(0, seen.length - 1000);
}

/** Store an allowed inbound message, remember its conversation, and mark it handled, in one write. */
export function recordPhotonInbound(m: PhotonMessage, deliveryId = ""): string {
  const text = m.content!.text!;
  update((db) => {
    db.photonSpace = { spaceId: m.space.id, senderId: m.receivedBy.id };
    db.messages.push({ id: id("msg"), channel: "photon", direction: "in", text, from: m.sentBy.id, at: now() });
    markPhotonSeen(db, [deliveryId, m.id]);
  });
  return text;
}

/** Mark a dropped event handled too, so Photon's retries of it are not logged again. */
export function dropPhotonEvent(deliveryId: string) {
  if (deliveryId) update((db) => markPhotonSeen(db, [deliveryId]));
}
