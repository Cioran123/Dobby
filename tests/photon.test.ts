import { describe, expect, it } from "vitest";
import { allowedPhotonMessage, normHandle, type PhotonEvent } from "@/lib/adapters/photon";

const allowed = ["+14155550100"];
const agent = "+16285550199";
const event = (over: Record<string, unknown> = {}, msg: Record<string, unknown> = {}): PhotonEvent => ({
  id: "evt_1",
  type: "message.received",
  ...over,
  data: {
    object: {
      id: "pho_msg_1",
      platform: "imessage",
      status: "received",
      space: { id: "pho_spc_1", kind: "direct", platform: "imessage" },
      sentBy: { id: "pho_usr_human", kind: "human", handle: "+14155550100", platform: "imessage" },
      receivedBy: { id: "pho_usr_agent", kind: "agent", handle: agent, platform: "imessage" },
      content: { type: "text", format: "plain", text: "status" },
      ...msg,
    },
  },
});
const check = (e: PhotonEvent, agentHandle = agent) => allowedPhotonMessage(e, allowed, agentHandle);

describe("Photon inbound allowlist", () => {
  it("accepts a text from an allowed person to the agent", () => expect(check(event())?.id).toBe("pho_msg_1"));
  it("accepts any agent line when no agent handle is set", () => expect(check(event(), "")?.id).toBe("pho_msg_1"));
  it("matches an email sender case-insensitively", () =>
    expect(allowedPhotonMessage(event({}, { sentBy: { id: "u", kind: "human", handle: "Me@Example.com" } }), ["me@example.com"], agent)?.id).toBe("pho_msg_1"));
  it("drops a stranger", () =>
    expect(check(event({}, { sentBy: { id: "u", kind: "human", handle: "+19995550000" } }))).toBeUndefined());
  it("drops everyone when the allowlist is empty", () => expect(allowedPhotonMessage(event(), [], agent)).toBeUndefined());
  it("drops another agent", () =>
    expect(check(event({}, { sentBy: { id: "u", kind: "agent", handle: "+14155550100" } }))).toBeUndefined());
  it("drops a group conversation", () => expect(check(event({}, { space: { id: "s", kind: "group" } }))).toBeUndefined());
  it("drops a message to a different agent line", () =>
    expect(check(event({}, { receivedBy: { id: "a", kind: "agent", handle: "+10000000000" } }))).toBeUndefined());
  it("drops other channels", () => expect(check(event({}, { platform: "sms" }))).toBeUndefined());
  it("drops non-text content", () => expect(check(event({}, { content: { type: "reaction" } }))).toBeUndefined());
  it("drops other event types", () => expect(check(event({ type: "message.delivered" }))).toBeUndefined());
});

describe("Photon handle normalization", () => {
  it("strips phone punctuation", () => expect(normHandle("+1 (415) 555-0100")).toBe("+14155550100"));
  it("lowercases emails", () => expect(normHandle(" Me@Example.com ")).toBe("me@example.com"));
  it("survives non-strings", () => expect(normHandle(undefined)).toBe(""));
});
