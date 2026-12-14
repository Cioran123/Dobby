# Dobby | Your AI office manager

Dobby watches the office camera. When the pantry runs low or the kitchen gets messy, it fixes the problem on real websites in a real browser, texts you as it goes, and asks before spending money.

> 👀 Pantry looks empty, shopping for granola bars, lays chips, cup noodles…
>
> 🛒 Cart ready: … $39.46 total. Ok to order?
>
> **yes**
>
> ✅ Order placed: $39.46, walmart.com (simulated payment).

Payments and bookings are simulated: Dobby never pays or contacts anyone on the real site. The footage is used to judge the office's condition, never individual people.

## Built with

- **Notte:** live browser, session replays, successful runs saved as reusable Functions
- **smol:** cloud microVMs; API keys never enter the VM and egress is allowlisted
- **TraceRoot:** traces every step; after a failed attempt Dobby reads its trace and learns
- **Photon:** iMessage
- **OpenAI** through the Vercel AI SDK

## Run it

Needs Node 22+, ffmpeg and Git LFS.

```bash
npm install
cp .env.example .env    # NOTTE_API_KEY and OPENAI_API_KEY are required
npm run demo:pantry     # CCTV clip → Walmart cart → "Ok to order?" → order placed
```

Other demos: `npm run cleaning` (book a cleaner on Thumbtack), `npm run proactive` (scripted event-prep offer). See [`docs/DEMO.md`](docs/DEMO.md) for the demo script and [`docs/PRD.md`](docs/PRD.md) for the spec. Run the tests with `npm test`.
