// One chore run: Notte session on the user's profile -> LLM tool loop -> verify -> stop session -> learn.
import { generateText, stepCountIs, hasToolCall } from "ai";
import { model } from "../llm";
import { notte, ensureProfile, startAgentSession, stopSession } from "../notte";
import { initTracing, observe, updateCurrentTrace, getCurrentTraceId, flushTraces } from "../tracing";
import { read, update, id, now, type Run } from "../store";
import { getChore } from "./chores";
import { cartCost, cartOk, cartReport, scrapeCart, type Cart } from "./cart";
import { buildTools, type ToolCtx } from "./tools";
import { bookingReceipt, orderReceipt, receiptText, showSimulatedCheckout } from "./checkout";
import { learnFromRun, lessonsFor } from "./learn";
import { notify } from "../adapters/notify";
import { consumeApproval, requestApproval } from "../trust/approvals";
import { config } from "../config";

const SYSTEM = `You are a careful personal agent that does chores in a real browser on the user's behalf.
- Start with observe. Only use targets exactly as listed by the latest observe (element ids or formFields selectors). Never invent selectors.
- Before clicking anything that sends money, submits a payment, cancels, or disputes, call request_approval with the exact payee and amount shown on the page. If it is not approved, stop.
- Never invent data. If you are logged out or blocked, call finish with success=false and say what the human must do.
- Finish with finish(success, summary). Be honest: success only if the page confirms it.`;

export type RunOptions = { userId?: string; maxSteps?: number; onStart?: (run: Run) => void; /** Appended to the task, e.g. a shopping list. */ input?: string;
  /** Skip the Starting/Done notifies: the caller (runUntilSuccess) sends its own. */ quiet?: boolean };

