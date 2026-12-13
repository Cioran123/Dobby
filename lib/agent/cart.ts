// Ground truth for cart-building chores: what the cart page shows, not what the agent says it did.
import { z } from "zod";
import { processScrapeResponse } from "notte-sdk";
import { notte } from "../notte";

export const cartSchema = z.object({
  items: z.array(z.object({ name: z.string(), quantity: z.number(), price: z.number().describe("Line total in USD") })),
  subtotal: z.number().describe("Cart subtotal in USD"),
  total: z.number().nullish().describe("Estimated total in USD including shipping and fees, if shown"),
});
export type Cart = z.infer<typeof cartSchema>;

/** What the office would pay: the total with shipping/fees when the page shows it. */
export const cartCost = (cart: Cart) => cart.total ?? cart.subtotal;
export const cartOk = (cart: Cart, budgetUsd: number) => cart.items.length > 0 && cartCost(cart) <= budgetUsd;

const usd = (n: number) => `$${n.toFixed(2)}`;

export function cartReport(cart: Cart, budgetUsd: number, cartUrl: string, notes?: string): string {
  const units = cart.items.reduce((s, i) => s + i.quantity, 0);
  const cost = cartCost(cart) === cart.subtotal ? usd(cart.subtotal) : `${usd(cart.subtotal)} (${usd(cartCost(cart))} with shipping/fees)`;
  const vs = cartCost(cart) <= budgetUsd ? `under your ${usd(budgetUsd)} limit` : `OVER your ${usd(budgetUsd)} limit`;
  return [
    cart.items.length ? `Cart ready: ${cart.items.length} items (${units} units), ${cost}, ${vs}.` : "The cart is empty.",
    ...cart.items.map((i) => `- ${i.quantity} × ${i.name} (${usd(i.price)})`),
    ...(notes ? [`Agent notes: ${notes}`] : []),
    `Cart: ${cartUrl}`,
  ].join("\n");
}

/** Open the cart page and read it with Notte's structured scrape. */
export async function scrapeCart(sessionId: string, cartUrl: string): Promise<Cart> {
  const sessions = notte().sessions;
  await sessions.execute(sessionId, { type: "goto", url: cartUrl });
  // Walmart collapses multi-group carts behind "see details" buttons; the scrape only sees expanded items.
  await sessions.execute(sessionId, { type: "evaluate_js", code: `document.querySelectorAll('[aria-expanded="false"][id^="ItemDetails"]').forEach((b) => b.click())` });
  await new Promise((r) => setTimeout(r, 2000));
  const instructions =
    "Extract every line item in the shopping cart: product name, quantity (the number in the item's quantity stepper, not 'Multipack Quantity'), and line total price. Also the cart subtotal (items only) and the estimated total including shipping and fees if the page shows one. Ignore saved-for-later and recommended items.";
  const { $schema: _, ...schema } = z.toJSONSchema(cartSchema);
  const res = await sessions.scrape(sessionId, { instructions, response_format: schema });
  return processScrapeResponse(res, { instructions, response_format: cartSchema }) as Cart;
}

/**
 * Browser JS that sets one cart line's quantity with its stepper buttons (Walmart's aria-labels:
 * "Increase quantity <name>, Current Quantity <n>"). Returns JSON: { item, quantity } as the page shows it, or { error }.
 */
export const setQuantityJs = (name: string, want: number) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  document.querySelectorAll('[aria-expanded="false"][id^="ItemDetails"]').forEach((b) => b.click());
  await sleep(1000);
  const words = ${JSON.stringify(name.toLowerCase())}.split(/\\s+/).filter(Boolean);
  const find = (dir) => [...document.querySelectorAll('button[aria-label^="' + dir + ' quantity "]')]
    .find((b) => words.every((w) => b.getAttribute('aria-label').toLowerCase().includes(w)));
  const qty = (b) => Number((b.getAttribute('aria-label').match(/Current Quantity (\\d+)/) || [])[1]);
  for (let i = 0; i < 15; i++) {
    const inc = find('Increase');
    if (!inc) return JSON.stringify({ error: 'No cart line matches "' + words.join(' ') + '". Use words from one of these cart lines.', lines: [...document.querySelectorAll('button[aria-label^="Increase quantity "]')].map((b) => b.getAttribute('aria-label')) });
    const label = inc.getAttribute('aria-label'), cur = qty(inc), item = label.replace(/^Increase quantity /, '').replace(/, Current Quantity \\d+$/, '');
    if (cur === ${want}) return JSON.stringify({ item, quantity: cur });
    const b = cur < ${want} ? inc : find('Decrease');
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return JSON.stringify({ item, quantity: cur, note: 'The stepper will not go further (item limit or stock).' });
    b.click();
    for (let t = 0; t < 40 && find('Increase') && find('Increase').getAttribute('aria-label') === label; t++) await sleep(250);
  }
  const inc = find('Increase');
  return JSON.stringify({ quantity: inc ? qty(inc) : null, note: 'Gave up after 15 clicks.' });
})()`;
