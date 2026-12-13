# OfficeKeep

An office-manager agent. It watches recorded office footage, notices what's wrong (an empty pantry, a dirty kitchen), fixes it on real websites in a real browser, texts you as it goes, and gets better from its own traces. Spec: [`docs/PRD.md`](docs/PRD.md). Demo script: [`docs/DEMO.md`](docs/DEMO.md).

- **Notte** runs the browser (Walmart, Thumbtack), with a live view, session replays, and successful runs saved as Notte Functions.
- **smol** runs each job in a cloud microVM. API keys never enter it, and egress is limited to the APIs the job needs.
- **Traceroot** traces every LLM call and browser action. After a failed attempt the agent reads its trace and writes lessons for the next one.
- **Photon** is the iMessage channel: text the agent, get progress and receipts back.
- **Primitive** sends the same updates by email. **OpenAI** by default; any provider plugs in with one env var.

Payments and bookings are simulated. The agent never pays or contacts anyone on the real site. After a passing run, OfficeKeep's own checkout page (marked "Simulated payment") takes over the browser.

## Setup

Needs Node 22+, ffmpeg, and Git LFS (for `footage/` and `demo/`).

```bash
npm install
cp .env.example .env     # NOTTE_API_KEY and OPENAI_API_KEY are required; the rest is optional
npm run doctor           # which keys are set, which services are mocked
```

## Run it

| Command | What it does |
|---|---|
| `npm run pantry [video]` | Pantry footage → shopping list → Walmart cart under `PANTRY_BUDGET_USD` → simulated order → saved as a Notte Function |
| `npm run cleaning [video]` | Kitchen footage → dirty? → best-rated SF cleaner on Thumbtack, request form filled → simulated booking → saved as a Notte Function |
| `npm run vm -- pantry\|cleaning` | Same job in a smol cloud microVM (needs `SMOL_API_KEY`) |
| `npm run photon` | Listen for iMessages: "restock the pantry", "check the kitchen", "status", "yes"/"no". Set `OPEN_LIVE=1` to open each live browser on this machine |
| `npm run proactive` | Scripted demo: texts an event-prep offer; replying "yes" sends the (simulated) bookings |
| `npm run trace-video -- <traceId>` | Records an MP4 of how a run's attempts failed, what the agent learned, and what happened next |
| `npm run connect -- restock-pantry` | Log in to a site once from the live view; agent runs reuse the login |
| `npm run dev` | Web app on :3000: runs, live view, approvals, lessons |
| `npm test` | Unit tests |

Every job retries up to 3 times, learning from each failed attempt's trace. Add `PHOTON_MOCK=1 PRIMITIVE_MOCK=1` to rehearse without texting anyone.

## Layout

- `lib/office/`: footage → pantry stock levels (`pantry.ts`), kitchen zone status (`detect.ts`, `alerts.ts`)
- `lib/agent/`: chores (`chores.ts`), the browser tool loop (`run.ts`, `tools.ts`), retries + saved Functions (`attempts.ts`, `functions.ts`), learning (`learn.ts`), cart truth (`cart.ts`), simulated checkout (`checkout.ts`)
- `lib/trust/`: spend limits, approvals, and the never-click rule for place-order/pay buttons
- `lib/vm.ts`: the smol cloud VM runner. `lib/inbound.ts`: text → action. `lib/proactive.ts`: the scripted offer
- `footage/`: recorded office clips. `demo/`: recordings of real runs
