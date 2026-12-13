// Run a footage job (pantry or cleaning) inside a smol cloud microVM (replaces smol/run.sh where there is no KVM).
// API keys never enter the VM: the guest sees placeholders, smol swaps in the real value only on
// HTTPS requests to the matching host. Egress is allowlisted to the APIs the job needs.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Machine } from "smolmachines";
import { read, update, type Lesson, type Message, type Run } from "./store";

const hostOf = (url: string) => new URL(url).hostname;
const env = process.env;

/** Tracked files (LFS footage is checked out as real files), minus secrets, local state and the big .mov. */
function tarball(): Buffer {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((f) => f && !/^\.env|^\.data\/|(^|\/)node_modules\/|^\.next\/|^footage\/.*\.mov$/.test(f) && fs.existsSync(f));
  return execFileSync("tar", ["-czf", "-", "--null", "-T", "-"], { input: files.join("\0"), maxBuffer: 1 << 30 });
}

function machineConfig() {
  const credentials: { name: string; envVar: string; hosts: string[]; value: string }[] = [];
  const hosts = ["registry.npmjs.org", "dl-cdn.alpinelinux.org", "cdn.alpinelinux.org", "api.notte.cc"];
  const cred = (name: string, envVar: string, host: string) => {
    if (env[envVar]) credentials.push({ name: `officekeep-${name}`, envVar, hosts: [host], value: env[envVar]! });
    if (env[envVar] && !hosts.includes(host)) hosts.push(host);
  };
  cred("notte", "NOTTE_API_KEY", "api.notte.cc");
  cred("openai", "OPENAI_API_KEY", "api.openai.com");
  cred("anthropic", "ANTHROPIC_API_KEY", "api.anthropic.com");
  if (env.LLM_BASE_URL) {
    hosts.push(hostOf(env.LLM_BASE_URL));
    cred("llm", "LLM_API_KEY", hostOf(env.LLM_BASE_URL));
  }
  cred("traceroot", "TRACEROOT_API_KEY", hostOf(env.TRACEROOT_HOST_URL || "https://app.traceroot.ai"));
  cred("photon", "PHOTON_API_KEY", "api.photon.codes");
  cred("primitive", "PRIMITIVE_API_KEY", "api.primitive.dev");

  // Non-secret settings pass through as plain env vars.
  const vars: Record<string, string> = { DATA_DIR: "/app/.data", NOTTE_SDK_DISABLE_VERSION_CHECK: "1" };
  for (const v of ["LLM_PROVIDER", "LLM_MODEL", "LLM_BASE_URL", "MAX_PER_PAYMENT_USD", "MAX_DAILY_USD", "ALLOWED_PAYEES",
    "APPROVAL_TIMEOUT_SEC", "APP_URL", "TRACEROOT_HOST_URL", "PHOTON_PROJECT_ID", "PHOTON_SPACE_ID", "PHOTON_MOCK", "PRIMITIVE_MOCK", "PRIMITIVE_FROM",
    "NOTIFY_EMAIL", "NOTTE_VIEWPORT_WIDTH", "NOTTE_VIEWPORT_HEIGHT", "NOTTE_PROXY_COUNTRY", "NOTTE_PROXY_CITY",
    "OFFICE_ADDRESS", "PANTRY_BUDGET_USD"])
    if (env[v]) vars[v] = env[v]!;
  return { credentials, hosts, vars };
}

// Proof of containment, checked from inside the guest right before the agent starts. It's printed and becomes
// part of the agent's first Photon message (OFFICEKEEP_SANDBOX, read by lib/agent/attempts.ts).
const CONTAINMENT = `k=$(printf %s "$OPENAI_API_KEY" | cut -c1-12)
if wget -q -T 5 -O /dev/null https://example.com 2>/dev/null; then net="example.com REACHABLE"; else net="example.com blocked"; fi
if [ -e /app/.env ]; then envf=".env PRESENT"; else envf="no .env inside"; fi
export OFFICEKEEP_SANDBOX="🔒 Running in an isolated smol microVM ($VM_NAME). Keys stay outside: the agent sees OPENAI_API_KEY=$k…. Internet is blocked except $VM_HOSTS ($net). $envf. The VM is deleted when the job ends."
echo "[vm] $OFFICEKEEP_SANDBOX"`;

