// Demo video: replay how the agent read its own traces and learned between attempts, from real data
// (the Traceroot trace + each attempt's tool steps and lessons in the local store). Records to MP4.
//   npm run trace-video -- <traceId> [out.mp4]
// Needs Google Chrome and ffmpeg. For the real Traceroot UI, open the trace URL this prints and screen-record it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { fetchTrace } from "@/lib/tracing";
import { read } from "@/lib/store";

const [traceId, out = `trace-${process.argv[2]?.slice(0, 8)}.mp4`] = process.argv.slice(2);
if (!traceId) throw new Error("usage: npm run trace-video -- <traceId> [out.mp4]");
const runs = read().runs.filter((r) => r.traceId === traceId && r.steps.length).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
if (!runs.length) throw new Error(`No runs with trace ${traceId} in the local store.`);
const trace = (await fetchTrace(traceId)) as { spans?: { span_kind?: string; total_tokens?: number | null }[]; trace_url?: string } | undefined;
const spans = trace?.spans ?? [];
const llm = spans.filter((s) => s.span_kind === "LLM").length;
const tokens = spans.reduce((n, s) => n + (s.total_tokens ?? 0), 0);
const later = read().runs.find((r) => r.choreId === runs[0].choreId && r.status === "succeeded" && r.startedAt > runs.at(-1)!.startedAt);
const fn = read().functions?.[runs[0].choreId];

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const brief = (v: unknown, n: number) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)}…` : s; };
const failed = (o: unknown) => typeof o === "object" && o !== null && ("blocked" in o || "error" in o || (o as { success?: boolean }).success === false || (o as { approved?: boolean }).approved === false);
const outText = (o: unknown) => { const x = o as Record<string, unknown>; return brief(x?.message ?? x?.reason ?? x?.url ?? x?.error ?? o, 90); };

const attempts = runs.map((r, i) => `
<section class="r"><h2>Attempt ${i + 1} <span class="tag ${r.status === "succeeded" ? "ok" : "bad"}">${r.status}</span> <small>run ${esc(r.id)} · ${r.steps.length} tool calls</small></h2>
${r.steps.map((s) => `<div class="r span ${failed(s.output) ? "err" : ""}"><b>tool.${esc(s.tool)}</b> <i>${esc(brief(s.input, 70))}</i><span>${esc(outText(s.output))}</span></div>`).join("")}
<div class="r verdict">${esc(brief(r.error ?? r.summary ?? "", 260))}</div>
${r.lessons?.length ? `<div class="r learn"><div class="lh">🔍 Read this attempt's trace → lessons for the next run</div>${r.lessons.map((l) => `<div class="r lesson">• ${esc(l)}</div>`).join("")}</div>` : ""}
</section>`).join("");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#0f1117;color:#e6e8ee;font:15px/1.45 system-ui,sans-serif}
.w{max-width:1100px;margin:0 auto;padding:28px 36px 400px}
h1{font-size:22px;margin:0 0 4px}.sub{color:#8b93a7;margin-bottom:18px}
h2{font-size:18px;margin:26px 0 10px}small{color:#8b93a7;font-weight:400;font-size:13px}
.tag{font-size:12px;padding:2px 8px;border-radius:99px;vertical-align:middle}.bad{background:#4a1d24;color:#ff8a98}.ok{background:#173a26;color:#6ee7a0}
.span{display:grid;grid-template-columns:170px 330px 1fr;gap:12px;padding:6px 10px;border-left:3px solid #3a4a6b;background:#161a24;margin:3px 0;border-radius:4px;font-size:13px}
.span i{color:#8b93a7;font-style:normal;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.span span{color:#b9c0d0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.err{border-left-color:#ff5d73}.err span{color:#ff8a98}
.verdict{margin:8px 0;padding:10px 12px;background:#221519;border-radius:6px;color:#ffb3bd;font-size:14px}
.learn{margin:10px 0 4px;padding:12px 14px;background:#141f33;border:1px solid #2b4a7e;border-radius:8px}.lh{font-weight:600;color:#9cc2ff;margin-bottom:6px}
.lesson{color:#dbe6ff;margin:4px 0}.end{margin-top:26px;padding:16px;background:#173a26;border-radius:8px;color:#a7f3c5;font-size:16px}
.r{opacity:0;transform:translateY(6px);transition:all .35s}.r.on{opacity:1;transform:none}
</style></head><body><div class="w">
<div class="r"><h1>Traceroot trace ${esc(traceId.slice(0, 12))}… · ${esc(runs[0].choreId)}</h1>
<div class="sub">${spans.length} spans · ${llm} LLM calls · ${tokens.toLocaleString()} tokens · ${runs.length} attempts. After each failed attempt the agent reads its own trace and writes lessons into the next attempt's prompt.</div></div>
${attempts}
${later ? `<div class="r end">✓ Next run: succeeded on attempt 1${fn ? `, then saved as Notte Function ${esc(fn.id.slice(0, 8))}… for a scripted replay next time` : ""}.<br><small style="color:#a7f3c5">${esc(brief(later.summary?.split("\n")[0] ?? "", 200))}</small></div>` : ""}
</div><script>
const els=[...document.querySelectorAll('.r')];let i=0;
(function next(){if(i>=els.length)return;const e=els[i++];e.classList.add('on');
if(e.getBoundingClientRect().bottom>innerHeight-120)scrollBy({top:e.getBoundingClientRect().bottom-innerHeight+160,behavior:'smooth'});
setTimeout(next,e.classList.contains('lesson')?1600:e.classList.contains('span')?380:900)})();
</script></body></html>`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trace-video-"));
const file = path.join(dir, "trace.html");
fs.writeFileSync(file, html);
const reveal = [...html.matchAll(/class="r[ "]/g)].length;
const lessons = runs.reduce((n, r) => n + (r.lessons?.length ?? 0), 0);
const steps = runs.reduce((n, r) => n + r.steps.length, 0);
const ms = (reveal - lessons - steps) * 900 + lessons * 1600 + steps * 380 + 4000;

// Screenshots in a loop → system ffmpeg (Playwright's recordVideo needs its own ffmpeg download).
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(`file://${file}`);
const t0 = Date.now();
let n = 0;
while (Date.now() - t0 < ms) await page.screenshot({ path: path.join(dir, `${String(n++).padStart(5, "0")}.png`) });
const fps = (n / ((Date.now() - t0) / 1000)).toFixed(2);
await browser.close();
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", fps, "-i", path.join(dir, "%05d.png"), "-c:v", "libx264", "-r", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
fs.rmSync(dir, { recursive: true, force: true });
console.log(`Wrote ${out} (${Math.round(ms / 1000)}s).${trace?.trace_url ? `\nReal Traceroot UI: ${trace.trace_url}` : ""}`);
