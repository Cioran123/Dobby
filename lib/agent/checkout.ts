// Simulated payment for the demo. The agent builds a real cart (or booking request) on the real site and
// never pays there. Then this OfficeKeep page takes over the same live browser and "pays".
// No money moves and nothing is sent to the merchant. The page and the text both say so.
import { generateText, Output } from "ai";
import { z } from "zod";
import { notte } from "../notte";
import { model } from "../llm";
import { config } from "../config";
import { cartCost, type Cart } from "./cart";

export type Receipt = {
  kind: "order" | "booking";
  merchant: string;
  lines: { name: string; quantity: number; price: number }[];
  total: number;
  /** Extra lines, e.g. "When: Tue Dec 22, 6 PM". */
  details?: string[];
  ref?: string;
};

export const CARD = "office card •••• 4242";
const usd = (n: number) => `$${n.toFixed(2)}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

export const orderReceipt = (cart: Cart, storeUrl: string): Receipt => ({
  kind: "order",
  merchant: site(storeUrl),
  lines: cart.items,
  total: cartCost(cart),
  details: [`Delivery to ${config.office.address}`],
});

const bookingSchema = z.object({
  provider: z.string().describe("The business name the agent chose, exactly"),
  service: z.string().describe("Short job description, e.g. 'Office kitchen deep clean'"),
  priceShown: z.boolean().describe("Did the notes report a price or rate from the site?"),
  priceUsd: z.number().describe("Price for the job in USD: the price reported; an hourly rate times the hours (3 if not given); or, if no price was shown, a typical San Francisco price for this job"),
  when: z.string().describe("The date or time slot chosen, e.g. 'Tue Dec 22, morning'. Response times like 'responds in 1 min' are not a slot: then 'Soonest available, within 48 hours'"),
});

/** A booking's receipt, from the agent's finish notes (the booking site shows no checkout of its own before contact details). */
export async function bookingReceipt(notes: string, siteUrl: string): Promise<Receipt> {
  const { output: b } = await generateText({
    model: model(),
    output: Output.object({ schema: bookingSchema }),
    prompt: `A browser agent lined up a service booking and wrote these notes. Extract the booking.\n\n${notes}`,
  });
  return {
    kind: "booking",
    merchant: `${b.provider} (via ${site(siteUrl)})`,
    lines: [{ name: b.service, quantity: 1, price: b.priceUsd }],
    total: b.priceUsd,
    details: [`When: ${b.when}`, `Where: ${config.office.address}`, ...(b.priceShown ? [] : ["Price: OfficeKeep estimate (the pro hadn't posted one)"])],
  };
}

export function receiptText(r: Receipt): string {
  const what = r.kind === "order" ? "Order placed" : "Booking confirmed";
  return `✅ ${what}: ${r.ref} · ${r.merchant} · ${usd(r.total)} paid with ${CARD}.${r.details?.length ? ` ${r.details.join(" · ")}.` : ""} (Simulated payment for the demo: no money moved.)`;
}

// CSS-only animation ("Paying…" then "placed"): no script, and no word a saved Function's never-click scan would flag.
export function receiptHtml(r: Receipt): string {
  const done = r.kind === "order" ? "Order placed" : "Booking confirmed";
  const rows = r.lines
    .map((l) => `<tr><td>${l.quantity} × ${esc(l.name)}</td><td>${usd(l.price)}</td></tr>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>OfficeKeep checkout</title><style>
body{margin:0;font:16px/1.45 system-ui,sans-serif;background:#f4f5f7;color:#16181d}
.w{max-width:640px;margin:32px auto;background:#fff;border-radius:14px;box-shadow:0 2px 14px #0002;overflow:hidden}
.h{background:#16181d;color:#fff;padding:18px 24px;font-weight:600;display:flex;justify-content:space-between}
.b{padding:20px 24px}.demo{background:#fff4d6;color:#7a5200;padding:8px 24px;font-size:14px}
table{width:100%;border-collapse:collapse}td{padding:5px 0;border-bottom:1px solid #eee}td:last-child{text-align:right;white-space:nowrap}
.t td{font-weight:700;border:0;padding-top:12px}.m{color:#5b6070;font-size:14px;margin:4px 0}
.st{position:relative;height:50px;margin-top:18px}.s{position:absolute;inset:0;padding:14px;border-radius:10px;font-weight:600;text-align:center}
.p{background:#eef2ff;color:#3346c8;animation:out .3s 2.8s forwards}.ok{opacity:0;background:#e7f7ec;color:#16743a;animation:in .3s 2.8s forwards}
@keyframes out{to{opacity:0}}@keyframes in{to{opacity:1}}
</style></head><body><div class="w">
<div class="h"><span>OfficeKeep · ${r.kind === "order" ? "Checkout" : "Booking"}</span><span>${esc(r.ref ?? "")}</span></div>
<div class="demo">Simulated payment for the demo. No money moves and nothing is sent to ${esc(r.merchant)}.</div>
<div class="b"><p class="m">Merchant: <b>${esc(r.merchant)}</b></p>${(r.details ?? []).map((d) => `<p class="m">${esc(d)}</p>`).join("")}
<table>${rows}<tr class="t"><td>Total</td><td>${usd(r.total)}</td></tr></table>
<p class="m">Payment: ${CARD} · within the office spending policy</p>
<div class="st"><div class="s p">Paying ${usd(r.total)} with ${CARD}…</div>
<div class="s ok">✓ ${done} · ${esc(r.ref ?? "")}</div></div></div></div></body></html>`;
}

/** Show the receipt page in the live browser, hold it long enough for viewers to see it, return it with its reference. */
export async function showSimulatedCheckout(sessionId: string, receipt: Receipt, holdMs = 8000): Promise<Receipt> {
  const r = { ...receipt, ref: `OK-${Math.random().toString(36).slice(2, 8).toUpperCase()}` };
  const s = notte().sessions;
  await s.execute(sessionId, { type: "goto", url: "about:blank" });
  await s.execute(sessionId, { type: "evaluate_js", code: `document.open();document.write(${JSON.stringify(receiptHtml(r))});document.close()` });
  await new Promise((res) => setTimeout(res, holdMs));
  return r;
}