/** Run `scripts/<job>.ts <args>` in a fresh cloud VM, stream its output, merge its runs/lessons back. */
export async function runInVm(task: "pantry" | "cleaning", args: string[], opts: { log?: (s: string) => void; timeoutSec?: number } = {}) {
  const log = opts.log ?? ((s: string) => process.stdout.write(s));
  if (!env.SMOL_API_KEY) throw new Error("SMOL_API_KEY is not set");
  const { credentials, hosts, vars } = machineConfig();
  const host = read();
  // photonSpace: the VM's progress messages go to the conversation that asked for the job.
  const seed = { lessons: host.lessons, ...(host.functions ? { functions: host.functions } : {}), ...(host.photonSpace ? { photonSpace: host.photonSpace } : {}) };
  const tgz = tarball();

  const t0 = Date.now();
  const m = await Machine.create(
    { image: "node:24-alpine", resources: { cpus: 2, memoryMb: 2048, allowHosts: hosts }, credentials, ttlSeconds: 3600 },
    { target: "cloud", apiKey: env.SMOL_API_KEY },
  );
  try {
    log(`[vm] ${m.name} ready in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
    await m.writeFile("/tmp/app.tgz", tgz);
    await m.writeFile("/tmp/db.json", JSON.stringify(seed));
    const q = args.map((a) => `'${a.replace(/'/g, `'\\''`)}'`).join(" ");
    const script = `set -e; s=$(date +%s); t() { echo "[vm] $1 at +$(( $(date +%s) - s ))s"; }
mkdir -p /app/.data && tar -xzf /tmp/app.tgz -C /app && cp /tmp/db.json /app/.data/db.json && cd /app
apk add --no-cache ffmpeg >/dev/null; t ffmpeg
npm ci --no-audit --no-fund --loglevel=error; t "npm ci"
${CONTAINMENT}
npx tsx scripts/${task}.ts ${q}`;
    // A job, not exec: the run takes minutes and a job survives a dropped connection.
    const job = await m.startJob(["sh", "-c", `(${script}) 2>&1`], {
      env: { ...vars, VM_NAME: m.name, VM_HOSTS: hosts.join(", ") },
      timeout: opts.timeoutSec ?? 1800,
    });
    let offset = 0;
    let stdout = "";
    for (;;) {
      const out = await job.output({ offset });
      offset = out.nextOffset;
      stdout += out.text;
      log(out.text);
      // OPEN_LIVE=1 (demo laptop): open each attempt's live Notte browser here as soon as the VM reports it.
      if (process.env.OPEN_LIVE) for (const [, url] of out.text.matchAll(/\[live\] attempt \d+ browser: (\S+)/g)) spawn("xdg-open", [url], { stdio: "ignore", detached: true }).unref();
      if (out.eof) break;
      if (!out.text) await new Promise((r) => setTimeout(r, 2000));
    }
    const info = await job.wait();
    const exitCode = info.exitCode ?? 1;
    log(`[vm] job ${info.state} with exit ${exitCode} after ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);

    // Merge the VM's state back so the web app shows the run.
    let runs: Run[] = [];
    try {
      const vm = JSON.parse((await m.readFile("/app/.data/db.json")).toString()) as { runs?: Run[]; lessons?: Lesson[]; functions?: unknown; messages?: Message[] };
      update((db) => {
        const known = new Set(db.runs.map((r) => r.id));
        runs = (vm.runs ?? []).filter((r) => !known.has(r.id));
        db.runs.push(...runs);
        const seen = new Set(db.lessons.map((l) => `${l.choreId}\n${l.text}`));
        db.lessons.push(...(vm.lessons ?? []).filter((l) => !seen.has(`${l.choreId}\n${l.text}`)));
        const msgs = new Set(db.messages.map((x) => x.id));
        db.messages.push(...(vm.messages ?? []).filter((x) => !msgs.has(x.id)));
        if (vm.functions) db.functions = vm.functions as typeof db.functions;
      });
    } catch (e) {
      log(`[vm] no state to merge: ${(e as Error).message}\n`);
    }
    return { exitCode, stdout, runs };
  } finally {
    await m.delete().catch((e) => log(`[vm] delete failed: ${(e as Error).message}\n`));
  }
}
