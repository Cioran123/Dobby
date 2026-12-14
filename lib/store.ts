// Tiny JSON-file store. Good enough for a hackathon; swap for Postgres/SQLite when you need to.
// The web app and the CLI share it, so approvals clicked in the browser unblock a CLI run.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config";
import type { Cart } from "./agent/cart";
import type { Receipt } from "./agent/checkout";

export type User = { id: string; name: string; profileId?: string };
export type Site = { id: string; userId: string; name: string; loginUrl: string; connectedAt?: string };
export type Step = { at: string; tool: string; input: unknown; output: unknown; blocked?: boolean };
export type Run = {
  id: string;
  userId: string;
  choreId: string;
  status: "running" | "waiting_approval" | "succeeded" | "failed";
  sessionId?: string;
  viewerUrl?: string;
  traceId?: string;
  steps: Step[];
  summary?: string;
  /** Cart as scraped from the site after the run, for cart-building chores. */
  cart?: Cart;
  /** Simulated checkout shown after a passing run (demo: no money moves). */
  receipt?: Receipt;
  error?: string;
  /** Lessons learnFromRun wrote after this run. */
  lessons?: string[];
  startedAt: string;
  endedAt?: string;
};
export type Approval = {
  id: string;
  runId: string;
  action: string;
  payee: string;
  amountUsd: number;
  reason: string;
  status: "pending" | "approved" | "denied" | "expired";
  decidedBy?: string;
  createdAt: string;
  decidedAt?: string;
  used?: boolean;
};
export type SavedFunction = { id: string; version: string; savedAt: string; runId: string };
export type Lesson = { choreId: string; text: string; fromRunId: string; at: string };
/** Every message in or out of Photon / Primitive (or their mocks), so the UI can show the conversation. */
export type Message = { id: string; channel: "photon" | "email" | "console"; direction: "in" | "out"; text: string; from?: string; at: string; mocked?: boolean };
type DB = {
  users: User[];
  sites: Site[];
  runs: Run[];
  approvals: Approval[];
  lessons: Lesson[];
  messages: Message[];
  /** Where to send Photon updates. Captured from the first inbound message. */
  photonSpace?: { spaceId: string; senderId?: string };
  /** Photon event stream: last handled delivery seq (scripts/photon-stream.ts). */
  photonCursor?: number;
  /** Photon webhook delivery IDs already handled (retries reuse them). */
  photonDeliveries?: string[];
  /** Proactive offer waiting for a yes/no (lib/proactive.ts). */
  offer?: { kind: "event-prep"; eventDate: string };
  /** Notte Functions saved from successful runs, per chore. */
  functions?: Record<string, SavedFunction>;
};

const empty = (): DB => ({ users: [], sites: [], runs: [], approvals: [], lessons: [], messages: [] });
const file = () => path.resolve(config.dataDir, "db.json");

export function read(): DB {
  try {
    return { ...empty(), ...JSON.parse(fs.readFileSync(file(), "utf8")) };
  } catch {
    return empty();
  }
}

const nap = new Int32Array(new SharedArrayBuffer(4));
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** Read-modify-write under a lock file, because several processes share the store (the Photon listener, a running
 *  job, the web app): without it, one writes back a stale copy over the other's change. Atomic rename so a crash
 *  never leaves half a file. Don't call update() inside an update() callback: it waits for its own lock. */
export function update<T>(fn: (db: DB) => T): T {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const lock = `${file()}.lock`;
  const me = String(process.pid); // update() is synchronous, so a process holds at most one lock at a time
  for (;;) {
    try {
      fs.writeFileSync(lock, me, { flag: "wx" });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    // A lock whose owner died (killed mid-write) is never released: remove it. An empty file is one being written.
    // ponytail: two waiters can both see the same dead owner, and the slower one then removes the lock the faster one
    // just took. Needs a dead holder plus two contending writers at that instant; use an OS lock (flock) if it matters.
    const owner = Number(fs.readFileSync(lock, { encoding: "utf8", flag: "r" }).trim() || 0);
    if (owner && !alive(owner)) fs.rmSync(lock, { force: true });
    else Atomics.wait(nap, 0, 0, 5);
  }
  try {
    const db = read();
    const out = fn(db);
    const tmp = `${file()}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, file());
    return out;
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

export const id = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
export const now = () => new Date().toISOString();

export function getOrCreateUser(userId = "me"): User {
  return update((db) => {
    let u = db.users.find((x) => x.id === userId);
    if (!u) db.users.push((u = { id: userId, name: userId }));
    return u;
  });
}
