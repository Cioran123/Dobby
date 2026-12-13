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
  /** Demo: after a passing run, OfficeKeep's simulated checkout "pays" for the cart (order) or the service (booking). */
  checkout?: "order" | "booking";
  /** Page text the agent sees per observe. Default 4000. */
  observeChars?: number;
  /** LLM step budget. Default 30. */
  maxSteps?: number;
};

const officeZip = config.office.address.match(/\b\d{5}\b/)?.[0] ?? "94105";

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
    title: "Restock the pantry (Walmart)",
    loginUrl: "https://www.walmart.com/account/login",
    startUrl: "https://www.walmart.com/",
    needsInput: true,
    noApprovals: true,
    checkout: "order",
    maxSteps: 60,
    cartUrl: "https://www.walmart.com/cart",
    task: [
      "Build a Walmart grocery cart for the office pantry from the shopping list in the inputs. You never pay on the site: OfficeKeep handles payment after you finish.",
      `1. The store follows the browser's location and may not be near the office (${config.office.address}). That is NOT a reason to stop. Make at most one attempt to set the office ZIP via "How do you want your items?"; if it doesn't take, shop at the shown store and report which one. Close popups and the Spanish banner if they get in the way.`,
      "2. For each list item: goto https://www.walmart.com/search?q=<words>, observe, and pick the named product or a close substitute of similar size and price (report it as a swap). Prefer items sold by Walmart over marketplace sellers with marked-up prices. Skip out-of-stock items and report them. Click its \"Add\" button ONCE, quantity 1, even if the list asks for more. Do not click Add again: a second click does not add more.",
      `3. After all items are added, goto https://www.walmart.com/cart and observe. For each item the list wants N > 1 of, call set_cart_quantity(product = words from its cart name, quantity = N) and use the quantity it returns. Set every quantity BEFORE looking at the budget, even if it pushes the total over; only an item's own limit (e.g. \"Max 1\") is a reason to stop short. Then observe and read the total (with shipping and fees, if shown). If it is over $${config.office.pantryBudgetUsd}, decrease or remove the least essential items until it is under, and report what you dropped. Never claim a quantity you did not see on the cart page.`,
      "4. Finish on the cart page (https://www.walmart.com/cart). The job is a cart ready for the human: do not go to checkout. If a sign-in page appears, go back to the cart and stop there.",
      'NEVER click "Place order" or anything that pays.',
      "Finish with short notes only (the cart contents and subtotal are read from the cart page separately, so don't list them): the store used, swaps, out-of-stock or dropped items, quantities you could not reach.",
    ].join("\n"),
    // Walmart's cart collapses items into thumbnails, so the check can't demand item names.
    successCheck: `Does the page show a non-empty Walmart cart page (item count above 0) with a subtotal of $${config.office.pantryBudgetUsd} or less? Items may appear only as thumbnails or counts; the shopping list below is context.`,
  },
  {
    id: "book-cleaning",
    title: "Book an office cleaning (San Francisco)",
    loginUrl: "https://www.thumbtack.com/login",
    // Thumbtack's commercial-cleaning results for the office ZIP; it opens with the job questionnaire.
    startUrl: `https://www.thumbtack.com/instant-results/?keyword_pk=102906936603241287&zip_code=${officeZip}`,
    needsInput: true,
    noApprovals: true,
    checkout: "booking",
    observeChars: 12000,
    maxSteps: 45,
    task: [
      `Line up a one-time deep clean of the office kitchen for the problem in the inputs. Office: ${config.office.address}, about 1,500 sq ft, with a kitchen.`,
      "1. You start on Thumbtack's commercial cleaners near the office. If a popup asks project questions (windows, timing, size…), close it with its X/Close button or Skip: those answers filter the list down to nothing. If the list says \"No results to show\", use \"Reset filters\".",
      "2. On the list of matching pros, choose the best one: the highest rating with the most reviews and hires. Skip 'New on Thumbtack' pros with no reviews. Note its name, rating and review count.",
      "3. Open that pro (\"View profile\") and observe. Note any price it shows (starting price, hourly rate or estimate).",
      "4. Fill the pro's request form (usually beside the profile: Zip code and dropdowns showing \"Select answer\"). Do this before finishing; a profile page alone is not done. Use select on each dropdown (formFields selectors): windows = no windows or the fewest; sq ft = 1,000 - 2,000; frequency = just once; any other = the closest match for an office deep clean. Then click \"Request estimate\" and answer any further questions the same way (soonest date), using Next.",
      "5. STOP when the flow asks for a name, email, phone number or password, asks you to log in or sign up, or shows a final Send/Submit/Book button. Do not type contact details and do not send anything: OfficeKeep confirms the booking itself. Reaching this point IS success: call finish(success=true). Never call request_approval.",
      "Finish with: the pro's name, rating and review count, the price shown (say \"no price shown\" if none), and the soonest timing offered (or \"within 48 hours\").",
    ].join("\n"),
    successCheck: "Does the page show one specific cleaning pro's profile or a request/booking step for that pro (job questions, a date, or a contact-info / sign-up / send step), rather than a list of several pros?",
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
