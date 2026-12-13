// Ground truth for cart-building chores: what the cart page shows, not what the agent says it did.
import { z } from "zod";
import { processScrapeResponse } from "notte-sdk";
import { notte } from "../notte";

export const cartSchema = z.object({
  items: z.array(z.object({ name: z.string(), quantity: z.number(), price: z.number().describe("Line total in USD") })),
  subtotal: z.number().describe("Cart subtotal in USD"),
});
export type Cart = z.infer<typeof cartSchema>;

export const cartOk = (cart: Cart, budgetUsd: number) => cart.items.length > 0 && cart.subtotal <= budgetUsd;

const usd = (n: number) => `$${n.toFixed(2)}`;

export function cartReport(cart: Cart, budgetUsd: number, cartUrl: string, notes?: string): string {
  const units = cart.items.reduce((s, i) => s + i.quantity, 0);
  const vs = cart.subtotal <= budgetUsd ? `under your ${usd(budgetUsd)} limit` : `OVER your ${usd(budgetUsd)} limit`;
  return [
    cart.items.length ? `Cart ready: ${cart.items.length} items (${units} units), ${usd(cart.subtotal)}, ${vs}.` : "The cart is empty.",
    ...cart.items.map((i) => `- ${i.quantity} × ${i.name} (${usd(i.price)})`),
    ...(notes ? [`Agent notes: ${notes}`] : []),
    `Cart: ${cartUrl}`,
  ].join("\n");
}

/** Open the cart page and read it with Notte's structured scrape. */
export async function scrapeCart(sessionId: string, cartUrl: string): Promise<Cart> {
  const sessions = notte().sessions;
  await sessions.execute(sessionId, { type: "goto", url: cartUrl });
  const instructions = "Extract every line item in the shopping cart (product name, quantity, line total price) and the cart subtotal. Ignore saved-for-later and recommended items.";
  const { $schema: _, ...schema } = z.toJSONSchema(cartSchema);
  const res = await sessions.scrape(sessionId, { instructions, response_format: schema });
  return processScrapeResponse(res, { instructions, response_format: cartSchema }) as Cart;
}
