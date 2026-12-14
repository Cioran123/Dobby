// Keep running a chore until it succeeds (up to maxAttempts). Each failed run is learned from
// (runChore -> learnFromRun), and the next attempt gets those lessons in its prompt (lessonsFor).
// On success the session is saved as a Notte Function.
import { runChore } from "./run";
import { getChore } from "./chores";
import { saveFunction } from "./functions";
import { spawn } from "node:child_process";
import { notify } from "../adapters/notify";
import { receiptText } from "./checkout";
import { observe } from "../tracing";
import { now, type Run } from "../store";

const short = (s: string, n = 200) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export type AttemptsResult = { run: Run; attempts: number; runs: Run[]; fn?: { id: string; version: string }; fnError?: string };

export async function runUntilSuccess(choreId: string, { input, maxAttempts = 3, intro }: { input?: string; maxAttempts?: number; /** First text, instead of "On it: …". */ intro?: string } = {}): Promise<AttemptsResult> {
  const chore = getChore(choreId);
  return observe({ name: `attempts.${choreId}`, type: "agent" }, async () => {
    const sandbox = process.env.OFFICEKEEP_SANDBOX; // set by lib/vm.ts inside the VM
    await notify(`${intro ?? `On it: ${chore.title}. I'll keep trying until it works (max ${maxAttempts} attempts).`}${sandbox ? `\n${sandbox}` : ""}`);
    const runs: Run[] = [];
    for (let i = 1; i <= maxAttempts; i++) {
      const run = await runChore(choreId, {
        input,
        quiet: true,
        // Visibility: the full live-view link (it carries an interactive token) goes only to this terminal;
        // the phone gets the console link, which needs a Notte login, and the trace id.
        onStart: (r) => {
          console.log(`[live] attempt ${i} browser: ${r.viewerUrl}\n[live] trace: ${r.traceId} (https://app.traceroot.ai)`);
          // OPEN_LIVE=1 (demo laptop, job running here rather than in a VM): pop the live browser up on screen.
          if (process.env.OPEN_LIVE && r.viewerUrl) spawn("xdg-open", [r.viewerUrl], { stdio: "ignore", detached: true }).unref();
          void notify(`👀 Attempt ${i}: watch the browser at https://console.notte.cc/sessions/${r.sessionId} · trace ${r.traceId} on app.traceroot.ai`);
        },
      }).catch(
        (e): Run => ({ id: `attempt-${i}`, userId: "me", choreId, status: "failed", steps: [], error: msg(e), startedAt: now() }),
      );
      runs.push(run);
      if (run.status === "succeeded") {
        // An order was already itemized in the "ok to order?" text: just confirm it.
        await notify(run.receipt?.kind === "order" ? receiptText(run.receipt) : (run.summary ?? `Done: ${chore.title}.`));
        try {
          const fn = await saveFunction(run);
          await notify(`Saved this workflow as a Notte Function (${fn.id}, version ${fn.version}). Next time it runs as a fast, deterministic script with no agent spend.`);
          return { run, attempts: i, runs, fn };
        } catch (e) {
          await notify(`The cart is done, but saving the workflow as a Notte Function failed: ${msg(e)}`);
          return { run, attempts: i, runs, fnError: msg(e) };
        }
      }
      await notify(failedMessage(i, maxAttempts, run));
    }
    return { run: runs.at(-1)!, attempts: maxAttempts, runs };
  });
}

export function failedMessage(i: number, max: number, run: Run): string {
  const lessons = run.lessons?.length ? `Learned from the trace: ${run.lessons.join(" ")}` : "No new lessons from the trace.";
  return `Attempt ${i} failed: ${short(run.error ?? run.summary ?? "unknown error").replace(/\.$/, "")}. ${lessons} ${i < max ? "Retrying." : "Giving up."}`;
}
