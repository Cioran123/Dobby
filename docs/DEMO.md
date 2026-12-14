# Demo runbook

Setup on the demo laptop: `.env` filled in, then `OPEN_LIVE=1 npm run photon` and leave it running. Each job opens its live Notte browser on the laptop. Every payment and booking in the demo is simulated: the agent works on the real site, never pays there or contacts anyone, and OfficeKeep's own checkout page (marked "Simulated payment") takes over the same browser at the end.

## 1. Pantry runs low → agent orders, you approve the money

Text the agent once beforehand, so it knows which chat to text. Then run **`npm run demo:pantry`**. It starts the Photon listener too (unless `npm run photon` is already running) and stops it when the job ends.

1. `footage/pantry-restock.mp4` plays full screen (the "camera") for 8 seconds, then closes. The agent reads the same file at the same time.
2. When the clip ends it texts: "👀 Pantry looks empty, shopping for lays chips, cup noodles, coke…" (the demo caps the list at 3 items, one of each, so the run stays short).
3. The live Notte browser pops up, a fresh guest browser with an empty cart. On real walmart.com the agent searches each item and adds it to the cart.
4. Once the cart passes the check: "🛒 Cart ready: …. $X total. Ok to order?" Nothing is paid until you answer.
5. Reply **"yes"** ("👍 Ordering."). The browser switches to OfficeKeep checkout ("Paying $X with office card •••• 4242…" then "✓ Order placed"), and the agent texts "✅ Order placed: $X, walmart.com. Ref OK-… (simulated payment)." and "💾 Saved as a Notte Function for next time." Failed attempts retry silently; only giving up is texted.

Each approved order counts toward `MAX_DAILY_USD` (default $200), so set it high in the demo laptop's `.env`: otherwise the fourth rehearsal of the day is refused by the spending policy. The pantry job runs on the laptop, not in a VM, because your "yes" has to reach it. Texting "restock the pantry" starts the same job.

## 2. Dirty kitchen → cleaning booked, saved for next time

Text **"check the kitchen"** (or anything with clean / dirty / mess / kitchen).

1. A VM starts. The agent reads `footage/cleaning.mp4` and texts what's wrong ("Sink area is dirty…").
2. On real thumbtack.com, it closes the filter questionnaire, picks the best-rated SF commercial cleaner, opens the pro's page and starts the request. It stops before contact details, so no business is contacted.
3. The browser switches to the OfficeKeep booking page with "✓ Booking confirmed".
4. Texts: the pick, "✅ Booking confirmed: OK-…", "Saved this workflow as a Notte Function… next time it runs as a script".

## 3. Proactive: event next week (scripted)

Run **`npm run proactive`** on the laptop. The phone gets: "Heads up: 'Client visit + team lunch' … next week, on Wednesday … book a kitchen deep clean and order catering? Reply yes."

Reply **"yes"**. Three texts follow a few seconds apart: cleaning booked with the cleaner from demo 2 ("ran the saved Notte Function"), catering ordered, and both on the calendar. This one is fully scripted (`lib/proactive.ts`): nothing runs and nothing is booked.

## Without the VM

`npm run cleaning` runs the cleaning job on the laptop (faster to start). Add `PHOTON_MOCK=1 PRIMITIVE_MOCK=1` to rehearse without texting anyone.
