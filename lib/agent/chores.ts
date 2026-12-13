// Chores the agent knows how to do. Add yours here: a target site, a task, and how to check it worked.
//
// The example runs end to end against ParaBank (https://parabank.parasoft.com), a public demo bank
// built for test automation. Money there is fake. Never point a chore at a real account or a real card.

import { config } from "../config";

export type Chore = {
  id: string;
  title: string;
  /** Where the human logs in during "Connect a site". */
  loginUrl: string;
  /** Where the agent starts. */
  startUrl: string;
  task: string;
  /** What the agent will try to pay. Used for the spend check and to verify the page before approval. */
  payment?: { payee: string; amountUsd: number };
  /** Yes/no question answered by Notte on the final page. The run only counts as a success if this passes. */
  successCheck: string;
  /** Templates have no safe public target yet: bring your own test site. */
  template?: boolean;
  /** Needs input text (e.g. a shopping list) to run. */
  needsInput?: boolean;
  /** Cart-building chores: after the run, this page is scraped and the cart it shows becomes the success check and the summary. */
  cartUrl?: string;
  /** Never spends money: no approval requests, sensitive buttons stay unclicked. */
  noApprovals?: boolean;
  /** LLM step budget. Default 30. */
  maxSteps?: number;
};

export const chores: Chore[] = [
  {
    id: "pay-electric-bill",
    title: "Pay the electric bill (ParaBank demo)",
    loginUrl: "https://parabank.parasoft.com/parabank/index.htm",
    startUrl: "https://parabank.parasoft.com/parabank/billpay.htm",
    task: [
      "Pay my electricity bill using the Bill Pay form.",
      "Payee: Bay Power & Light, 77 Grid St, San Francisco, CA 94107, phone 4155550100, account number 556677.",
      "Amount: 42.50. Pay from my first account.",
      "If you see a login form instead of Bill Pay, stop and tell me to reconnect the site. Never guess credentials.",
    ].join("\n"),
    payment: { payee: "Bay Power & Light", amountUsd: 42.5 },
    successCheck: "Does the page confirm that the bill payment to Bay Power & Light was completed?",
  },
  {
    // Site specifics live here so another grocery site is a new chore, not a code change.
    id: "restock-pantry",
    title: "Restock the pantry (Walmart cart, you place the order)",
    loginUrl: "https://www.walmart.com/account/login",
    startUrl: "https://www.walmart.com/",
    needsInput: true,
    noApprovals: true,
    maxSteps: 60,
    cartUrl: "https://www.walmart.com/cart",
    task: [
      "Build a Walmart grocery cart for the office pantry from the shopping list in the inputs. You never pay: a human places the order.",
      `1. The store follows the browser's location and may not be near the office (${config.office.address}). That is NOT a reason to stop. Make at most one attempt to set the office ZIP via "How do you want your items?"; if it doesn't take, shop at the shown store and report which one. Close popups and the Spanish banner if they get in the way.`,
      "2. For each list item: goto https://www.walmart.com/search?q=<words>, observe, and pick the named product or a close substitute of similar size and price (report it as a swap). Prefer items sold by Walmart over marketplace sellers with marked-up prices. Skip out-of-stock items and report them. Click its \"Add\" button ONCE, quantity 1, even if the list asks for more. Do not click Add again: a second click does not add more.",
      `3. After all items are added, goto https://www.walmart.com/cart and observe. For each item the list wants N > 1 of, call set_cart_quantity(product = words from its cart name, quantity = N) and use the quantity it returns. Set every quantity BEFORE looking at the budget, even if it pushes the total over; only an item's own limit (e.g. \"Max 1\") is a reason to stop short. Then observe and read the total (with shipping and fees, if shown). If it is over $${config.office.pantryBudgetUsd}, decrease or remove the least essential items until it is under, and report what you dropped. Never claim a quantity you did not see on the cart page.`,
      "4. Finish on the cart page (https://www.walmart.com/cart). The job is a cart ready for the human: do not go to checkout. If a sign-in page appears, go back to the cart and stop there.",
      'NEVER click "Place order" or anything that pays.',
      "Finish with short notes only (the cart contents and subtotal are read from the cart page separately, so don't list them): the store used, swaps, out-of-stock or dropped items, quantities you could not reach. If you are not signed in, say so: a guest cart dies with this browser, so the human must connect the site for the cart to reach them.",
    ].join("\n"),
    // Walmart's cart collapses items into thumbnails, so the check can't demand item names.
    successCheck: `Does the page show a non-empty Walmart cart page (item count above 0) with a subtotal of $${config.office.pantryBudgetUsd} or less? Items may appear only as thumbnails or counts; the shopping list below is context.`,
  },
  {
    id: "cancel-membership",
    title: "Cancel a membership (template)",
    loginUrl: "https://example.com/",
    startUrl: "https://example.com/account",
    task: "Cancel my gym membership. Decline every retention offer. Report the cancellation confirmation number.",
    successCheck: "Does the page confirm the membership is cancelled?",
    template: true,
  },
  {
    id: "dispute-charge",
    title: "Dispute a charge (template)",
    loginUrl: "https://example.com/",
    startUrl: "https://example.com/transactions",
    task: "Find the $19.99 charge from STREAMFLIX on Dec 2 and file a dispute: I cancelled on Nov 28. Report the case number.",
    successCheck: "Does the page confirm a dispute was filed?",
    template: true,
  },
];

export function getChore(id: string): Chore {
  const c = chores.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown chore "${id}". Known: ${chores.map((x) => x.id).join(", ")}`);
  return c;
}
