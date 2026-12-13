// The agent's tools. Each one is a thin call to the Notte session API, wrapped in a traceroot span
// and appended to the run's local step log.
//
// Trust gate: any click on a button that commits money or an irreversible change (see isSensitiveLabel)
// is blocked unless this run holds an approved, unused approval. One approval = one commit click.
// Place-order / pay buttons (see isNeverClick) are blocked always, even with an approval.
import { tool } from "ai";
import { z } from "zod";
import { setQuantityJs } from "./cart";
import { notte } from "../notte";
import { observe as traced } from "../tracing";
import { update, now } from "../store";
import { isNeverClick, isSensitiveLabel, pageMismatch } from "../trust/policy";
import { consumeApproval, requestApproval } from "../trust/approvals";
import { latestInboundEmails } from "../adapters/primitive";

type Element = { id: string; type: string; label: string };
export type ToolCtx = {
  runId: string;
  sessionId: string;
  elements: Map<string, Element>;
  finished?: { success: boolean; summary: string };
  /** Tail of this run's tool calls. One Notte session can't run two page operations at once (409), so calls go one at a time. */
  queue?: Promise<unknown>;
  /** The chore never spends money (e.g. building a cart): no approvals, and sensitive buttons stay unclicked. */
  noApprovals?: boolean;
  /** Page text shown per observe. Default 4000. */
  textChars?: number;
};

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n...[truncated]` : s);

function log(ctx: ToolCtx, name: string, input: unknown, output: unknown, blocked = false) {
  update((db) => {
    const run = db.runs.find((r) => r.id === ctx.runId);
    run?.steps.push({ at: now(), tool: name, input, output, ...(blocked ? { blocked } : {}) });
  });
}

/** Wrap a tool body: traced span + step log, run after the previous tool call on this ctx has finished. */
export function step<I, O>(ctx: ToolCtx, name: string, fn: (input: I) => Promise<O>) {
  return (input: I): Promise<O> => {
    const run = (ctx.queue ?? Promise.resolve()).then(() => call(input));
    ctx.queue = run.catch(() => {}); // a failed call must not block the ones after it
    return run;
  };
  async function call(input: I) {
    const out = await traced({ name: `tool.${name}`, type: "tool" }, async (i: I) => {
      try {
        return await fn(i);
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) } as O;
      }
    }, input);
    const blocked = typeof out === "object" && out !== null && "blocked" in out;
    log(ctx, name, input, out, blocked);
    return out;
  }
}

// Form controls straight from the DOM. Notte's observe can miss bare <input>s with no label/id
// (e.g. bare inputs in a site's forms), so we list them ourselves and let the agent target them by CSS selector.
// Short selectors first (id, name, unique aria-label): models mistype long nth-of-type paths.
export const LIST_FIELDS = `(() => {
  const path = (e) => { const p = []; for (; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
    let i = 1, s = e; while ((s = s.previousElementSibling)) if (s.tagName === e.tagName) i++;
    p.unshift(e.tagName.toLowerCase() + ':nth-of-type(' + i + ')'); } return 'body > ' + p.join(' > '); };
  const q = (v) => JSON.stringify(String(v));
  return [...document.querySelectorAll('input:not([type=hidden]),select,textarea,button,[role=button]')]
    .filter((e) => e.getClientRects().length).slice(0, 60).map((e) => {
      const tag = e.tagName.toLowerCase(), type = (e.getAttribute('type') || '').toLowerCase();
      const isBtn = tag === 'button' || type === 'button' || type === 'submit' || e.getAttribute('role') === 'button';
      const aria = e.getAttribute('aria-label'), byAria = aria && tag + '[aria-label=' + q(aria) + ']';
      const selector = e.id ? (CSS.escape(e.id) === e.id ? '#' + e.id : tag + '[id=' + q(e.id) + ']') : e.name ? tag + '[name=' + q(e.name) + ']' : isBtn && e.value ? tag + '[value=' + q(e.value) + ']'
        : byAria && document.querySelectorAll(byAria).length === 1 ? byAria : path(e);
      const label = (e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || e.placeholder
        || (isBtn ? e.value || e.innerText : '') || (e.closest('tr,li,p,div') || e).innerText.split('\\n')[0] || e.name || '').trim();
      const value = tag === 'select' ? 'options: ' + [...e.options].map((o) => o.text).slice(0, 8).join(' | ') : type === 'password' ? '' : String(e.value || '');
      return { selector, type: isBtn ? 'button' : tag === 'select' ? 'select' : 'input', label: label.slice(0, 80), value: value.slice(0, 60) };
    });
})()`;

async function refreshElements(ctx: ToolCtx) {
  const n = notte().sessions;
  // Sequential on purpose: two page operations at once on one session can step on each other.
  const obs = await n.observe(ctx.sessionId, {});
  const js = await n.execute(ctx.sessionId, { type: "evaluate_js", code: LIST_FIELDS }).catch((e) => ({ success: false, message: String(e), data: undefined }));
  if (!js.success) console.warn(`[observe] form field scan failed: ${js.message?.slice(0, 200)}`);
  ctx.elements.clear();
  for (const a of (obs.space?.interaction_actions ?? []) as Array<Record<string, string>>) {
    const label = a.text_label || a.accessible_name || a.description || "";
    ctx.elements.set(a.id, { id: a.id, type: a.type, label: label.replace(/\s+/g, " ").slice(0, 120) });
  }
  let fields: Array<{ selector: string; type: string; label: string; value: string }> = [];
  try {
    const raw = (js?.data as { markdown?: string } | undefined)?.markdown;
    fields = raw ? JSON.parse(raw) : [];
  } catch {}
  for (const f of fields) ctx.elements.set(f.selector, { id: f.selector, type: f.type, label: f.label });
  return { obs, fields };
}

/** Notte element id (e.g. "B1") or CSS selector -> execute() target. */
const target = (ref: string) => (/^[A-Z]{1,2}\d+$/.test(ref) ? { id: ref } : { selector: ref });

/** Run JS in the page and return its result as a string. undefined = it failed or returned null. */
async function pageJs(ctx: ToolCtx, code: string): Promise<string | undefined> {
  try {
    const r = await notte().sessions.execute(ctx.sessionId, { type: "evaluate_js", code });
    const raw = (r?.data as { markdown?: string } | undefined)?.markdown;
    return raw && raw !== "null" ? raw : undefined;
  } catch {
    return undefined;
  }
}

/** Label of the element a click would hit. undefined = we could not tell (treated as sensitive). */
async function labelFor(ctx: ToolCtx, ref: string): Promise<string | undefined> {
  if (/^[A-Z]{1,2}\d+$/.test(ref)) {
    // Notte ids map to Notte's latest observe, which is also what this cache holds.
    if (!ctx.elements.has(ref)) await refreshElements(ctx);
    return ctx.elements.get(ref)?.label;
  }
  // CSS selector: read the live page, so a selector reused across pages can't borrow the old page's label.
  const raw = await pageJs(ctx, `(() => { const e = document.querySelector(${JSON.stringify(ref)}); return e ? ${CAPTION} : null; })()`);
  return raw?.replace(/^"|"$/g, "");
}

// Everything a button could be called (text, aria-label, value), so "Place order" is caught whichever one carries it.
const CAPTION = `[e.innerText, e.getAttribute('aria-label'), e.value].filter(Boolean).join(' ').trim()`;

/** Labels of every button on the page, hidden ones too (Enter can press a hidden default submit button). */
const BUTTON_LABELS = `[...document.querySelectorAll('button,input[type=submit],input[type=button],input[type=image],[role=button]')].map((e) => ${CAPTION})`;

/** Block commit clicks without an approval. Fails closed: unknown targets are refused, without using up the approval. */
export async function gate(ctx: ToolCtx, ref: string, operation: string) {
  const label = await labelFor(ctx, ref);
  if (label === undefined)
    return { blocked: true, message: `No element matches "${ref}". Use an id or selector exactly as listed by observe.` };
  const never = (what: string) => ({
    blocked: true,
    message: `${what} places an order or pays. OfficeKeep never does that. Stop here and finish with the cart contents and total so the human can place the order.`,
  });
  if (isNeverClick(label)) return never(`"${label}"`);
  if (operation === "PRESS_ENTER") {
    // Enter can submit the form's default button. Refuse it while any place-order/pay button is on the page, or if we can't tell.
    let buttons: string[] | undefined;
    try {
      const raw = await pageJs(ctx, BUTTON_LABELS);
      buttons = raw ? JSON.parse(raw) : undefined;
    } catch {}
    if (!buttons) return { blocked: true, message: "Could not check what Enter would submit. Click the button you mean instead." };
    const commit = buttons.find(isNeverClick);
    if (commit !== undefined) return never(`Enter here could press "${commit}", which`);
  }
  if (ctx.noApprovals) {
    // Nobody can approve here (e.g. inside the VM), so waiting would only time the browser out.
    if (!isSensitiveLabel(label)) return undefined;
    return { blocked: true, message: `"${label}" looks like it commits or cancels something, and this chore never does that or asks for approval. Close popups with their X/close button or Escape, and stay where you are.` };
  }
  if (operation !== "PRESS_ENTER" && !isSensitiveLabel(label)) return undefined;
  if (consumeApproval(ctx.runId)) return undefined;
  return {
    blocked: true,
    message: `"${label}" commits a payment or an irreversible change. Call request_approval first, then click it again.`,
  };
}

export function buildTools(ctx: ToolCtx) {
  const n = () => notte().sessions;
  return {
    observe: tool({
      description: "Look at the current page: URL, readable text, interactive elements (ids like B1, I2) and form fields (CSS selectors).",
      inputSchema: z.object({}),
      execute: step(ctx, "observe", async () => {
        const { obs, fields } = await refreshElements(ctx);
        const scraped = await n().scrape(ctx.sessionId, {}).catch(() => undefined);
        const notteIds = [...ctx.elements.values()].filter((e) => /^[A-Z]{1,2}\d+$/.test(e.id)).slice(0, 60);
        return {
          url: obs.metadata?.url,
          title: obs.metadata?.title,
          text: truncate(String((scraped as { markdown?: string } | undefined)?.markdown ?? ""), ctx.textChars ?? 4000),
          elements: notteIds.map((e) => `${e.id} | ${e.type} | ${e.label}`),
          formFields: fields.map((f) => `${f.selector} | ${f.type} | ${f.label}${f.value ? ` | ${f.value}` : ""}`),
        };
      }),
    }),

    goto: tool({
      description: "Navigate the browser to a URL.",
      inputSchema: z.object({ url: z.string().url() }),
      execute: step(ctx, "goto", async ({ url }: { url: string }) => {
        const r = await n().execute(ctx.sessionId, { type: "goto", url });
        return { success: r.success, message: r.message };
      }),
    }),

    fill: tool({
      description: "Type a value into an input. target = element id or CSS selector from observe.",
      inputSchema: z.object({ target: z.string(), value: z.string() }),
      execute: step(ctx, "fill", async ({ target: ref, value }: { target: string; value: string }) => {
        const r = await n().execute(ctx.sessionId, { type: "fill", ...target(ref), value });
        return { success: r.success, message: r.message };
      }),
    }),

    select: tool({
      description: "Choose a dropdown option by its visible text. target = element id or CSS selector from observe.",
      inputSchema: z.object({ target: z.string(), option: z.string() }),
      execute: step(ctx, "select", async ({ target: ref, option }: { target: string; option: string }) => {
        const r = await n().execute(ctx.sessionId, { type: "select_dropdown_option", ...target(ref), value: option });
        return { success: r.success, message: r.message };
      }),
    }),

    click: tool({
      description: "Click an element. target = element id or CSS selector from observe. Payment/submit/cancel buttons need request_approval first.",
      inputSchema: z.object({ target: z.string() }),
      execute: step(ctx, "click", async ({ target: ref }: { target: string }) => {
        const blocked = await gate(ctx, ref, "CLICK");
        if (blocked) return blocked;
        const r = await n().execute(ctx.sessionId, { type: "click", ...target(ref) });
        return { success: r.success, message: r.message };
      }),
    }),

    set_cart_quantity: tool({
      description:
        "On the open cart page, set one item's quantity with its +/- stepper buttons and confirm it. product = words from the item's name as the cart shows it. Returns the quantity the page now shows.",
      inputSchema: z.object({ product: z.string(), quantity: z.number().int().min(1).max(12) }),
      execute: step(ctx, "set_cart_quantity", async ({ product, quantity }: { product: string; quantity: number }) => {
        const r = await n().execute(ctx.sessionId, { type: "evaluate_js", code: setQuantityJs(product, quantity) });
        const raw = (r.data as { markdown?: string } | undefined)?.markdown;
        return raw ? JSON.parse(raw) : { error: r.message };
      }),
    }),

    act: tool({
      description: "Let Notte do one step from a plain-English instruction, e.g. 'open the Bill Pay page'. Same approval rule as click.",
      inputSchema: z.object({ instruction: z.string() }),
      execute: step(ctx, "act", async ({ instruction }: { instruction: string }) => {
        // Dry run first so we can see which element Notte would touch, and gate it.
        const plan = await n().act(ctx.sessionId, { instruction, dry_run: true });
        if (plan.target && (plan.operation === "CLICK" || plan.operation === "PRESS_ENTER")) {
          const blocked = await gate(ctx, String(plan.target), String(plan.operation));
          if (blocked) return blocked;
        }
        if (!plan.action) return { success: false, message: plan.message ?? "Notte found nothing to do." };
        const r = await n().execute(ctx.sessionId, plan.action as never);
        return { success: r.success, message: r.message };
      }),
    }),

    request_approval: tool({
      description:
        "Ask the human to approve a payment or irreversible action BEFORE clicking its button. Blocks until they answer. Hard spend limits apply.",
      inputSchema: z.object({
        action: z.string().describe("e.g. 'bill payment'"),
        payee: z.string(),
        amountUsd: z.number(),
        reason: z.string().describe("One line the human will read on their phone."),
      }),
      execute: step(ctx, "request_approval", async (input: { action: string; payee: string; amountUsd: number; reason: string }) => {
        if (ctx.noApprovals)
          return { approved: false, status: "denied", reason: "This chore never needs approval: it never pays or sends anything on the site. If you have reached the point where the task says to stop, call finish now. Otherwise dismiss popups with their X/close button or Escape." };
        // Cross-check the claim against what is actually on the page (text + form values) before bothering the human.
        const r = await n().execute(ctx.sessionId, {
          type: "evaluate_js",
          code: `(() => document.body.innerText + "\\n" + [...document.querySelectorAll("input,select,textarea")].map((e) => e.tagName === "SELECT" ? e.options[e.selectedIndex]?.text : e.value).join("\\n"))()`,
        });
        const onPage = String((r.data as { markdown?: string } | undefined)?.markdown ?? "");
        const mismatch = pageMismatch(onPage, input.payee, input.amountUsd);
        if (mismatch) return { approved: false, status: "denied", reason: `${mismatch} Fix the form first.` };
        update((db) => {
          const r = db.runs.find((x) => x.id === ctx.runId);
          if (r) r.status = "waiting_approval";
        });
        const a = await requestApproval({ runId: ctx.runId, ...input });
        update((db) => {
          const r = db.runs.find((x) => x.id === ctx.runId);
          if (r) r.status = "running";
        });
        return { approved: a.status === "approved", status: a.status, reason: a.decidedBy };
      }),
    }),

    check_inbox: tool({
      description: "Read the latest emails in the agent's inbox (receipts, one-time codes).",
      inputSchema: z.object({}),
      execute: step(ctx, "check_inbox", async () => ({ emails: latestInboundEmails() })),
    }),

    finish: tool({
      description: "End the run. Call exactly once, with an honest summary of what happened.",
      inputSchema: z.object({ success: z.boolean(), summary: z.string() }),
      execute: step(ctx, "finish", async (input: { success: boolean; summary: string }) => {
        // Some models wrap the summary in JSON ({"success":…,"summary":"…"}); keep only the text.
        let summary = input.summary;
        try {
          const j = JSON.parse(summary);
          if (typeof j?.summary === "string") summary = j.summary;
        } catch {}
        ctx.finished = { ...input, summary };
        return { ok: true };
      }),
    }),
  };
}