export async function runChore(choreId: string, opts: RunOptions = {}): Promise<Run> {
  initTracing();
  const chore = getChore(choreId);
  if (chore.needsInput && !opts.input?.trim()) throw new Error(`Chore "${choreId}" needs input (e.g. a shopping list).`);
  const userId = opts.userId ?? "me";
  const profileId = chore.freshSession ? undefined : await ensureProfile(userId);
  const run: Run = { id: id("run"), userId, choreId, status: "running", steps: [], startedAt: now() };
  update((db) => void db.runs.push(run));
  const patch = (p: Partial<Run>) =>
    update((db) => Object.assign(db.runs.find((r) => r.id === run.id)!, p));

  await observe({ name: `chore.${choreId}`, type: "agent", userId, sessionId: run.id }, async () => {
    patch({ traceId: getCurrentTraceId() });
    const { sessionId, viewerUrl } = await startAgentSession(profileId);
    patch({ sessionId, viewerUrl });
    updateCurrentTrace({ tags: [choreId], metadata: { notteSessionId: sessionId, profileId, ...(opts.input && { input: opts.input }) } });
    opts.onStart?.(read().runs.find((r) => r.id === run.id)!);
    if (!opts.quiet) await notify(`Starting "${chore.title}". Watch live: ${config.appUrl}`);

    const ctx: ToolCtx = { runId: run.id, sessionId, elements: new Map(), noApprovals: chore.noApprovals, textChars: chore.observeChars };
    try {
      await notte().sessions.execute(sessionId, { type: "goto", url: chore.startUrl });
      const lessons = lessonsFor(choreId);
      const result = await generateText({
        model: model(),
        system: SYSTEM + (lessons.length ? `\n\nLessons from your previous runs of this chore:\n- ${lessons.join("\n- ")}` : ""),
        prompt: opts.input ? `${chore.task}\n\nInputs for this run:\n${opts.input}` : chore.task,
        tools: buildTools(ctx),
        stopWhen: [stepCountIs(opts.maxSteps ?? chore.maxSteps ?? 30), hasToolCall("finish")],
        // One action per turn, so the model sees each page before its next move. Ignored by other providers.
        providerOptions: { openai: { parallelToolCalls: false } },
      });
      let notes = ctx.finished?.summary ?? result.text ?? "Stopped without calling finish.";
      // Some models answer with {"success":…,"summary":"…"} as text instead of calling finish.
      try {
        const j = JSON.parse(notes);
        if (typeof j?.summary === "string") notes = j.summary;
      } catch {}
      // Cart chores: the cart page is the truth, for both the check and the report.
      let cart: Cart | undefined;
      let scrapeError: string | undefined;
      if (chore.cartUrl) {
        try {
          cart = await scrapeCart(sessionId, chore.cartUrl);
        } catch (e) {
          scrapeError = e instanceof Error ? e.message : String(e);
        }
      }
      if (cart) {
        const budget = config.office.pantryBudgetUsd;
        const ok = cartOk(cart, budget);
        patch({
          status: ok ? "succeeded" : "failed",
          cart,
          summary: cartReport(cart, budget, chore.cartUrl!, notes),
          error: ok ? undefined : `Cart check failed: ${cart.items.length} items, $${cartCost(cart).toFixed(2)} (limit $${budget}).`,
        });
      } else {
        // Don't trust the agent's word: ask Notte whether the final page confirms it.
        const { probability } = await notte().sessions.check(sessionId, { question: opts.input ? `${chore.successCheck}\n${opts.input}` : chore.successCheck });
        const verified = probability >= 0.5;
        // The page check is the source of truth. A model that pays but forgets to call finish still succeeded;
        // a model that claims success on a page that doesn't confirm it did not.
        const success = verified && ctx.finished?.success !== false;
        patch({
          status: success ? "succeeded" : "failed",
          summary: scrapeError ? `Couldn't read the cart (${scrapeError}); this is the agent's unverified account. ${notes}` : notes,
          error: ctx.finished?.success && !verified ? `Agent claimed success but the page check failed (p=${probability.toFixed(2)}).` : undefined,
        });
      }
      // Demo: a passing run "pays" on OfficeKeep's simulated checkout, in the same live browser. The real site is never paid.
      const passed = read().runs.find((r) => r.id === run.id)!;
      if (passed.status === "succeeded" && chore.checkout && (cart || chore.checkout === "booking")) {
        // Money is the one step a human signs off: an order waits for "yes" by text before checkout "pays".
        let declined: string | undefined;
        if (cart) {
          patch({ status: "waiting_approval" });
          const order = orderReceipt(cart, chore.startUrl);
          const a = await requestApproval(
            { runId: run.id, action: "grocery order", payee: order.merchant, amountUsd: order.total, reason: chore.title },
            { text: `🛒 Cart ready: ${cart.items.map((i) => i.name.split(",")[0]).join(", ")}. $${order.total.toFixed(2)} total. Ok to order?` },
          );
          patch({ status: "succeeded" });
          if (a.status !== "approved") declined = a.decidedBy?.startsWith("policy") ? a.decidedBy : `Not ordered (approval ${a.status}).`;
        }
        if (declined) patch({ summary: `${passed.summary}\n${declined}` });
        else
          try {
            if (cart) consumeApproval(run.id); // counts toward MAX_DAILY_USD from now on
            const receipt = await showSimulatedCheckout(sessionId, cart ? orderReceipt(cart, chore.startUrl) : await bookingReceipt(notes, chore.startUrl));
            patch({ receipt, summary: `${passed.summary}\n${receiptText(receipt)}` });
          } catch (e) {
            patch({ summary: `${passed.summary}\n(The simulated checkout screen failed: ${e instanceof Error ? e.message : e}.)` });
          }
      }
    } catch (e) {
      patch({ status: "failed", error: e instanceof Error ? e.message : String(e) });
    } finally {
      await stopSession(sessionId);
      patch({ endedAt: now() });
    }
  });

  const done = read().runs.find((r) => r.id === run.id)!;
  if (!opts.quiet) await notify(`${done.status === "succeeded" ? "Done" : "Failed"}: ${chore.title}. ${done.summary ?? done.error ?? ""}`);
  await flushTraces(); // so learnFromRun can fetch this run's spans
  const lessons = await learnFromRun(done).catch((e) => void console.error("[learn]", e instanceof Error ? e.message : e));
  if (lessons) patch({ lessons });
  await flushTraces();
  return read().runs.find((r) => r.id === run.id)!;
}
