// Save a successful run as a Notte Function: the session's steps exported as a Python script,
// so the next run can be a deterministic replay with no agent spend. We only save; we don't replay.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { notte } from "../notte";
import { observe } from "../tracing";
import { read, update, now, type Run } from "../store";
import { getChore } from "./chores";
import { isNeverClick } from "../trust/policy";

/** Quoted strings on lines that click (execute click or a JS .click()) whose text is a never-click label. */
export function neverClickTargets(script: string): string[] {
  return script
    .split("\n")
    .filter((l) => /click/i.test(l))
    // Every run of text between quote marks of any kind, so a label nested in a selector
    // (`"button[aria-label=\\"Pay\\"]"`) is seen bare. Over-matching only errs toward refusing.
    .flatMap((l) => l.split(/\\?["']/))
    .filter(isNeverClick);
}

/**
 * Make an exported script replayable:
 * - Notte's export writes an evaluate_js step that returns a value as `session.scrape(code=…)`, which fails on replay.
 * - Replays start from a fresh desktop browser, not the user's profile: a cart left in the profile turns each
 *   "Add" button into a quantity stepper and the recorded click times out.
 * ponytail: guest replays only. A signed-in store needs the profile back plus a "clear the cart" step first.
 */
export const fixScript = (script: string) =>
  script
    .replace(/session\.scrape\(code=/g, "session.evaluate_js(code=")
    .replace(/profile=\{[^}]*\}/g, "viewport_width=1280, viewport_height=800");

export async function saveFunction(run: Run): Promise<{ id: string; version: string }> {
  return observe({ name: "function.save", type: "tool" }, async () => {
    if (run.status !== "succeeded" || !run.sessionId) throw new Error("Only a succeeded run with a session can be saved.");
    const python_script = fixScript((await notte().sessions.getSessionScript(run.sessionId, { as_workflow: true })).python_script);
    const bad = neverClickTargets(python_script);
    if (bad.length) throw new Error(`Refusing to save: the script clicks ${bad.map((b) => `"${b}"`).join(", ")}.`);

    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "officekeep-fn-")), `${run.choreId}.py`);
    fs.writeFileSync(file, python_script);
    const saved = read().functions?.[run.choreId];
    let fn;
    if (saved) {
      fn = notte().NotteFunction({ function_id: saved.id });
      await fn.update({ path: file });
    } else {
      fn = notte().NotteFunction({ path: file, name: `officekeep-${run.choreId}`, description: `OfficeKeep: ${getChore(run.choreId).title}. Saved from run ${run.id}.` });
    }
    const { function_id: id, latest_version: version } = await fn.get();
    update((db) => void ((db.functions ??= {})[run.choreId] = { id, version, savedAt: now(), runId: run.id }));
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    return { id, version };
  });
}
