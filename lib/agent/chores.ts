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
    maxSteps: 60,
    task: [
      "Build a Walmart grocery cart for the office pantry from the shopping list in the inputs. You never pay: a human places the order.",
      `1. The store follows the browser's location and may not be near the office (${config.office.address}). That is NOT a reason to stop. Make at most one attempt to set the office ZIP via "How do you want your items?"; if it doesn't take, shop at the shown store and report which one. Close popups and the Spanish banner if they get in the way.`,
      "2. For each list item: goto https://www.walmart.com/search?q=<words>, observe, and pick the named product or a close substitute of similar size and price (report it as a swap). Prefer items sold by Walmart over marketplace sellers with marked-up prices. Skip out-of-stock items and report them. Click its \"Add\" button. If the list asks for N > 1: observe (the Add button turns into a quantity stepper) and click its \"Increase quantity\" (+) button N-1 times, then observe to confirm the number. Never claim a quantity you did not see on the page.",
      `3. Open https://www.walmart.com/cart and check each item's quantity matches the list (fix it with the stepper there if not) and read the subtotal. If it is over $${config.office.pantryBudgetUsd}, remove the least essential items until it is under, and report what you dropped.`,
      '4. Call request_approval with action "grocery cart (you place the order)", payee "Walmart", amountUsd = the cart subtotal exactly as shown on the page, reason = a one-line cart summary.',
      '5. The job is a cart ready for the human. An expired or denied approval does not change that: report the approval outcome and still finish with success=true if the cart holds the items. If approved, click "Continue to checkout" and stop at the review page. If a sign-in page appears instead, go back to https://www.walmart.com/cart and stop there. If not approved, stay on the cart.',
      'NEVER click "Place order" or anything that pays.',
      "Finish with a summary: items and quantities, subtotal, swaps, out-of-stock or dropped items, and the cart link https://www.walmart.com/cart. If you are not signed in, say so: a guest cart dies with this browser, so the human must connect the site for the cart to reach them.",
    ].join("\n"),
    // Walmart's cart collapses items into thumbnails, so the check can't demand item names.
    successCheck: `Does the page show a non-empty Walmart cart or checkout review page (item count above 0) with a subtotal of $${config.office.pantryBudgetUsd} or less? Items may appear only as thumbnails or counts; the shopping list below is context.`,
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
